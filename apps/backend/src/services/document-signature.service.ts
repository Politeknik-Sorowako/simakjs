import { createHash, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from 'drizzle-orm';
import QRCode from 'qrcode';
import {
  bkdApprovals,
  documentSignatures,
  dosen,
  khsApprovals,
  mahasiswa,
  programStudi,
  userProdiScopes,
  userRoles,
  users,
} from '../models/schema';
import { db } from '../utils/db';
import {
  canonicalJson,
  getSigningKeyConfig,
  getVerifyBaseUrl,
  hmacSign,
  maskNama,
  maskNim,
  sha256Hex,
} from '../utils/document-signing';
import { findKopLogoFile } from '../utils/kop-storage';
import { formatDateTimeInTimezone, getNowDateString } from '../utils/timezone';
import type { UserPayload } from '../utils/types';
import { KhsService } from './khs.service';
import { MahasiswaService } from './mahasiswa.service';
import { NotificationService } from './notification.service';
import { PelanggaranService } from './pelanggaran.service';
import { PeriodeAkademikService } from './periode-akademik.service';
import { ProdiScopeService } from './prodi-scope.service';
import { SkpiService } from './skpi.service';
import { type KopSuratConfig, type PejabatAkademikConfig, SystemParameterService } from './system-parameter.service';

export const TENANT_SIMAK = 'simak';

export type DocType =
  | 'KHS'
  | 'TRANSKRIP'
  | 'SKPI'
  | 'TL_COACHING'
  | 'TL_PEMANGGILAN_ORTU'
  | 'TL_BA_KOMDIS'
  | 'VERSI_KURIKULUM';

export type KhsApprovalStatus = 'BELUM_DISETUJUI' | 'MENUNGGU_WADIR1' | 'DISAHKAN' | 'DICABUT';
export type KhsApprovalStage = 'kaprodi' | 'wadir1' | 'override_full';
export type KhsStatusFilter = 'all' | 'unsigned' | 'pending_wadir1' | 'signed' | 'revoked';

export interface SignKhsInput {
  mhsId: number;
  periodeId: string;
}

export interface SignResult {
  verifyUuid: string;
  verifyUrl: string;
  docHash: string;
  kid: string;
  signedAt: string;
  signerNama: string;
  signerJabatan: string | null;
  qrDataUrl: string;
}

export interface ApprovalTrackingStep {
  stage: 'kaprodi' | 'wadir1';
  label: string;
  nama: string | null;
  jabatan: string | null;
  nuptk: string | null;
  nip: string | null;
  approvedAtWITA: string | null;
  status: 'APPROVED' | 'PENDING' | 'REVOKED';
}

export interface KhsApprovalDetail {
  mahasiswaId: number;
  periodeId: string;
  status: KhsApprovalStatus;
  approvalStatus: KhsApprovalStatus;
  kaprodiNama: string | null;
  kaprodiJabatan: string | null;
  kaprodiNuptk: string | null;
  kaprodiNip: string | null;
  kaprodiApprovedAt: string | null;
  kaprodiApprovedAtWITA: string | null;
  wadir1Nama: string | null;
  wadir1Jabatan: string | null;
  wadir1Nuptk: string | null;
  wadir1Nip: string | null;
  wadir1ApprovedAt: string | null;
  wadir1ApprovedAtWITA: string | null;
  verifyUuid: string | null;
  verifyUrl: string | null;
  docHash: string | null;
  kid: string | null;
  signedAt: string | null;
  signerNama: string | null;
  signerJabatan: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  isStale: boolean;
}

export interface KhsApprovalResult {
  status: KhsApprovalStatus;
  verifyUuid: string | null;
  verifyUrl: string | null;
  docHash: string | null;
  kid: string | null;
  signedAt: string | null;
  signerNama: string | null;
  signerJabatan: string | null;
  qrDataUrl: string;
  approval: KhsApprovalDetail;
}

export interface VerifyResult {
  status: 'VALID' | 'REVOKED' | 'TAMPERED' | 'NOT_FOUND';
  tenant?: string;
  docType?: string;
  verifyUuid?: string;
  namaMask?: string;
  nimMask?: string;
  prodi?: string;
  periodeNama?: string;
  signerNama?: string;
  signerJabatan?: string | null;
  signedAtWITA?: string;
  docHash?: string;
  docHashShort?: string;
  canDownloadSealedPdf?: boolean;
  approvalTracking?: ApprovalTrackingStep[];
}

export interface SealedKhsSnapshotResult {
  verifyUuid: string;
  verifyUrl: string;
  docHash: string;
  kid: string;
  signedAt: string;
  signedAtWITA: string;
  signerNama: string;
  signerJabatan: string | null;
  payloadSnapshot: Record<string, unknown>;
  kop: KopSuratConfig;
  kopLogoDataUrl: string | null;
  pejabatFallback?: {
    kaprodi?: { nama: string; jabatan: string; nuptk: string | null; nip: string | null };
    wadir1?: { nama: string; jabatan: string; nuptk: string | null; nip: string | null };
  };
}

export interface SealedDocumentSnapshotResult extends SealedKhsSnapshotResult {
  docType: string;
}

export interface KhsSignStatusItem {
  mahasiswaId: number;
  nim: string;
  nama: string;
  programStudiId: number | null;
  prodiNama: string;
  approvalStatus: KhsApprovalStatus;
  signed: boolean;
  kaprodiNama: string | null;
  kaprodiJabatan: string | null;
  kaprodiApprovedAt: string | null;
  wadir1Nama: string | null;
  wadir1Jabatan: string | null;
  wadir1ApprovedAt: string | null;
  signerNama: string | null;
  signerJabatan: string | null;
  signedAt: string | null;
  verifyUuid: string | null;
}

export interface KhsSignStatusSummaryCounts {
  unsigned: number;
  pendingWadir1: number;
  signed: number;
  revoked: number;
}

export interface KhsSignStatusPage {
  data: KhsSignStatusItem[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  summaryCounts: KhsSignStatusSummaryCounts;
}

export interface BulkSignKhsResult {
  total: number;
  signedCount: number;
  approvedCount: number;
  stage: KhsApprovalStage;
  failedCount: number;
  failed: { mahasiswaId: number; error: string }[];
}

export interface BulkRevokeResult {
  total: number;
  revokedCount: number;
  failedCount: number;
  failed: { uuid: string; error: string }[];
}

interface ResolvedSigner {
  userId: number | null;
  nama: string;
  jabatan: string | null;
  nip: string | null;
}

export class DocumentSignatureError extends Error {
  code: 'NOT_FOUND' | 'REVOKED' | 'TAMPERED' | 'INVALID_TYPE' | 'NIM_MISMATCH' | 'BAD_REQUEST';
  constructor(
    code: 'NOT_FOUND' | 'REVOKED' | 'TAMPERED' | 'INVALID_TYPE' | 'NIM_MISMATCH' | 'BAD_REQUEST',
    message: string,
  ) {
    super(message);
    this.code = code;
  }
}

function parseKhsRef(refId: string): { mhsId: number; periodeId: string } | null {
  const m = /^khs:(\d+):(.+)$/.exec(refId);
  if (!m) return null;
  const mhsId = Number(m[1]);
  if (!Number.isInteger(mhsId) || mhsId < 1) return null;
  return { mhsId, periodeId: m[2] };
}

function sha256Buffer(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

function cleanOfficialNuptk(val: string | null | undefined): string | null {
  if (!val || !val.trim()) return null;
  const trimmed = val.trim();
  if (/^istc[-_]/i.test(trimmed)) return null;
  return trimmed;
}

function isGenericOfficialPlaceholder(name: string | null | undefined): boolean {
  if (!name || !name.trim()) return true;
  const normalized = name.trim().toLowerCase();
  return (
    normalized === 'ketua program studi' ||
    normalized === 'pimpinan politeknik sorowako' ||
    normalized === 'wakil direktur i bidang akademik' ||
    normalized === 'kaprodi'
  );
}

function formatDosenFullName(d: { gelarDepan?: string | null; nama: string; gelarBelakang?: string | null }): string {
  const depan = d.gelarDepan?.trim() || '';
  const nama = d.nama.trim();
  const belakang = d.gelarBelakang?.trim() || '';
  const base = [depan, nama].filter(Boolean).join(' ');
  return belakang ? `${base}, ${belakang}` : base;
}

function toIso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

function toWita(d: Date | null | undefined): string | null {
  return d ? formatDateTimeInTimezone(d) : null;
}

function extractLegacyAcademicHash(snap: Record<string, unknown>): string | null {
  if (!snap || typeof snap !== 'object') return null;
  const rawMk = Array.isArray(snap.mataKuliah) ? snap.mataKuliah : [];
  const mataKuliah = rawMk
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((k) => ({
      kode: String(k.kode ?? ''),
      nama: String(k.nama ?? ''),
      sks: Number(k.sks ?? 0),
      nilaiAngka: k.nilaiAngka ?? null,
      nilaiHuruf: k.nilaiHuruf ?? null,
      nilaiIndeks: k.nilaiIndeks ?? null,
    }))
    .sort((a, b) => a.kode.localeCompare(b.kode));

  return sha256Hex(
    canonicalJson({
      mhsId: snap.mhsId ?? null,
      periodeId: snap.periodeId ?? null,
      ipSemester: snap.ipSemester ?? null,
      ipk: snap.ipk ?? null,
      totalSks: snap.totalSks ?? null,
      totalSksKumulatif: snap.totalSksKumulatif ?? null,
      nilaiSikap: snap.nilaiSikap ?? null,
      mataKuliah,
    }),
  );
}

/**
 * Service TTE QR Signed-Hash & Approval Berjenjang KHS (Tahap 1: Kaprodi →
 * Tahap 2: Wakil Direktur I Bidang Akademik).
 */
function extractConfirmationIdentifiers(snap: Record<string, unknown>, docType: string): string[] {
  const values = new Set<string>();
  const add = (value: unknown) => {
    if (typeof value === 'string' && value.trim()) values.add(value.trim().toLowerCase());
  };
  const nested =
    snap.snapshot && typeof snap.snapshot === 'object' ? (snap.snapshot as Record<string, unknown>) : undefined;

  if (docType === 'BKD') {
    add(snap.nip);
    add(snap.nuptk);
    add(snap.dosenNip);
    add(snap.dosenNuptk);
    const chain = snap.approvalChain as Record<string, unknown> | undefined;
    const dsn = chain?.dosen as Record<string, unknown> | undefined;
    add(dsn?.nip);
    add(dsn?.nuptk);
    add(nested?.nip);
    add(nested?.nuptk);
  } else {
    add(snap.nim);
    add(nested?.nim);
  }
  return [...values];
}

function defaultConfirmMismatchMessage(docType: string): string {
  if (docType === 'BKD') return 'NIP/NUPTK yang dimasukkan tidak cocok dengan pemilik dokumen BKD ini.';
  if (docType === 'KHS') return 'NIM yang dimasukkan tidak cocok dengan pemilik dokumen KHS ini.';
  return 'Identitas yang dimasukkan tidak cocok dengan pemilik dokumen ini.';
}

export class DocumentSignatureService {
  /** Baris tanda tangan terbaru yang belum dicabut untuk sebuah referensi dokumen. */
  static async getByRef(docType: DocType, refId: string) {
    const [row] = await db
      .select()
      .from(documentSignatures)
      .where(
        and(
          eq(documentSignatures.tenant, TENANT_SIMAK),
          eq(documentSignatures.docType, docType),
          eq(documentSignatures.refId, refId),
          isNull(documentSignatures.revokedAt),
        ),
      )
      .orderBy(desc(documentSignatures.signedAt), desc(documentSignatures.id))
      .limit(1);
    return row ?? null;
  }

  /** Builder snapshot kanonik akademik KHS beserta hash pendeteksi perubahan nilai. */
  static async buildKhsAcademicPayload(mhsId: number, periodeId: string) {
    const refId = `khs:${mhsId}:${periodeId}`;
    const mhs = await MahasiswaService.getById(mhsId);
    if (!mhs) throw new Error('Mahasiswa tidak ditemukan.');

    const khs = await KhsService.getKhs(mhsId, periodeId);
    const semester = await KhsService.hitungSemester(mhsId, periodeId);
    const periode = await PeriodeAkademikService.getById(periodeId);
    const nilaiSikap = await PelanggaranService.getNilaiSikap(mhsId, periodeId);

    const mataKuliah = [...(khs.krsList ?? [])]
      .map((k) => ({
        kode: k.mataKuliah.kode,
        nama: k.mataKuliah.nama,
        namaKelas: k.kelasKuliah?.namaKelas ?? '-',
        sks: k.mataKuliah.sksTotal,
        nilaiAngka: k.nilaiAngka ?? null,
        nilaiHuruf: k.nilaiHuruf ?? null,
        nilaiIndeks: k.nilaiIndeks ?? null,
      }))
      .sort((a, b) => a.kode.localeCompare(b.kode));

    const academicPayload: Record<string, unknown> = {
      tenant: TENANT_SIMAK,
      docType: 'KHS',
      refId,
      mhsId,
      nim: mhs.nim,
      nama: mhs.nama,
      programStudiId: mhs.programStudiId ?? null,
      prodi: mhs.programStudi?.nama ?? null,
      jenjang: mhs.programStudi?.jenjang ?? null,
      periodeId,
      periodeNama: periode?.nama ?? null,
      semester,
      ipSemester: khs.summary?.ipSemester ?? null,
      ipk: khs.summary?.ipk ?? null,
      totalSks: khs.summary?.totalSks ?? null,
      totalSksKumulatif: khs.summary?.totalSksKumulatif ?? null,
      nilaiSikap: nilaiSikap?.narasi ?? null,
      mataKuliah,
    };

    const academicHash = sha256Hex(canonicalJson(academicPayload));
    return { mhs, refId, academicPayload, academicHash };
  }

  /** Helper membangun `KhsApprovalDetail` dari baris `khs_approvals` + `document_signatures`. */
  private static buildKhsApprovalDetail(
    mhsId: number,
    periodeId: string,
    approvalRow: typeof khsApprovals.$inferSelect | null,
    sigRow: typeof documentSignatures.$inferSelect | null,
    isStale = false,
    enrich?: { prodiId?: number | null; prodiNama?: string | null; pejabat?: PejabatAkademikConfig },
  ): KhsApprovalDetail {
    let status: KhsApprovalStatus = 'BELUM_DISETUJUI';
    if (approvalRow) {
      status = (approvalRow.status as KhsApprovalStatus) || 'BELUM_DISETUJUI';
    } else if (sigRow && !sigRow.revokedAt) {
      status = 'DISAHKAN';
    }

    const activeSig = sigRow && !sigRow.revokedAt && status === 'DISAHKAN' ? sigRow : null;
    const verifyUuid = activeSig?.verifyUuid ?? (status === 'DICABUT' ? (approvalRow?.verifyUuid ?? null) : null);

    let kaprodiNama = approvalRow?.kaprodiNama ?? (status === 'DISAHKAN' ? (activeSig?.signerNama ?? null) : null);
    let kaprodiJabatan =
      approvalRow?.kaprodiJabatan ?? (status === 'DISAHKAN' ? (activeSig?.signerJabatan ?? null) : null);
    let kaprodiNuptk = cleanOfficialNuptk(approvalRow?.kaprodiNip);
    let wadir1Nama = approvalRow?.wadir1Nama ?? null;
    let wadir1Jabatan = approvalRow?.wadir1Jabatan ?? null;
    let wadir1Nuptk = cleanOfficialNuptk(approvalRow?.wadir1Nip);

    // Enrichment baca dari pengaturan global untuk baris lama / placeholder generik
    // tanpa mengubah docHash atau payloadSnapshot QR yang sudah terbit.
    const pejabat = enrich?.pejabat;
    if (pejabat && (status === 'MENUNGGU_WADIR1' || status === 'DISAHKAN')) {
      const globalKaprodi = enrich?.prodiId ? pejabat.kaprodiByProdi[String(enrich.prodiId)] : undefined;
      const gNuptk = cleanOfficialNuptk(globalKaprodi?.nuptk);
      if (globalKaprodi?.nama.trim()) {
        if (isGenericOfficialPlaceholder(kaprodiNama)) {
          kaprodiNama = globalKaprodi.nama.trim();
          kaprodiNuptk = kaprodiNuptk || gNuptk;
          if (!kaprodiJabatan || kaprodiJabatan.trim().toLowerCase() === 'ketua program studi') {
            kaprodiJabatan =
              globalKaprodi.jabatan.trim() ||
              (enrich?.prodiNama ? `Ketua Program Studi ${enrich.prodiNama}` : 'Ketua Program Studi');
          }
        } else if (!kaprodiNuptk && gNuptk && kaprodiNama?.trim() === globalKaprodi.nama.trim()) {
          kaprodiNuptk = gNuptk;
        }
      }
    }

    if (pejabat && status === 'DISAHKAN') {
      const globalWadir = pejabat.wadir1;
      const gNuptk = cleanOfficialNuptk(globalWadir.nuptk);
      if (globalWadir.nama.trim()) {
        if (isGenericOfficialPlaceholder(wadir1Nama)) {
          wadir1Nama = globalWadir.nama.trim();
          wadir1Nuptk = wadir1Nuptk || gNuptk;
          wadir1Jabatan = wadir1Jabatan || globalWadir.jabatan.trim() || 'Wakil Direktur I Bidang Akademik';
        } else if (!wadir1Nuptk && gNuptk && wadir1Nama?.trim() === globalWadir.nama.trim()) {
          wadir1Nuptk = gNuptk;
        }
      }
    }

    return {
      mahasiswaId: mhsId,
      periodeId,
      status,
      approvalStatus: status,
      kaprodiNama,
      kaprodiJabatan,
      kaprodiNuptk,
      kaprodiNip: kaprodiNuptk,
      kaprodiApprovedAt: toIso(approvalRow?.kaprodiApprovedAt ?? (status === 'DISAHKAN' ? activeSig?.signedAt : null)),
      kaprodiApprovedAtWITA: toWita(
        approvalRow?.kaprodiApprovedAt ?? (status === 'DISAHKAN' ? activeSig?.signedAt : null),
      ),
      wadir1Nama,
      wadir1Jabatan,
      wadir1Nuptk,
      wadir1Nip: wadir1Nuptk,
      wadir1ApprovedAt: toIso(approvalRow?.wadir1ApprovedAt),
      wadir1ApprovedAtWITA: toWita(approvalRow?.wadir1ApprovedAt),
      verifyUuid,
      verifyUrl: activeSig ? `${getVerifyBaseUrl()}/v/${activeSig.verifyUuid}` : null,
      docHash: activeSig?.docHash ?? approvalRow?.kaprodiDocHash ?? null,
      kid: activeSig?.kid ?? null,
      signedAt: toIso(activeSig?.signedAt),
      signerNama: activeSig?.signerNama ?? wadir1Nama ?? kaprodiNama ?? null,
      signerJabatan: activeSig?.signerJabatan ?? wadir1Jabatan ?? kaprodiJabatan ?? null,
      revokedAt: toIso(approvalRow?.revokedAt),
      revokeReason: approvalRow?.revokeReason ?? null,
      isStale,
    };
  }

  /**
   * Mengambil status approval + tanda tangan KHS saat ini.
   * Melakukan deteksi drift otomatis: jika nilai KHS berubah setelah `DISAHKAN`,
   * tanda tangan lama dicabut otomatis (`REVOKED`) dan status menjadi `DICABUT`.
   */
  static async getKhsApprovalByRef(mhsId: number, periodeId: string): Promise<KhsApprovalDetail | null> {
    const refId = `khs:${mhsId}:${periodeId}`;
    const [approvalRow] = await db
      .select()
      .from(khsApprovals)
      .where(and(eq(khsApprovals.mahasiswaId, mhsId), eq(khsApprovals.periodeId, periodeId)))
      .limit(1);
    const activeSig = await DocumentSignatureService.getByRef('KHS', refId);

    if (!approvalRow && !activeSig) return null;

    let currentApproval = approvalRow ?? null;
    let currentSig: typeof documentSignatures.$inferSelect | null = activeSig;
    let isStale = false;

    const status = (currentApproval?.status as KhsApprovalStatus | undefined) ?? (currentSig ? 'DISAHKAN' : null);
    if (status === 'DISAHKAN' || status === 'MENUNGGU_WADIR1') {
      try {
        const { academicPayload, academicHash } = await DocumentSignatureService.buildKhsAcademicPayload(
          mhsId,
          periodeId,
        );
        let drifted = false;
        if (currentApproval?.kaprodiDocHash) {
          if (currentApproval.kaprodiDocHash !== academicHash) {
            // Kompatibilitas baris backfill legacy (kaprodiDocHash berisi docHash full lama)
            const snap = (currentSig?.payloadSnapshot as Record<string, unknown> | undefined) ?? null;
            const isLegacyWithoutChain = Boolean(snap && !snap.approvalChain);
            if (isLegacyWithoutChain && snap) {
              const legacyLive = extractLegacyAcademicHash(academicPayload);
              const legacySnap = extractLegacyAcademicHash(snap);
              drifted = Boolean(legacyLive && legacySnap && legacyLive !== legacySnap);
            } else {
              drifted = true;
            }
          }
        } else if (currentSig?.payloadSnapshot) {
          const snap = currentSig.payloadSnapshot as Record<string, unknown>;
          const legacyLive = extractLegacyAcademicHash(academicPayload);
          const legacySnap = extractLegacyAcademicHash(snap);
          drifted = Boolean(legacyLive && legacySnap && legacyLive !== legacySnap);
        }

        if (drifted) {
          isStale = true;
          if (status === 'DISAHKAN' && currentSig) {
            const now = new Date();
            const reason = 'Nilai KHS berubah setelah disahkan. Dokumen harus disetujui ulang.';
            await db
              .update(documentSignatures)
              .set({ revokedAt: now, revokeReason: reason })
              .where(eq(documentSignatures.id, currentSig.id));
            currentSig = null;

            if (currentApproval) {
              const [updated] = await db
                .update(khsApprovals)
                .set({
                  status: 'DICABUT',
                  revokedAt: now,
                  revokeReason: reason,
                  updatedAt: now,
                })
                .where(eq(khsApprovals.id, currentApproval.id))
                .returning();
              currentApproval = updated ?? currentApproval;
            } else {
              const [inserted] = await db
                .insert(khsApprovals)
                .values({
                  mahasiswaId: mhsId,
                  periodeId,
                  status: 'DICABUT',
                  verifyUuid: activeSig?.verifyUuid ?? null,
                  revokedAt: now,
                  revokeReason: reason,
                })
                .onConflictDoNothing()
                .returning();
              if (inserted) currentApproval = inserted;
            }
          }
        }
      } catch {
        // Jangan gagalkan pembacaan status bila data akademik sementara tidak dapat dihitung.
      }
    }

    const [mhsRow, pejabatGlobal] = await Promise.all([
      MahasiswaService.getById(mhsId).catch(() => null),
      SystemParameterService.getPejabatAkademik(),
    ]);

    return DocumentSignatureService.buildKhsApprovalDetail(mhsId, periodeId, currentApproval, currentSig, isStale, {
      prodiId: mhsRow?.programStudiId ?? null,
      prodiNama: mhsRow?.programStudi?.nama ?? null,
      pejabat: pejabatGlobal,
    });
  }

  /**
   * Tahap 1 — Persetujuan KHS oleh Kaprodi.
   * Menyimpan hash nilai sementara (`kaprodiDocHash`) dan memindahkan status ke `MENUNGGU_WADIR1`.
   */
  static async approveKhsStage1Kaprodi(opts: {
    mhsId: number;
    periodeId: string;
    actorUserId: number;
  }): Promise<KhsApprovalResult> {
    const { mhsId, periodeId, actorUserId } = opts;
    const { mhs, refId, academicPayload, academicHash } = await DocumentSignatureService.buildKhsAcademicPayload(
      mhsId,
      periodeId,
    );
    const kaprodiSigner = await DocumentSignatureService.resolveKaprodiSigner(mhs.programStudiId);

    const [existingApproval] = await db
      .select()
      .from(khsApprovals)
      .where(and(eq(khsApprovals.mahasiswaId, mhsId), eq(khsApprovals.periodeId, periodeId)))
      .limit(1);
    const existingSig = await DocumentSignatureService.getByRef('KHS', refId);

    // Idempoten: bila sudah DISAHKAN & nilai tidak berubah, biarkan QR tetap aktif.
    if (existingApproval?.status === 'DISAHKAN' && existingSig) {
      const snap = existingSig.payloadSnapshot as Record<string, unknown>;
      const unchanged =
        existingApproval.kaprodiDocHash === academicHash ||
        (!snap.approvalChain && extractLegacyAcademicHash(snap) === extractLegacyAcademicHash(academicPayload));
      if (unchanged) {
        const detail = DocumentSignatureService.buildKhsApprovalDetail(mhsId, periodeId, existingApproval, existingSig);
        const signRes = await DocumentSignatureService.toSignResult(existingSig, true);
        return { ...signRes, status: 'DISAHKAN', approval: detail };
      }
    }

    // Idempoten: bila sudah MENUNGGU_WADIR1 dengan hash akademik sama, tidak perlu update timestamp.
    if (existingApproval?.status === 'MENUNGGU_WADIR1' && existingApproval.kaprodiDocHash === academicHash) {
      const detail = DocumentSignatureService.buildKhsApprovalDetail(mhsId, periodeId, existingApproval, null);
      return {
        status: 'MENUNGGU_WADIR1',
        verifyUuid: null,
        verifyUrl: null,
        docHash: academicHash,
        kid: null,
        signedAt: null,
        signerNama: existingApproval.kaprodiNama,
        signerJabatan: existingApproval.kaprodiJabatan,
        qrDataUrl: '',
        approval: detail,
      };
    }

    const now = new Date();
    // Jika sebelumnya sudah ada tanda tangan aktif dan nilainya berubah, cabut dulu agar tidak ada QR stale.
    if (existingSig) {
      await db
        .update(documentSignatures)
        .set({
          revokedAt: now,
          revokedBy: actorUserId,
          revokeReason: 'Nilai KHS berubah; memerlukan persetujuan ulang Kaprodi & Wadir I.',
        })
        .where(eq(documentSignatures.id, existingSig.id));
    }

    const [saved] = await db
      .insert(khsApprovals)
      .values({
        mahasiswaId: mhsId,
        periodeId,
        status: 'MENUNGGU_WADIR1',
        kaprodiUserId: kaprodiSigner.userId,
        kaprodiActorUserId: actorUserId,
        kaprodiNama: kaprodiSigner.nama,
        kaprodiJabatan: kaprodiSigner.jabatan,
        kaprodiNip: kaprodiSigner.nip,
        kaprodiApprovedAt: now,
        kaprodiDocHash: academicHash,
        wadir1UserId: null,
        wadir1ActorUserId: null,
        wadir1Nama: null,
        wadir1Jabatan: null,
        wadir1Nip: null,
        wadir1ApprovedAt: null,
        signatureId: null,
        verifyUuid: null,
        revokedAt: null,
        revokedBy: null,
        revokeReason: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [khsApprovals.mahasiswaId, khsApprovals.periodeId],
        set: {
          status: 'MENUNGGU_WADIR1',
          kaprodiUserId: kaprodiSigner.userId,
          kaprodiActorUserId: actorUserId,
          kaprodiNama: kaprodiSigner.nama,
          kaprodiJabatan: kaprodiSigner.jabatan,
          kaprodiNip: kaprodiSigner.nip,
          kaprodiApprovedAt: now,
          kaprodiDocHash: academicHash,
          wadir1UserId: null,
          wadir1ActorUserId: null,
          wadir1Nama: null,
          wadir1Jabatan: null,
          wadir1Nip: null,
          wadir1ApprovedAt: null,
          signatureId: null,
          verifyUuid: null,
          revokedAt: null,
          revokedBy: null,
          revokeReason: null,
          updatedAt: now,
        },
      })
      .returning();

    const detail = DocumentSignatureService.buildKhsApprovalDetail(mhsId, periodeId, saved, null);
    return {
      status: 'MENUNGGU_WADIR1',
      verifyUuid: null,
      verifyUrl: null,
      docHash: academicHash,
      kid: null,
      signedAt: null,
      signerNama: kaprodiSigner.nama,
      signerJabatan: kaprodiSigner.jabatan,
      qrDataUrl: '',
      approval: detail,
    };
  }

  /**
   * Tahap 2 — Pengesahan / Mengetahui oleh Wakil Direktur I Bidang Akademik.
   * Memvalidasi bahwa Tahap 1 telah selesai dan nilai belum berubah sejak disetujui Kaprodi,
   * lalu menerbitkan tanda tangan digital resmi (`document_signatures`) + status `DISAHKAN`.
   */
  static async approveKhsStage2Wadir1(opts: {
    mhsId: number;
    periodeId: string;
    actorUserId: number;
    withQr?: boolean;
  }): Promise<KhsApprovalResult> {
    const { mhsId, periodeId, actorUserId, withQr = true } = opts;
    const { refId, academicPayload, academicHash } = await DocumentSignatureService.buildKhsAcademicPayload(
      mhsId,
      periodeId,
    );

    const [existingApproval] = await db
      .select()
      .from(khsApprovals)
      .where(and(eq(khsApprovals.mahasiswaId, mhsId), eq(khsApprovals.periodeId, periodeId)))
      .limit(1);
    const existingSig = await DocumentSignatureService.getByRef('KHS', refId);

    if (
      !existingApproval ||
      (existingApproval.status !== 'MENUNGGU_WADIR1' && existingApproval.status !== 'DISAHKAN')
    ) {
      throw new Error('KHS belum disetujui Kaprodi (Tahap 1). Lakukan persetujuan Kaprodi terlebih dahulu.');
    }

    // Cek perubahan nilai antar tahap atau pasca-pengesahan
    const hashMatches = existingApproval.kaprodiDocHash === academicHash;
    const isLegacyValid =
      !hashMatches &&
      existingApproval.status === 'DISAHKAN' &&
      existingSig &&
      !(existingSig.payloadSnapshot as Record<string, unknown>).approvalChain &&
      extractLegacyAcademicHash(existingSig.payloadSnapshot as Record<string, unknown>) ===
        extractLegacyAcademicHash(academicPayload);

    if (!hashMatches && !isLegacyValid) {
      if (existingApproval.status === 'DISAHKAN' && existingSig) {
        const now = new Date();
        const reason = 'Nilai KHS berubah setelah disahkan. Dokumen harus disetujui ulang mulai Tahap 1.';
        await db
          .update(documentSignatures)
          .set({ revokedAt: now, revokedBy: actorUserId, revokeReason: reason })
          .where(eq(documentSignatures.id, existingSig.id));
        await db
          .update(khsApprovals)
          .set({ status: 'DICABUT', revokedAt: now, revokedBy: actorUserId, revokeReason: reason, updatedAt: now })
          .where(eq(khsApprovals.id, existingApproval.id));
      }
      throw new Error('Nilai KHS berubah setelah disetujui Kaprodi. Harap minta persetujuan ulang Kaprodi (Tahap 1).');
    }

    // Idempoten: sudah disahkan dengan snapshot valid → kembalikan QR/UUID yang sama.
    if (existingApproval.status === 'DISAHKAN' && existingSig) {
      const signRes = await DocumentSignatureService.toSignResult(existingSig, withQr);
      const detail = DocumentSignatureService.buildKhsApprovalDetail(mhsId, periodeId, existingApproval, existingSig);
      return { ...signRes, status: 'DISAHKAN', approval: detail };
    }

    const wadir1Signer = await DocumentSignatureService.resolveWadir1Signer();
    const now = new Date();
    const kaprodiApprovedAt = existingApproval.kaprodiApprovedAt ?? now;

    // Field volatil pemanggil (`actorUserId`) sengaja TIDAK dimasukkan ke payload yang di-hash.
    const payload: Record<string, unknown> = {
      ...academicPayload,
      signer: {
        nama: wadir1Signer.nama,
        jabatan: wadir1Signer.jabatan,
        nip: wadir1Signer.nip,
      },
      approvalChain: {
        kaprodi: {
          nama: existingApproval.kaprodiNama,
          jabatan: existingApproval.kaprodiJabatan,
          nip: existingApproval.kaprodiNip,
          approvedAt: kaprodiApprovedAt.toISOString(),
        },
        wadir1: {
          nama: wadir1Signer.nama,
          jabatan: wadir1Signer.jabatan,
          nip: wadir1Signer.nip,
          approvedAt: now.toISOString(),
        },
      },
      audit: { repository: TENANT_SIMAK },
    };

    const { row: sigRow, signResult } = await DocumentSignatureService.persistSignedSnapshotWithRow({
      docType: 'KHS',
      refId,
      payload,
      signer: wadir1Signer,
      withQr,
    });

    const [updatedApproval] = await db
      .update(khsApprovals)
      .set({
        status: 'DISAHKAN',
        wadir1UserId: wadir1Signer.userId,
        wadir1ActorUserId: actorUserId,
        wadir1Nama: wadir1Signer.nama,
        wadir1Jabatan: wadir1Signer.jabatan,
        wadir1Nip: wadir1Signer.nip,
        wadir1ApprovedAt: now,
        signatureId: sigRow.id,
        verifyUuid: sigRow.verifyUuid,
        revokedAt: null,
        revokedBy: null,
        revokeReason: null,
        updatedAt: now,
      })
      .where(eq(khsApprovals.id, existingApproval.id))
      .returning();

    const detail = DocumentSignatureService.buildKhsApprovalDetail(mhsId, periodeId, updatedApproval, sigRow);
    return { ...signResult, status: 'DISAHKAN', approval: detail };
  }

  /**
   * Override darurat khusus admin / super_admin: menjalankan Tahap 1 + Tahap 2
   * sekaligus sehingga status langsung `DISAHKAN` dan QR resmi diterbitkan.
   */
  static async approveKhsEmergencyFull(opts: {
    mhsId: number;
    periodeId: string;
    actorUserId: number;
    withQr?: boolean;
  }): Promise<KhsApprovalResult> {
    await DocumentSignatureService.approveKhsStage1Kaprodi({
      mhsId: opts.mhsId,
      periodeId: opts.periodeId,
      actorUserId: opts.actorUserId,
    });
    return DocumentSignatureService.approveKhsStage2Wadir1(opts);
  }

  /** Dispatcher utama approval KHS per tahap. */
  static async approveKhs(opts: {
    mhsId: number;
    periodeId: string;
    stage: KhsApprovalStage;
    actorUserId: number;
    withQr?: boolean;
    notifyWadir1?: boolean;
  }): Promise<KhsApprovalResult> {
    if (opts.stage === 'kaprodi') {
      const result = await DocumentSignatureService.approveKhsStage1Kaprodi({
        mhsId: opts.mhsId,
        periodeId: opts.periodeId,
        actorUserId: opts.actorUserId,
      });
      if ((opts.notifyWadir1 ?? true) && result.status === 'MENUNGGU_WADIR1') {
        try {
          const wadir1Ids = await NotificationService.resolveUserIdsByRoles(['wadir1']);
          if (wadir1Ids.length > 0) {
            await NotificationService.notify(wadir1Ids, {
              title: 'KHS Menunggu Pengesahan Wakil Direktur I',
              message: `1 KHS pada periode ${opts.periodeId} telah disetujui Kaprodi dan menunggu pengesahan (Mengetahui) serta penerbitan TTE Anda.`,
              link: '/khs',
            });
          }
        } catch {
          // Kegagalan notifikasi tidak menggagalkan approval Tahap 1.
        }
      }
      return result;
    }
    if (opts.stage === 'wadir1') {
      return DocumentSignatureService.approveKhsStage2Wadir1({
        mhsId: opts.mhsId,
        periodeId: opts.periodeId,
        actorUserId: opts.actorUserId,
        withQr: opts.withQr,
      });
    }
    return DocumentSignatureService.approveKhsEmergencyFull({
      mhsId: opts.mhsId,
      periodeId: opts.periodeId,
      actorUserId: opts.actorUserId,
      withQr: opts.withQr,
    });
  }

  /** Backward-compatible helper untuk penandatanganan penuh KHS. */
  static async signKhs(
    input: SignKhsInput,
    opts: { withQr?: boolean; actorUserId?: number } = {},
  ): Promise<SignResult> {
    const res = await DocumentSignatureService.approveKhsEmergencyFull({
      mhsId: input.mhsId,
      periodeId: input.periodeId,
      actorUserId: opts.actorUserId ?? 0,
      withQr: opts.withQr ?? true,
    });
    return {
      verifyUuid: res.verifyUuid ?? '',
      verifyUrl: res.verifyUrl ?? '',
      docHash: res.docHash ?? '',
      kid: res.kid ?? '',
      signedAt: res.signedAt ?? new Date().toISOString(),
      signerNama: res.signerNama ?? '',
      signerJabatan: res.signerJabatan,
      qrDataUrl: res.qrDataUrl,
    };
  }

  /**
   * Menandatangani SKPI (Surat Keterangan Pendamping Ijazah) secara idempoten.
   */
  static async signSkpi(mhsId: number, opts: { withQr?: boolean } = {}): Promise<SignResult> {
    const withQr = opts.withQr ?? true;
    const refId = `skpi:${mhsId}`;

    const mhs = await MahasiswaService.getById(mhsId);
    if (!mhs) throw new Error('Mahasiswa tidak ditemukan.');

    const kegiatan = await SkpiService.getKegiatanTerverifikasi(mhsId);
    const syarat = await SkpiService.getSyaratPenerbitan(mhsId, kegiatan.length);
    if (!syarat.terpenuhi) {
      throw new Error(syarat.alasan ?? 'Syarat penerbitan SKPI belum terpenuhi.');
    }

    const totalPoin = kegiatan.reduce((sum, k) => sum + (k.poin ?? 0), 0);
    const signer = await DocumentSignatureService.resolveSigner(mhs.programStudiId);
    const tahunTerbit = Number(getNowDateString().slice(0, 4));

    const payload: Record<string, unknown> = {
      tenant: TENANT_SIMAK,
      docType: 'SKPI',
      refId,
      mhsId,
      nim: mhs.nim,
      nama: mhs.nama,
      programStudiId: mhs.programStudiId ?? null,
      prodi: mhs.programStudi?.nama ?? null,
      jenjang: mhs.programStudi?.jenjang ?? null,
      tahunTerbit,
      totalPoin,
      totalKegiatan: kegiatan.length,
      kegiatan: kegiatan.map((k) => ({
        namaKegiatan: k.namaKegiatan,
        kategori: k.kategori?.nama ?? null,
        tanggalMulai: k.tanggalMulai,
        tanggalSelesai: k.tanggalSelesai ?? null,
        penyelenggara: k.penyelenggara ?? null,
        nomorSertifikat: k.nomorSertifikat ?? null,
        poin: k.poin ?? 0,
      })),
      signer: { nama: signer.nama, jabatan: signer.jabatan },
      audit: { repository: TENANT_SIMAK },
    };

    return DocumentSignatureService.persistSignedSnapshot({ docType: 'SKPI', refId, payload, signer, withQr });
  }

  /**
   * Menandatangani berkas dokumen tindak lanjut pembinaan / sidang komisi disiplin.
   */
  static async signTindakLanjut(
    tlId: number,
    docType: 'TL_COACHING' | 'TL_PEMANGGILAN_ORTU' | 'TL_BA_KOMDIS',
    approverRole: string,
    signer: { userId: number; nama: string; jabatan: string | null },
    snapshotPayload: Record<string, unknown>,
    opts: { withQr?: boolean } = {},
  ): Promise<SignResult> {
    const withQr = opts.withQr ?? true;
    const refId = `tl:${tlId}:${approverRole}`;
    const payload: Record<string, unknown> = {
      tenant: TENANT_SIMAK,
      docType,
      refId,
      tlId,
      approverRole,
      nama: snapshotPayload.nama,
      nim: snapshotPayload.nim,
      prodi: snapshotPayload.prodi,
      periodeNama: snapshotPayload.periodeId,
      signer: { nama: signer.nama, jabatan: signer.jabatan },
      snapshot: snapshotPayload,
      audit: { repository: TENANT_SIMAK },
    };

    return DocumentSignatureService.persistSignedSnapshot({
      docType,
      refId,
      payload,
      signer: {
        userId: signer.userId,
        nama: signer.nama,
        jabatan: signer.jabatan,
        nip: null,
      },
      withQr,
    });
  }

  /**
   * Membubuhkan paraf TTE QR pada versi kurikulum OBE yang disetujui Wadir 1.
   * Idempoten per (docType, refId).
   */
  static async signVersiKurikulum(
    versiId: number,
    payload: {
      nomor: string;
      kurikulumId: number;
      kurikulumKode: string;
      kurikulumNama: string;
      prodiId: number;
      prodiNama: string;
      snapshotSummary?: Record<string, unknown>;
    },
    signer: { userId: number; nama: string; jabatan: string | null },
    opts: { withQr?: boolean } = {},
  ): Promise<SignResult> {
    const withQr = opts.withQr ?? true;
    const refId = `versi:${versiId}`;
    const signedPayload: Record<string, unknown> = {
      tenant: TENANT_SIMAK,
      docType: 'VERSI_KURIKULUM',
      refId,
      versiId,
      nomor: payload.nomor,
      kurikulumId: payload.kurikulumId,
      kurikulumKode: payload.kurikulumKode,
      kurikulumNama: payload.kurikulumNama,
      prodiId: payload.prodiId,
      prodiNama: payload.prodiNama,
      snapshotSummary: payload.snapshotSummary ?? null,
      signer: { nama: signer.nama, jabatan: signer.jabatan },
      audit: { repository: TENANT_SIMAK },
    };

    return DocumentSignatureService.persistSignedSnapshot({
      docType: 'VERSI_KURIKULUM',
      refId,
      payload: signedPayload,
      signer: {
        userId: signer.userId,
        nama: signer.nama,
        jabatan: signer.jabatan,
        nip: null,
      },
      withQr,
    });
  }

  private static async persistSignedSnapshotWithRow(opts: {
    docType: DocType;
    refId: string;
    payload: Record<string, unknown>;
    signer: ResolvedSigner;
    withQr: boolean;
  }): Promise<{ row: typeof documentSignatures.$inferSelect; signResult: SignResult }> {
    const { docType, refId, payload, signer, withQr } = opts;
    const { activeKid, keys } = getSigningKeyConfig();
    const docHash = sha256Hex(canonicalJson(payload));

    const existing = await DocumentSignatureService.getByRef(docType, refId);
    if (existing && existing.docHash === docHash) {
      return { row: existing, signResult: await DocumentSignatureService.toSignResult(existing, withQr) };
    }

    if (existing) {
      await db
        .update(documentSignatures)
        .set({ revokedAt: new Date(), revokeReason: `Digantikan oleh snapshot ${docType} terbaru.` })
        .where(eq(documentSignatures.id, existing.id));
    }

    const signature = hmacSign(activeKid, keys[activeKid], docHash);
    const [inserted] = await db
      .insert(documentSignatures)
      .values({
        tenant: TENANT_SIMAK,
        docType,
        refId,
        docHash,
        signature,
        kid: activeKid,
        signerUserId: signer.userId,
        signerNama: signer.nama,
        signerJabatan: signer.jabatan,
        payloadSnapshot: payload,
      })
      .returning();

    return { row: inserted, signResult: await DocumentSignatureService.toSignResult(inserted, withQr) };
  }

  private static async persistSignedSnapshot(opts: {
    docType: DocType;
    refId: string;
    payload: Record<string, unknown>;
    signer: ResolvedSigner;
    withQr: boolean;
  }): Promise<SignResult> {
    const { signResult } = await DocumentSignatureService.persistSignedSnapshotWithRow(opts);
    return signResult;
  }

  /**
   * Daftar mahasiswa (per prodi atau global lintas prodi) & periode beserta
   * status approval 2 tahap + TTE KHS dan ringkasan hitungan per status.
   */
  static async listKhsSignStatus(params: {
    programStudiId?: number;
    periodeId: string;
    search?: string;
    status?: KhsStatusFilter;
    page?: number;
    limit?: number;
  }): Promise<KhsSignStatusPage> {
    const { programStudiId, periodeId } = params;
    const page = Math.max(1, Math.trunc(params.page ?? 1));
    const limit = Math.min(100, Math.max(1, Math.trunc(params.limit ?? 20)));
    const search = params.search?.trim();
    const status: KhsStatusFilter = params.status ?? 'all';

    const activeSigExists = sql`EXISTS (
      SELECT 1 FROM "document_signatures" ds
      WHERE ds."tenant" = ${TENANT_SIMAK}
        AND ds."doc_type" = 'KHS'
        AND ds."revoked_at" IS NULL
        AND ds."ref_id" = ('khs:' || ${mahasiswa.id} || ':' || ${periodeId})
    )`;

    const baseWhere = and(
      programStudiId ? eq(mahasiswa.programStudiId, programStudiId) : undefined,
      eq(mahasiswa.status, 'aktif'),
      search ? or(ilike(mahasiswa.nim, `%${search}%`), ilike(mahasiswa.nama, `%${search}%`)) : undefined,
    );

    const statusCondition =
      status === 'signed'
        ? sql`(${khsApprovals.status} = 'DISAHKAN' OR (${khsApprovals.id} IS NULL AND ${activeSigExists}))`
        : status === 'pending_wadir1'
          ? eq(khsApprovals.status, 'MENUNGGU_WADIR1')
          : status === 'revoked'
            ? eq(khsApprovals.status, 'DICABUT')
            : status === 'unsigned'
              ? sql`((${khsApprovals.id} IS NULL OR ${khsApprovals.status} = 'BELUM_DISETUJUI') AND NOT ${activeSigExists})`
              : undefined;

    const whereClause = and(baseWhere, statusCondition);

    // Hitung ringkasan per status pada scope (tanpa filter status) agar counter pill selalu akurat
    const [summaryRow] = await db
      .select({
        signed: sql<number>`count(*) FILTER (WHERE ${khsApprovals.status} = 'DISAHKAN' OR (${khsApprovals.id} IS NULL AND ${activeSigExists}))::int`,
        pendingWadir1: sql<number>`count(*) FILTER (WHERE ${khsApprovals.status} = 'MENUNGGU_WADIR1')::int`,
        revoked: sql<number>`count(*) FILTER (WHERE ${khsApprovals.status} = 'DICABUT')::int`,
        unsigned: sql<number>`count(*) FILTER (WHERE (${khsApprovals.id} IS NULL OR ${khsApprovals.status} = 'BELUM_DISETUJUI') AND NOT ${activeSigExists})::int`,
      })
      .from(mahasiswa)
      .leftJoin(khsApprovals, and(eq(khsApprovals.mahasiswaId, mahasiswa.id), eq(khsApprovals.periodeId, periodeId)))
      .where(baseWhere);

    const [totalRow] = await db
      .select({ total: count() })
      .from(mahasiswa)
      .leftJoin(khsApprovals, and(eq(khsApprovals.mahasiswaId, mahasiswa.id), eq(khsApprovals.periodeId, periodeId)))
      .where(whereClause);
    const total = totalRow?.total ?? 0;

    const rows = await db
      .select({
        id: mahasiswa.id,
        nim: mahasiswa.nim,
        nama: mahasiswa.nama,
        programStudiId: mahasiswa.programStudiId,
        prodiNama: programStudi.nama,
        approvalStatus: khsApprovals.status,
        kaprodiNama: khsApprovals.kaprodiNama,
        kaprodiJabatan: khsApprovals.kaprodiJabatan,
        kaprodiApprovedAt: khsApprovals.kaprodiApprovedAt,
        wadir1Nama: khsApprovals.wadir1Nama,
        wadir1Jabatan: khsApprovals.wadir1Jabatan,
        wadir1ApprovedAt: khsApprovals.wadir1ApprovedAt,
        approvalVerifyUuid: khsApprovals.verifyUuid,
      })
      .from(mahasiswa)
      .innerJoin(programStudi, eq(programStudi.id, mahasiswa.programStudiId))
      .leftJoin(khsApprovals, and(eq(khsApprovals.mahasiswaId, mahasiswa.id), eq(khsApprovals.periodeId, periodeId)))
      .where(whereClause)
      .orderBy(asc(mahasiswa.nim))
      .limit(limit)
      .offset((page - 1) * limit);

    const refIds = rows.map((r) => `khs:${r.id}:${periodeId}`);
    const sigRows = refIds.length
      ? await db
          .select()
          .from(documentSignatures)
          .where(
            and(
              eq(documentSignatures.tenant, TENANT_SIMAK),
              eq(documentSignatures.docType, 'KHS'),
              isNull(documentSignatures.revokedAt),
              inArray(documentSignatures.refId, refIds),
            ),
          )
          .orderBy(desc(documentSignatures.signedAt), desc(documentSignatures.id))
      : [];

    const pejabatGlobal = await SystemParameterService.getPejabatAkademik();
    const sigByRef = new Map<string, (typeof sigRows)[number]>();
    for (const s of sigRows) {
      if (!sigByRef.has(s.refId)) sigByRef.set(s.refId, s);
    }

    const data: KhsSignStatusItem[] = rows.map((r) => {
      const sig = sigByRef.get(`khs:${r.id}:${periodeId}`);
      let approvalStatus: KhsApprovalStatus = 'BELUM_DISETUJUI';
      if (r.approvalStatus) {
        approvalStatus = r.approvalStatus as KhsApprovalStatus;
      } else if (sig) {
        approvalStatus = 'DISAHKAN';
      }
      const isSigned = approvalStatus === 'DISAHKAN' && Boolean(sig);
      const globalKaprodi = r.programStudiId ? pejabatGlobal.kaprodiByProdi[String(r.programStudiId)] : undefined;

      let kaprodiNama = r.kaprodiNama ?? (isSigned ? (sig?.signerNama ?? null) : null);
      let kaprodiJabatan = r.kaprodiJabatan ?? (isSigned ? (sig?.signerJabatan ?? null) : null);
      let wadir1Nama = r.wadir1Nama ?? null;
      let wadir1Jabatan = r.wadir1Jabatan ?? null;

      if (
        (approvalStatus === 'MENUNGGU_WADIR1' || isSigned) &&
        globalKaprodi?.nama.trim() &&
        isGenericOfficialPlaceholder(kaprodiNama)
      ) {
        kaprodiNama = globalKaprodi.nama.trim();
        if (!kaprodiJabatan || kaprodiJabatan.trim().toLowerCase() === 'ketua program studi') {
          kaprodiJabatan = globalKaprodi.jabatan.trim() || `Ketua Program Studi ${r.prodiNama}`;
        }
      }
      if (isSigned && pejabatGlobal.wadir1.nama.trim() && isGenericOfficialPlaceholder(wadir1Nama)) {
        wadir1Nama = pejabatGlobal.wadir1.nama.trim();
        wadir1Jabatan = wadir1Jabatan || pejabatGlobal.wadir1.jabatan.trim() || 'Wakil Direktur I Bidang Akademik';
      }

      return {
        mahasiswaId: r.id,
        nim: r.nim,
        nama: r.nama,
        programStudiId: r.programStudiId,
        prodiNama: r.prodiNama,
        approvalStatus,
        signed: isSigned,
        kaprodiNama,
        kaprodiJabatan,
        kaprodiApprovedAt: toIso(r.kaprodiApprovedAt ?? (isSigned ? sig?.signedAt : null)),
        wadir1Nama,
        wadir1Jabatan,
        wadir1ApprovedAt: toIso(r.wadir1ApprovedAt),
        signerNama: isSigned ? (sig?.signerNama ?? wadir1Nama ?? kaprodiNama ?? null) : null,
        signerJabatan: isSigned ? (sig?.signerJabatan ?? wadir1Jabatan ?? kaprodiJabatan ?? null) : null,
        signedAt: isSigned && sig ? sig.signedAt.toISOString() : null,
        verifyUuid: isSigned && sig ? sig.verifyUuid : r.approvalStatus === 'DICABUT' ? r.approvalVerifyUuid : null,
      };
    });

    return {
      data,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      summaryCounts: {
        unsigned: summaryRow?.unsigned ?? 0,
        pendingWadir1: summaryRow?.pendingWadir1 ?? 0,
        signed: summaryRow?.signed ?? 0,
        revoked: summaryRow?.revoked ?? 0,
      },
    };
  }

  /**
   * Approval massal KHS (maks 50 per request), diproses per baris.
   * Saat Kaprodi menyelesaikan batch Tahap 1, mengirim 1 notifikasi ringkasan ke Wadir I.
   */
  static async approveKhsBulk(opts: {
    periodeId: string;
    mahasiswaIds: number[];
    stage: KhsApprovalStage;
    actorUserId: number;
  }): Promise<BulkSignKhsResult> {
    const { periodeId, mahasiswaIds, stage, actorUserId } = opts;
    const uniqueIds = [...new Set(mahasiswaIds)];
    const failed: { mahasiswaId: number; error: string }[] = [];
    let approvedCount = 0;

    for (const mhsId of uniqueIds) {
      try {
        await DocumentSignatureService.approveKhs({
          mhsId,
          periodeId,
          stage,
          actorUserId,
          withQr: false,
          notifyWadir1: false,
        });
        approvedCount++;
      } catch (e: unknown) {
        failed.push({
          mahasiswaId: mhsId,
          error: e instanceof Error ? e.message : 'Gagal memproses persetujuan KHS.',
        });
      }
    }

    if (stage === 'kaprodi' && approvedCount > 0) {
      try {
        const wadir1Ids = await NotificationService.resolveUserIdsByRoles(['wadir1']);
        if (wadir1Ids.length > 0) {
          await NotificationService.notify(wadir1Ids, {
            title: 'KHS Menunggu Pengesahan Wakil Direktur I',
            message: `${approvedCount} KHS pada periode ${periodeId} telah disetujui Kaprodi dan menunggu pengesahan (Mengetahui) serta penerbitan TTE Anda.`,
            link: '/khs',
          });
        }
      } catch {
        // Kegagalan notifikasi tidak menggagalkan hasil approval.
      }
    }

    return {
      total: uniqueIds.length,
      signedCount: approvedCount,
      approvedCount,
      stage,
      failedCount: failed.length,
      failed,
    };
  }

  /** Backward-compatible bulk wrapper. */
  static async signKhsBulk(periodeId: string, mahasiswaIds: number[], actorUserId = 0): Promise<BulkSignKhsResult> {
    return DocumentSignatureService.approveKhsBulk({
      periodeId,
      mahasiswaIds,
      stage: 'override_full',
      actorUserId,
    });
  }

  /** Verifikasi publik berdasarkan `verifyUuid`. */
  static async verify(uuid: string): Promise<VerifyResult> {
    const [row] = await db.select().from(documentSignatures).where(eq(documentSignatures.verifyUuid, uuid)).limit(1);
    if (!row) return { status: 'NOT_FOUND' };

    const snap = (row.payloadSnapshot as Record<string, unknown>) || {};
    const chain = (snap.approvalChain as Record<string, unknown> | undefined) ?? undefined;
    const kaprodiStep = (chain?.kaprodi as Record<string, unknown> | undefined) ?? undefined;
    const wadir1Step = (chain?.wadir1 as Record<string, unknown> | undefined) ?? undefined;

    const pejabatGlobal = row.docType === 'KHS' ? await SystemParameterService.getPejabatAkademik() : null;
    const snapProdiId = typeof snap.programStudiId === 'number' ? snap.programStudiId : null;
    const snapProdiNama = typeof snap.prodi === 'string' ? snap.prodi : null;
    const globalKaprodi = snapProdiId && pejabatGlobal ? pejabatGlobal.kaprodiByProdi[String(snapProdiId)] : undefined;
    const globalWadir1 = pejabatGlobal?.wadir1;

    const buildTracking = (isRevoked: boolean): ApprovalTrackingStep[] => {
      if (row.docType === 'BKD') {
        const dosenStep = (chain?.dosen as Record<string, unknown> | undefined) ?? undefined;
        const kaprodiBkdStep = (chain?.kaprodi as Record<string, unknown> | undefined) ?? undefined;
        const status = isRevoked ? 'REVOKED' : 'APPROVED';
        const dosenDate = typeof dosenStep?.signedAt === 'string' ? new Date(dosenStep.signedAt) : null;
        const kaprodiDate = typeof kaprodiBkdStep?.approvedAt === 'string' ? new Date(kaprodiBkdStep.approvedAt) : null;
        return [
          {
            stage: 'kaprodi',
            label: 'Ditandatangani Dosen Pengampu',
            nama:
              typeof dosenStep?.nama === 'string'
                ? dosenStep.nama
                : typeof snap.dosenNama === 'string'
                  ? snap.dosenNama
                  : null,
            jabatan: typeof dosenStep?.jabatan === 'string' ? dosenStep.jabatan : null,
            nuptk: cleanOfficialNuptk(
              typeof dosenStep?.nip === 'string'
                ? dosenStep.nip
                : typeof dosenStep?.nuptk === 'string'
                  ? dosenStep.nuptk
                  : null,
            ),
            nip: cleanOfficialNuptk(
              typeof dosenStep?.nip === 'string'
                ? dosenStep.nip
                : typeof dosenStep?.nuptk === 'string'
                  ? dosenStep.nuptk
                  : null,
            ),
            approvedAtWITA:
              dosenDate && !Number.isNaN(dosenDate.getTime()) ? formatDateTimeInTimezone(dosenDate) : null,
            status: status as 'APPROVED' | 'REVOKED',
          },
          {
            stage: 'kaprodi',
            label: 'Disetujui Ketua Program Studi',
            nama: typeof kaprodiBkdStep?.nama === 'string' ? kaprodiBkdStep.nama : row.signerNama,
            jabatan: typeof kaprodiBkdStep?.jabatan === 'string' ? kaprodiBkdStep.jabatan : row.signerJabatan,
            nuptk: cleanOfficialNuptk(
              typeof kaprodiBkdStep?.nip === 'string'
                ? kaprodiBkdStep.nip
                : typeof kaprodiBkdStep?.nuptk === 'string'
                  ? kaprodiBkdStep.nuptk
                  : null,
            ),
            nip: cleanOfficialNuptk(
              typeof kaprodiBkdStep?.nip === 'string'
                ? kaprodiBkdStep.nip
                : typeof kaprodiBkdStep?.nuptk === 'string'
                  ? kaprodiBkdStep.nuptk
                  : null,
            ),
            approvedAtWITA:
              kaprodiDate && !Number.isNaN(kaprodiDate.getTime()) ? formatDateTimeInTimezone(kaprodiDate) : null,
            status: status as 'APPROVED' | 'REVOKED',
          },
        ];
      }
      if (kaprodiStep || wadir1Step) {
        const kaprodiDate = typeof kaprodiStep?.approvedAt === 'string' ? new Date(kaprodiStep.approvedAt) : null;
        const wadir1Date = typeof wadir1Step?.approvedAt === 'string' ? new Date(wadir1Step.approvedAt) : row.signedAt;

        const rawKaprodiNama = typeof kaprodiStep?.nama === 'string' ? kaprodiStep.nama : null;
        const useGlobalKaprodi = isGenericOfficialPlaceholder(rawKaprodiNama) && Boolean(globalKaprodi?.nama.trim());
        const resolvedKaprodiNama = useGlobalKaprodi && globalKaprodi ? globalKaprodi.nama.trim() : rawKaprodiNama;
        const rawKaprodiNip = cleanOfficialNuptk(
          typeof kaprodiStep?.nuptk === 'string'
            ? kaprodiStep.nuptk
            : typeof kaprodiStep?.nip === 'string'
              ? kaprodiStep.nip
              : null,
        );
        const sameKaprodiAsGlobal =
          Boolean(globalKaprodi?.nama.trim()) && resolvedKaprodiNama?.trim() === globalKaprodi?.nama.trim();
        const resolvedKaprodiNip =
          rawKaprodiNip || (useGlobalKaprodi || sameKaprodiAsGlobal ? cleanOfficialNuptk(globalKaprodi?.nuptk) : null);

        const rawWadir1Nama = typeof wadir1Step?.nama === 'string' ? wadir1Step.nama : row.signerNama;
        const useGlobalWadir1 = isGenericOfficialPlaceholder(rawWadir1Nama) && Boolean(globalWadir1?.nama.trim());
        const resolvedWadir1Nama = useGlobalWadir1 && globalWadir1 ? globalWadir1.nama.trim() : rawWadir1Nama;
        const rawWadir1Nip = cleanOfficialNuptk(
          typeof wadir1Step?.nuptk === 'string'
            ? wadir1Step.nuptk
            : typeof wadir1Step?.nip === 'string'
              ? wadir1Step.nip
              : null,
        );
        const sameWadir1AsGlobal =
          Boolean(globalWadir1?.nama.trim()) && resolvedWadir1Nama?.trim() === globalWadir1?.nama.trim();
        const resolvedWadir1Nip =
          rawWadir1Nip || (useGlobalWadir1 || sameWadir1AsGlobal ? cleanOfficialNuptk(globalWadir1?.nuptk) : null);

        return [
          {
            stage: 'kaprodi',
            label: 'Disetujui Ketua Program Studi',
            nama: resolvedKaprodiNama,
            jabatan:
              typeof kaprodiStep?.jabatan === 'string'
                ? kaprodiStep.jabatan
                : globalKaprodi?.jabatan.trim() ||
                  (snapProdiNama ? `Ketua Program Studi ${snapProdiNama}` : 'Ketua Program Studi'),
            nuptk: resolvedKaprodiNip,
            nip: resolvedKaprodiNip,
            approvedAtWITA:
              kaprodiDate && !Number.isNaN(kaprodiDate.getTime()) ? formatDateTimeInTimezone(kaprodiDate) : null,
            status: isRevoked ? 'REVOKED' : 'APPROVED',
          },
          {
            stage: 'wadir1',
            label: 'Diketahui Wakil Direktur I Bidang Akademik',
            nama: resolvedWadir1Nama,
            jabatan:
              typeof wadir1Step?.jabatan === 'string'
                ? wadir1Step.jabatan
                : (row.signerJabatan ?? globalWadir1?.jabatan.trim() ?? 'Wakil Direktur I Bidang Akademik'),
            nuptk: resolvedWadir1Nip,
            nip: resolvedWadir1Nip,
            approvedAtWITA:
              wadir1Date && !Number.isNaN(wadir1Date.getTime())
                ? formatDateTimeInTimezone(wadir1Date)
                : formatDateTimeInTimezone(row.signedAt),
            status: isRevoked ? 'REVOKED' : 'APPROVED',
          },
        ];
      }
      return [
        {
          stage: 'kaprodi',
          label: 'Ditandatangani Secara Digital',
          nama:
            row.docType === 'KHS' && isGenericOfficialPlaceholder(row.signerNama) && globalWadir1?.nama.trim()
              ? globalWadir1.nama.trim()
              : row.signerNama,
          jabatan: row.signerJabatan,
          nuptk: null,
          nip: null,
          approvedAtWITA: formatDateTimeInTimezone(row.signedAt),
          status: isRevoked ? 'REVOKED' : 'APPROVED',
        },
      ];
    };

    if (row.revokedAt) {
      return {
        status: 'REVOKED',
        docType: row.docType,
        verifyUuid: row.verifyUuid,
        signedAtWITA: formatDateTimeInTimezone(row.signedAt),
        docHash: row.docHash,
        docHashShort: row.docHash.slice(0, 16),
        canDownloadSealedPdf: false,
        approvalTracking: buildTracking(true),
      };
    }

    const { keys } = getSigningKeyConfig();
    const secret = keys[row.kid];
    if (!secret || hmacSign(row.kid, secret, row.docHash) !== row.signature) {
      return { status: 'TAMPERED', docType: row.docType, verifyUuid: row.verifyUuid, canDownloadSealedPdf: false };
    }

    const nested = (snap.snapshot as Record<string, unknown>) || {};
    const rawNama = typeof snap.nama === 'string' ? snap.nama : (nested.nama as string | undefined);
    const rawNim = typeof snap.nim === 'string' ? snap.nim : (nested.nim as string | undefined);
    const rawProdi = typeof snap.prodi === 'string' ? snap.prodi : (nested.prodi as string | undefined);
    const rawPeriode =
      typeof snap.periodeNama === 'string' ? snap.periodeNama : (nested.periodeId as string | undefined);

    return {
      status: 'VALID',
      tenant: row.tenant,
      docType: row.docType,
      verifyUuid: row.verifyUuid,
      namaMask: typeof rawNama === 'string' ? maskNama(rawNama) : undefined,
      nimMask: typeof rawNim === 'string' ? maskNim(rawNim) : undefined,
      prodi: typeof rawProdi === 'string' ? rawProdi : undefined,
      periodeNama: typeof rawPeriode === 'string' ? rawPeriode : undefined,
      signerNama:
        row.docType === 'KHS' && isGenericOfficialPlaceholder(row.signerNama) && globalWadir1?.nama.trim()
          ? globalWadir1.nama.trim()
          : row.signerNama,
      signerJabatan: row.signerJabatan,
      signedAtWITA: formatDateTimeInTimezone(row.signedAt),
      docHash: row.docHash,
      docHashShort: row.docHash.slice(0, 16),
      canDownloadSealedPdf: true,
      approvalTracking: buildTracking(false),
    };
  }

  /**
   * Membuka snapshot tersegel KHS untuk verifikasi keidentikan & unduh PDF resmi
   * dari luar sistem (tanpa login) dengan konfirmasi faktor kedua berupa NIM mahasiswa
   * menggunakan perbandingan timing-safe SHA-256.
   */
  private static async getVerifiedSealedSnapshotInternal(
    uuid: string,
    inputConfirm: string,
    opts: { expectedDocType?: DocType; invalidTypeMessage?: string } = {},
  ): Promise<SealedDocumentSnapshotResult> {
    const [row] = await db.select().from(documentSignatures).where(eq(documentSignatures.verifyUuid, uuid)).limit(1);
    if (!row) {
      throw new DocumentSignatureError('NOT_FOUND', 'Dokumen tidak ditemukan pada registri verifikasi.');
    }
    if (row.revokedAt) {
      throw new DocumentSignatureError('REVOKED', 'Tanda tangan dokumen ini telah dicabut dan tidak lagi berlaku.');
    }
    if (opts.expectedDocType && row.docType !== opts.expectedDocType) {
      throw new DocumentSignatureError(
        'INVALID_TYPE',
        opts.invalidTypeMessage || 'Fitur unduh salinan tersegel ini tidak tersedia untuk jenis dokumen ini.',
      );
    }

    const { keys } = getSigningKeyConfig();
    const secret = keys[row.kid];
    if (!secret || hmacSign(row.kid, secret, row.docHash) !== row.signature) {
      throw new DocumentSignatureError('TAMPERED', 'Integritas tanda tangan digital gagal diverifikasi.');
    }

    const snap = (row.payloadSnapshot as Record<string, unknown>) || {};
    const identifiers = extractConfirmationIdentifiers(snap, row.docType);
    const candidate = inputConfirm.trim().toLowerCase();
    if (
      identifiers.length === 0 ||
      !candidate ||
      !identifiers.some((stored) => timingSafeEqual(sha256Buffer(candidate), sha256Buffer(stored)))
    ) {
      throw new DocumentSignatureError('NIM_MISMATCH', defaultConfirmMismatchMessage(row.docType));
    }

    const [kop, pejabatGlobal] = await Promise.all([
      SystemParameterService.getKopSurat(),
      SystemParameterService.getPejabatAkademik(),
    ]);
    let kopLogoDataUrl: string | null = null;
    if (kop.tampilkanLogo && kop.logoCustom) {
      try {
        const logoFile = await findKopLogoFile();
        if (logoFile) {
          const buf = await readFile(logoFile.path);
          const mime = logoFile.ext === '.png' ? 'image/png' : 'image/jpeg';
          kopLogoDataUrl = `data:${mime};base64,${buf.toString('base64')}`;
        }
      } catch {
        // Fallback ke logo bawaan di sisi frontend.
      }
    }

    const snapProdiId = typeof snap.programStudiId === 'number' ? snap.programStudiId : null;
    const snapProdiNama = typeof snap.prodi === 'string' ? snap.prodi : null;
    const globalKaprodi = snapProdiId ? pejabatGlobal.kaprodiByProdi[String(snapProdiId)] : undefined;
    const gKaprodiNuptk = cleanOfficialNuptk(globalKaprodi?.nuptk);
    const gWadir1Nuptk = cleanOfficialNuptk(pejabatGlobal.wadir1.nuptk);
    const pejabatFallback: SealedKhsSnapshotResult['pejabatFallback'] = {
      kaprodi: globalKaprodi?.nama.trim()
        ? {
            nama: globalKaprodi.nama.trim(),
            jabatan:
              globalKaprodi.jabatan.trim() ||
              (snapProdiNama ? `Ketua Program Studi ${snapProdiNama}` : 'Ketua Program Studi'),
            nuptk: gKaprodiNuptk,
            nip: gKaprodiNuptk,
          }
        : undefined,
      wadir1: pejabatGlobal.wadir1.nama.trim()
        ? {
            nama: pejabatGlobal.wadir1.nama.trim(),
            jabatan: pejabatGlobal.wadir1.jabatan.trim() || 'Wakil Direktur I Bidang Akademik',
            nuptk: gWadir1Nuptk,
            nip: gWadir1Nuptk,
          }
        : undefined,
    };

    return {
      docType: row.docType,
      verifyUuid: row.verifyUuid,
      verifyUrl: `${getVerifyBaseUrl()}/v/${row.verifyUuid}`,
      docHash: row.docHash,
      kid: row.kid,
      signedAt: row.signedAt.toISOString(),
      signedAtWITA: formatDateTimeInTimezone(row.signedAt),
      signerNama: row.signerNama,
      signerJabatan: row.signerJabatan,
      payloadSnapshot: snap,
      kop,
      kopLogoDataUrl,
      pejabatFallback,
    };
  }

  /** Snapshot publik generik untuk semua jenis dokumen valid (konfirmasi identitas sesuai jenis). */
  static async getVerifiedSealedSnapshot(uuid: string, confirmValue: string): Promise<SealedDocumentSnapshotResult> {
    return DocumentSignatureService.getVerifiedSealedSnapshotInternal(uuid, confirmValue, {
      invalidTypeMessage: 'Jenis dokumen ini belum mendukung salinan tersegel.',
    });
  }

  static async getVerifiedKhsSealedSnapshot(uuid: string, inputNim: string): Promise<SealedKhsSnapshotResult> {
    return DocumentSignatureService.getVerifiedSealedSnapshotInternal(uuid, inputNim, {
      expectedDocType: 'KHS',
      invalidTypeMessage: 'Fitur unduh salinan tersegel ini hanya tersedia untuk dokumen KHS.',
    });
  }

  /** Mencabut tanda tangan dan menyinkronkan status `khs_approvals` jika bertipe KHS. */
  static async revoke(uuid: string, userId: number, reason: string): Promise<void> {
    const [row] = await db.select().from(documentSignatures).where(eq(documentSignatures.verifyUuid, uuid)).limit(1);
    if (!row) throw new Error('Tanda tangan tidak ditemukan.');
    const now = new Date();
    if (!row.revokedAt) {
      await db
        .update(documentSignatures)
        .set({ revokedAt: now, revokedBy: userId, revokeReason: reason })
        .where(eq(documentSignatures.id, row.id));
    }

    if (row.docType === 'KHS') {
      const parsed = parseKhsRef(row.refId);
      if (parsed) {
        await db
          .update(khsApprovals)
          .set({
            status: 'DICABUT',
            revokedAt: now,
            revokedBy: userId,
            revokeReason: reason,
            updatedAt: now,
          })
          .where(and(eq(khsApprovals.mahasiswaId, parsed.mhsId), eq(khsApprovals.periodeId, parsed.periodeId)));
      }
    } else if (row.docType === 'BKD') {
      const m = /^bkd:(\d+):(.+)$/.exec(row.refId);
      if (m) {
        const dosenId = Number(m[1]);
        const periodeId = m[2];
        await db
          .update(bkdApprovals)
          .set({
            status: 'DICABUT',
            revokedAt: now,
            revokedBy: userId,
            revokeReason: reason,
            updatedAt: now,
          })
          .where(and(eq(bkdApprovals.dosenId, dosenId), eq(bkdApprovals.periodeId, periodeId)));
      }
    }
  }

  static async getManyByUuids(uuids: string[]) {
    const unique = [...new Set(uuids)];
    if (unique.length === 0) return [];
    return db.select().from(documentSignatures).where(inArray(documentSignatures.verifyUuid, unique));
  }

  static async getActiveByRefs(
    docType: DocType,
    refIds: string[],
  ): Promise<Map<string, typeof documentSignatures.$inferSelect>> {
    const unique = [...new Set(refIds)];
    const result = new Map<string, typeof documentSignatures.$inferSelect>();
    if (unique.length === 0) return result;
    const rows = await db
      .select()
      .from(documentSignatures)
      .where(
        and(
          eq(documentSignatures.tenant, TENANT_SIMAK),
          eq(documentSignatures.docType, docType),
          isNull(documentSignatures.revokedAt),
          inArray(documentSignatures.refId, unique),
        ),
      )
      .orderBy(desc(documentSignatures.signedAt), desc(documentSignatures.id));
    for (const row of rows) {
      if (!result.has(row.refId)) result.set(row.refId, row);
    }
    return result;
  }

  static async assertRefsInScope(user: UserPayload | null, uuids: string[]): Promise<void> {
    const rows = await DocumentSignatureService.getManyByUuids(uuids);
    const mhsIds: number[] = [];
    const dosenIds: number[] = [];
    for (const r of rows) {
      if (r.docType === 'BKD') {
        const mb = /^bkd:(\d+):/.exec(r.refId);
        if (!mb) {
          throw new Error('Akses ditolak. Referensi dokumen BKD tidak valid.');
        }
        dosenIds.push(Number(mb[1]));
        continue;
      }
      const m = /^khs:(\d+):/.exec(r.refId) ?? /^skpi:(\d+)$/.exec(r.refId);
      if (!m) {
        throw new Error('Akses ditolak. Hanya dokumen KHS/SKPI/BKD yang dapat dicabut pada jalur ini.');
      }
      mhsIds.push(Number(m[1]));
    }
    const uniqueMhsIds = [...new Set(mhsIds)];
    const uniqueDosenIds = [...new Set(dosenIds)];
    if (uniqueMhsIds.length === 0 && uniqueDosenIds.length === 0) return;

    const allowed = await ProdiScopeService.getUserAccessibleProdiIds(user);
    if (allowed === null) return;
    const allowedSet = new Set(allowed);

    const outOfScope: number[] = [];
    if (uniqueMhsIds.length > 0) {
      const found = await db
        .select({ id: mahasiswa.id, programStudiId: mahasiswa.programStudiId })
        .from(mahasiswa)
        .where(inArray(mahasiswa.id, uniqueMhsIds));
      const prodiById = new Map(found.map((r) => [r.id, r.programStudiId]));
      for (const id of uniqueMhsIds) {
        const prodiId = prodiById.get(id);
        if (prodiId == null || !allowedSet.has(prodiId)) outOfScope.push(id);
      }
    }
    if (uniqueDosenIds.length > 0) {
      const foundDosen = await db
        .select({ id: dosen.id, programStudiId: dosen.programStudiId })
        .from(dosen)
        .where(inArray(dosen.id, uniqueDosenIds));
      const prodiByDosen = new Map(foundDosen.map((r) => [r.id, r.programStudiId]));
      for (const id of uniqueDosenIds) {
        const prodiId = prodiByDosen.get(id);
        if (prodiId == null || !allowedSet.has(prodiId)) outOfScope.push(id);
      }
    }
    if (outOfScope.length > 0) {
      throw new Error('Akses ditolak. Ada dokumen di luar lingkup prodi Anda.');
    }
  }

  /**
   * Memastikan seluruh `verifyUuid` yang ditemukan bertipe `KHS` (dipakai untuk
   * membatasi kewenangan cabut Wakil Direktur I hanya pada dokumen KHS).
   */
  static async assertKhsOnlyRefs(uuids: string[]): Promise<void> {
    const rows = await DocumentSignatureService.getManyByUuids(uuids);
    const nonKhs = rows.filter((r) => r.docType !== 'KHS' || !/^khs:\d+:/.test(r.refId));
    if (nonKhs.length > 0) {
      throw new Error('Akses ditolak. Wakil Direktur I hanya dapat mencabut tanda tangan dokumen KHS.');
    }
  }

  static async revokeBulk(uuids: string[], userId: number, reason: string): Promise<BulkRevokeResult> {
    const uniqueIds = [...new Set(uuids)];
    const failed: { uuid: string; error: string }[] = [];
    let revokedCount = 0;

    for (const uuid of uniqueIds) {
      try {
        await DocumentSignatureService.revoke(uuid, userId, reason);
        revokedCount++;
      } catch (e: unknown) {
        failed.push({ uuid, error: e instanceof Error ? e.message : 'Gagal mencabut tanda tangan.' });
      }
    }

    return { total: uniqueIds.length, revokedCount, failedCount: failed.length, failed };
  }

  private static async toSignResult(row: typeof documentSignatures.$inferSelect, withQr = true): Promise<SignResult> {
    const verifyUrl = `${getVerifyBaseUrl()}/v/${row.verifyUuid}`;
    let qrDataUrl = '';
    if (withQr) {
      try {
        qrDataUrl = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 240 });
      } catch {
        // QR gagal dibuat — dokumen tetap dapat dicetak tanpa gambar QR.
      }
    }
    return {
      verifyUuid: row.verifyUuid,
      verifyUrl,
      docHash: row.docHash,
      kid: row.kid,
      signedAt: row.signedAt.toISOString(),
      signerNama: row.signerNama,
      signerJabatan: row.signerJabatan,
      qrDataUrl,
    };
  }

  private static async lookupDosenByEmail(
    email: string | null | undefined,
  ): Promise<{ nuptk: string | null; fullName: string | null }> {
    if (!email) return { nuptk: null, fullName: null };
    try {
      const [row] = await db
        .select({
          nuptk: dosen.nuptk,
          gelarDepan: dosen.gelarDepan,
          nama: dosen.nama,
          gelarBelakang: dosen.gelarBelakang,
        })
        .from(dosen)
        .where(sql`lower(${dosen.email}) = lower(${email})`)
        .limit(1);
      if (!row) return { nuptk: null, fullName: null };
      return { nuptk: cleanOfficialNuptk(row.nuptk), fullName: formatDosenFullName(row) };
    } catch {
      return { nuptk: null, fullName: null };
    }
  }

  /**
   * Resolusi Kaprodi otoritatif berdasarkan program studi mahasiswa.
   * Prioritas 1: Pengaturan global (`pejabat_akademik_global.kaprodiByProdi[prodiId]`).
   * Prioritas 2: Akun aktif ber-role `kaprodi` dalam scope prodi + data gelar/NIP tabel `dosen`.
   */
  static async resolveKaprodiSigner(programStudiId: number | null): Promise<ResolvedSigner> {
    const fallback: ResolvedSigner = {
      userId: null,
      nama: 'Ketua Program Studi',
      jabatan: 'Ketua Program Studi',
      nip: null,
    };
    if (!programStudiId) return fallback;

    try {
      const [[prodi], globalCfg] = await Promise.all([
        db.select({ nama: programStudi.nama }).from(programStudi).where(eq(programStudi.id, programStudiId)).limit(1),
        SystemParameterService.getPejabatAkademik(),
      ]);
      const defaultJabatan = prodi ? `Ketua Program Studi ${prodi.nama}` : 'Ketua Program Studi';

      // Cari akun Kaprodi aktif ter-scope agar `userId` tetap tertaut bila tersedia.
      const prodiRoleUserIds = await db
        .selectDistinct({ userId: userRoles.userId })
        .from(userRoles)
        .where(eq(userRoles.role, 'kaprodi'));
      const candidateIds = prodiRoleUserIds.map((r) => r.userId);

      const scopedRows = await db
        .select({ userId: userProdiScopes.userId })
        .from(userProdiScopes)
        .where(eq(userProdiScopes.programStudiId, programStudiId));
      const scopedUserIds = new Set(scopedRows.map((s) => s.userId));

      const kaprodiUsers = await db
        .select({
          id: users.id,
          nama: users.nama,
          email: users.email,
          isGlobalScope: users.isGlobalScope,
          prodiIds: users.prodiIds,
        })
        .from(users)
        .where(
          and(
            eq(users.isActive, true),
            candidateIds.length > 0
              ? or(inArray(users.id, candidateIds), eq(users.role, 'kaprodi'))
              : eq(users.role, 'kaprodi'),
          ),
        )
        .orderBy(asc(users.id));

      const matchedUser =
        kaprodiUsers.find(
          (u) =>
            u.isGlobalScope ||
            (Array.isArray(u.prodiIds) && u.prodiIds.includes(programStudiId)) ||
            scopedUserIds.has(u.id),
        ) ?? null;

      // Prioritas 1: Pengaturan global per Prodi
      const globalKaprodi = globalCfg.kaprodiByProdi[String(programStudiId)];
      if (globalKaprodi?.nama.trim()) {
        return {
          userId: matchedUser?.id ?? null,
          nama: globalKaprodi.nama.trim(),
          jabatan: globalKaprodi.jabatan.trim() || defaultJabatan,
          nip: cleanOfficialNuptk(globalKaprodi.nuptk),
        };
      }

      // Prioritas 2: Akun Kaprodi aktif + enrichment gelar & NUPTK dari tabel dosen
      if (matchedUser) {
        const dsn = await DocumentSignatureService.lookupDosenByEmail(matchedUser.email);
        return {
          userId: matchedUser.id,
          nama: dsn.fullName || matchedUser.nama,
          jabatan: defaultJabatan,
          nip: dsn.nuptk,
        };
      }

      return { userId: null, nama: 'Pimpinan Politeknik Sorowako', jabatan: defaultJabatan, nip: null };
    } catch {
      return fallback;
    }
  }

  /**
   * Resolusi Wakil Direktur I Bidang Akademik secara deterministik.
   * Prioritas 1: Pengaturan global (`pejabat_akademik_global.wadir1`).
   * Prioritas 2: Akun aktif ber-role `wadir1` (`orderBy(asc(users.id))`) + gelar/NIP tabel `dosen`.
   */
  private static async resolveWadir1Signer(): Promise<ResolvedSigner> {
    const fallback: ResolvedSigner = {
      userId: null,
      nama: 'Wakil Direktur I Bidang Akademik',
      jabatan: 'Wakil Direktur I Bidang Akademik',
      nip: null,
    };

    try {
      const [globalCfg, roleUserIds] = await Promise.all([
        SystemParameterService.getPejabatAkademik(),
        db.selectDistinct({ userId: userRoles.userId }).from(userRoles).where(eq(userRoles.role, 'wadir1')),
      ]);
      const candidateIds = roleUserIds.map((r) => r.userId);

      const [wadir1] = await db
        .select({ id: users.id, nama: users.nama, email: users.email })
        .from(users)
        .where(
          and(
            eq(users.isActive, true),
            candidateIds.length > 0
              ? or(inArray(users.id, candidateIds), eq(users.role, 'wadir1'))
              : eq(users.role, 'wadir1'),
          ),
        )
        .orderBy(asc(users.id))
        .limit(1);

      // Prioritas 1: Pengaturan global Wadir I
      if (globalCfg.wadir1.nama.trim()) {
        return {
          userId: wadir1?.id ?? null,
          nama: globalCfg.wadir1.nama.trim(),
          jabatan: globalCfg.wadir1.jabatan.trim() || 'Wakil Direktur I Bidang Akademik',
          nip: cleanOfficialNuptk(globalCfg.wadir1.nuptk),
        };
      }

      // Prioritas 2: Akun Wadir I aktif + enrichment gelar & NUPTK dari tabel dosen
      if (!wadir1) return fallback;
      const dsn = await DocumentSignatureService.lookupDosenByEmail(wadir1.email);
      return {
        userId: wadir1.id,
        nama: dsn.fullName || wadir1.nama,
        jabatan: 'Wakil Direktur I Bidang Akademik',
        nip: dsn.nuptk,
      };
    } catch {
      return fallback;
    }
  }

  private static async resolveSigner(programStudiId: number | null): Promise<ResolvedSigner> {
    return DocumentSignatureService.resolveKaprodiSigner(programStudiId);
  }
}
