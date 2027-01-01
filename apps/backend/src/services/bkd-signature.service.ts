import { and, desc, eq, isNull } from 'drizzle-orm';
import QRCode from 'qrcode';
import { bkdApprovals, documentSignatures, dosen } from '../models/schema';
import { db } from '../utils/db';
import { canonicalJson, getSigningKeyConfig, getVerifyBaseUrl, hmacSign, sha256Hex } from '../utils/document-signing';
import { formatDateTimeInTimezone } from '../utils/timezone';
import { BkdService } from './bkd.service';
import { DocumentSignatureService } from './document-signature.service';
import { NotificationService } from './notification.service';

export type BkdApprovalStatus = 'BELUM_DITANDATANGANI' | 'DITANDATANGANI' | 'DISETUJUI' | 'DICABUT';

const TENANT_SIMAK = 'simak';
const DOC_TYPE_BKD = 'BKD';

export interface BkdSignatureDetail {
  dosenId: number;
  periodeId: string;
  status: BkdApprovalStatus;
  isStale: boolean;
  dosenNama: string | null;
  dosenJabatan: string | null;
  dosenNip: string | null;
  dosenSignedAt: string | null;
  dosenSignedAtWITA: string | null;
  kaprodiNama: string | null;
  kaprodiJabatan: string | null;
  kaprodiNip: string | null;
  kaprodiApprovedAt: string | null;
  kaprodiApprovedAtWITA: string | null;
  verifyUuid: string | null;
  verifyUrl: string | null;
  docHash: string | null;
  kid: string | null;
  signedAt: string | null;
  signedAtWITA: string | null;
  signerNama: string | null;
  signerJabatan: string | null;
  revokedAt: string | null;
  revokeReason: string | null;
  qrDataUrl: string;
}

function bkdRefId(dosenId: number, periodeId: string): string {
  return `bkd:${dosenId}:${periodeId}`;
}

function toIso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

function toWita(d: Date | null | undefined): string | null {
  return d ? formatDateTimeInTimezone(d) : null;
}

function formatDosenFullName(d: { gelarDepan?: string | null; nama: string; gelarBelakang?: string | null }): string {
  const depan = d.gelarDepan?.trim() || '';
  const nama = d.nama.trim();
  const belakang = d.gelarBelakang?.trim() || '';
  const base = [depan, nama].filter(Boolean).join(' ');
  return belakang ? `${base}, ${belakang}` : base;
}

export class BkdSignatureService {
  private static async getApproval(dosenId: number, periodeId: string) {
    const [row] = await db
      .select()
      .from(bkdApprovals)
      .where(and(eq(bkdApprovals.dosenId, dosenId), eq(bkdApprovals.periodeId, periodeId)))
      .limit(1);
    return row ?? null;
  }

  private static async getActiveSignatureByRef(refId: string) {
    const [row] = await db
      .select()
      .from(documentSignatures)
      .where(
        and(
          eq(documentSignatures.tenant, TENANT_SIMAK),
          eq(documentSignatures.docType, DOC_TYPE_BKD),
          eq(documentSignatures.refId, refId),
          isNull(documentSignatures.revokedAt),
        ),
      )
      .orderBy(desc(documentSignatures.signedAt), desc(documentSignatures.id))
      .limit(1);
    return row ?? null;
  }

  /** Snapshot kanonik BKD (tanpa field volatil) untuk hashing & deteksi drift. */
  static async buildPayload(dosenId: number, periodeId: string) {
    const rekap = await BkdService.getRekap(dosenId, periodeId);
    const [profil] = await db
      .select({ programStudiId: dosen.programStudiId })
      .from(dosen)
      .where(eq(dosen.id, dosenId))
      .limit(1);
    const refId = bkdRefId(dosenId, periodeId);

    const payload: Record<string, unknown> = {
      tenant: TENANT_SIMAK,
      docType: DOC_TYPE_BKD,
      refId,
      dosenId,
      dosenNama: rekap.dosen.nama,
      nama: rekap.dosen.nama,
      nip: rekap.dosen.nip,
      nuptk: rekap.dosen.nuptk ?? null,
      nidn: rekap.dosen.nidn ?? null,
      prodi: rekap.dosen.prodi,
      programStudiId: profil?.programStudiId ?? null,
      periodeId,
      periodeNama: rekap.periode.nama,
      ringkasan: rekap.ringkasan,
      // Seluruh array diurutkan deterministik agar hash tidak berubah hanya karena urutan query.
      mengajar: [...rekap.mengajar]
        .sort((a, b) => a.kelasId - b.kelasId)
        .map((m) => ({
          kelasId: m.kelasId,
          namaKelas: m.namaKelas,
          mataKuliah: m.mataKuliah,
          jumlahPertemuan: m.jumlahPertemuan,
          totalMenit: m.totalMenit,
          presensi: m.presensi,
          pertemuan: [...m.pertemuan].sort((a, b) => a.bapId - b.bapId),
        })),
      rekapPresensi: [...rekap.rekapPresensi]
        .sort((a, b) => a.kelasId - b.kelasId)
        .map((r) => ({
          kelasId: r.kelasId,
          namaKelas: r.namaKelas,
          mataKuliah: r.mataKuliah,
          jumlahPertemuan: r.jumlahPertemuan,
          totalMenit: r.totalMenit,
          mahasiswa: [...r.mahasiswa].sort((a, b) => a.nim.localeCompare(b.nim)),
        })),
      mengajarPraktikum: [...(rekap.mengajarPraktikum || [])]
        .sort((a, b) => a.rombelId - b.rombelId)
        .map((m) => ({
          rombelId: m.rombelId,
          namaGroup: m.namaGroup,
          kelasId: m.kelasId,
          namaKelas: m.namaKelas,
          mataKuliah: m.mataKuliah,
          distribusi: m.distribusi
            ? {
                id: m.distribusi.id,
                mode: m.distribusi.mode,
                catatan: m.distribusi.catatan,
                kreditKe: m.distribusi.kreditKe,
                ditetapkanAt:
                  m.distribusi.ditetapkanAt instanceof Date
                    ? m.distribusi.ditetapkanAt.toISOString()
                    : String(m.distribusi.ditetapkanAt),
              }
            : null,
          jumlahPertemuan: m.jumlahPertemuan,
          totalMenit: m.totalMenit,
          presensi: m.presensi,
          pertemuan: [...m.pertemuan].sort((a, b) => a.bapId - b.bapId),
        })),
      rekapPresensiPraktikum: [...(rekap.rekapPresensiPraktikum || [])]
        .sort((a, b) => a.rombelId - b.rombelId)
        .map((r) => ({
          rombelId: r.rombelId,
          namaGroup: r.namaGroup,
          kelasId: r.kelasId,
          namaKelas: r.namaKelas,
          mataKuliah: r.mataKuliah,
          distribusi: r.distribusi
            ? {
                id: r.distribusi.id,
                mode: r.distribusi.mode,
                catatan: r.distribusi.catatan,
                kreditKe: r.distribusi.kreditKe,
                ditetapkanAt:
                  r.distribusi.ditetapkanAt instanceof Date
                    ? r.distribusi.ditetapkanAt.toISOString()
                    : String(r.distribusi.ditetapkanAt),
              }
            : null,
          jumlahPertemuan: r.jumlahPertemuan,
          totalMenit: r.totalMenit,
          mahasiswa: [...r.mahasiswa].sort((a, b) => a.nim.localeCompare(b.nim)),
        })),
      bimbingan: [...rekap.bimbingan]
        .sort((a, b) =>
          `${a.mahasiswa?.nim ?? ''}|${a.mahasiswa?.nama ?? ''}`.localeCompare(
            `${b.mahasiswa?.nim ?? ''}|${b.mahasiswa?.nama ?? ''}`,
          ),
        )
        .map((b) => ({
          nim: b.mahasiswa?.nim ?? null,
          nama: b.mahasiswa?.nama ?? null,
          isApproved: b.isApproved,
          statusBkd: b.statusBkd,
          topikBimbingan: (b as { topikBimbingan?: string | null }).topikBimbingan ?? null,
          sesi: [...(b.sesi || [])]
            .sort((x, y) => String(x.tanggalBimbingan ?? '').localeCompare(String(y.tanggalBimbingan ?? '')))
            .map((s) => ({
              tanggalBimbingan: s.tanggalBimbingan ?? null,
              topikBimbingan: s.topikBimbingan ?? null,
              statusBkd: s.statusBkd,
            })),
        })),
    };

    const docHash = sha256Hex(canonicalJson(payload));
    return { payload, docHash, refId, rekap };
  }

  private static async resolveDosen(dosenId: number) {
    const row = await db.query.dosen.findFirst({
      where: eq(dosen.id, dosenId),
      with: { programStudi: true },
    });
    if (!row) throw new Error('Profil Dosen tidak ditemukan.');
    return row;
  }

  private static async revokeActiveSig(refId: string, userId: number | null, reason: string) {
    const active = await BkdSignatureService.getActiveSignatureByRef(refId);
    if (!active) return;
    await db
      .update(documentSignatures)
      .set({ revokedAt: new Date(), revokedBy: userId, revokeReason: reason })
      .where(eq(documentSignatures.id, active.id));
  }

  private static async toDetail(
    dosenId: number,
    periodeId: string,
    opts: { withQr?: boolean } = {},
  ): Promise<BkdSignatureDetail> {
    const approval = await BkdSignatureService.getApproval(dosenId, periodeId);
    const refId = bkdRefId(dosenId, periodeId);
    const activeSig = await BkdSignatureService.getActiveSignatureByRef(refId);
    const withQr = opts.withQr ?? true;

    let status: BkdApprovalStatus = (approval?.status as BkdApprovalStatus) ?? 'BELUM_DITANDATANGANI';
    let isStale = false;
    let sig: typeof documentSignatures.$inferSelect | null = activeSig;

    if (approval && (status === 'DITANDATANGANI' || status === 'DISETUJUI')) {
      try {
        const { docHash } = await BkdSignatureService.buildPayload(dosenId, periodeId);
        if (approval.dosenDocHash && approval.dosenDocHash !== docHash) {
          isStale = true;
          if (status === 'DISETUJUI' && sig) {
            const now = new Date();
            const reason = 'Data BKD berubah setelah disetujui. Dokumen harus ditandatangani ulang.';
            await db
              .update(documentSignatures)
              .set({ revokedAt: now, revokeReason: reason })
              .where(eq(documentSignatures.id, sig.id));
            await db
              .update(bkdApprovals)
              .set({
                status: 'DICABUT',
                revokedAt: now,
                revokeReason: reason,
                updatedAt: now,
              })
              .where(and(eq(bkdApprovals.dosenId, dosenId), eq(bkdApprovals.periodeId, periodeId)));
            status = 'DICABUT';
            sig = null;
          }
        }
      } catch {
        // Abaikan kegagalan hitung data sementara saat membaca status.
      }
    }

    const statusNow = status;
    const isApproved = statusNow === 'DISETUJUI';
    const verifyUuid = isApproved && sig ? sig.verifyUuid : (approval?.verifyUuid ?? null);
    const verifyUrl = verifyUuid ? `${getVerifyBaseUrl()}/v/${verifyUuid}` : null;
    let qrDataUrl = '';
    if (withQr && isApproved && sig && verifyUrl) {
      try {
        qrDataUrl = await QRCode.toDataURL(verifyUrl, { margin: 1, width: 240 });
      } catch {
        // QR opsional
      }
    }

    return {
      dosenId,
      periodeId,
      status: statusNow,
      isStale,
      dosenNama: approval?.dosenNama ?? null,
      dosenJabatan: approval?.dosenJabatan ?? null,
      dosenNip: approval?.dosenNip ?? null,
      dosenSignedAt: toIso(approval?.dosenSignedAt),
      dosenSignedAtWITA: toWita(approval?.dosenSignedAt),
      kaprodiNama: approval?.kaprodiNama ?? null,
      kaprodiJabatan: approval?.kaprodiJabatan ?? null,
      kaprodiNip: approval?.kaprodiNip ?? null,
      kaprodiApprovedAt: toIso(approval?.kaprodiApprovedAt),
      kaprodiApprovedAtWITA: toWita(approval?.kaprodiApprovedAt),
      verifyUuid,
      verifyUrl,
      docHash: sig?.docHash ?? approval?.dosenDocHash ?? null,
      kid: sig?.kid ?? null,
      signedAt: toIso(sig?.signedAt),
      signedAtWITA: toWita(sig?.signedAt),
      signerNama: sig?.signerNama ?? approval?.kaprodiNama ?? null,
      signerJabatan: sig?.signerJabatan ?? approval?.kaprodiJabatan ?? null,
      revokedAt: toIso(approval?.revokedAt ?? sig?.revokedAt),
      revokeReason: approval?.revokeReason ?? sig?.revokeReason ?? null,
      qrDataUrl,
    };
  }

  static async getStatus(dosenId: number, periodeId: string): Promise<BkdSignatureDetail> {
    return BkdSignatureService.toDetail(dosenId, periodeId, { withQr: true });
  }

  /** Tahap 1 — Dosen pengampu menandatangani BKD miliknya. */
  static async signDosen(opts: {
    dosenId: number;
    periodeId: string;
    actorUserId: number;
  }): Promise<BkdSignatureDetail> {
    const { dosenId, periodeId, actorUserId } = opts;
    await BkdSignatureService.resolveDosen(dosenId);
    const { docHash, refId } = await BkdSignatureService.buildPayload(dosenId, periodeId);

    const existing = await BkdSignatureService.getApproval(dosenId, periodeId);
    const activeSig = await BkdSignatureService.getActiveSignatureByRef(refId);

    // Idempoten: sudah disetujui dan data tidak berubah.
    if (existing?.status === 'DISETUJUI' && activeSig && existing.dosenDocHash === docHash) {
      return BkdSignatureService.toDetail(dosenId, periodeId);
    }

    const now = new Date();
    if (activeSig) {
      await BkdSignatureService.revokeActiveSig(
        refId,
        actorUserId,
        'Data BKD berubah; memerlukan persetujuan ulang Dosen & Prodi.',
      );
    }

    await db
      .insert(bkdApprovals)
      .values({
        dosenId,
        periodeId,
        status: 'DITANDATANGANI',
        dosenUserId: actorUserId,
        dosenActorUserId: actorUserId,
        dosenNama: null,
        dosenJabatan: 'Dosen Pengampu',
        dosenNip: null,
        dosenSignedAt: now,
        dosenDocHash: docHash,
        kaprodiUserId: null,
        kaprodiActorUserId: null,
        kaprodiNama: null,
        kaprodiJabatan: null,
        kaprodiNip: null,
        kaprodiApprovedAt: null,
        signatureId: null,
        verifyUuid: null,
        revokedAt: null,
        revokedBy: null,
        revokeReason: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [bkdApprovals.dosenId, bkdApprovals.periodeId],
        set: {
          status: 'DITANDATANGANI',
          dosenUserId: actorUserId,
          dosenActorUserId: actorUserId,
          dosenJabatan: 'Dosen Pengampu',
          dosenSignedAt: now,
          dosenDocHash: docHash,
          kaprodiUserId: null,
          kaprodiActorUserId: null,
          kaprodiNama: null,
          kaprodiJabatan: null,
          kaprodiNip: null,
          kaprodiApprovedAt: null,
          signatureId: null,
          verifyUuid: null,
          revokedAt: null,
          revokedBy: null,
          revokeReason: null,
          updatedAt: now,
        },
      });

    // Isi identitas dosen dari profil (nama lengkap dengan gelar + NIP/NUPTK).
    const profil = await BkdSignatureService.resolveDosen(dosenId);
    const namaLengkap = formatDosenFullName(profil);
    const nip = profil.nip || profil.nuptk || null;
    await db
      .update(bkdApprovals)
      .set({ dosenNama: namaLengkap, dosenNip: nip, updatedAt: new Date() })
      .where(and(eq(bkdApprovals.dosenId, dosenId), eq(bkdApprovals.periodeId, periodeId)));

    // Best-effort notifikasi ke Kaprodi.
    try {
      const kaprodiIds = await NotificationService.resolveUserIdsByRoles(['kaprodi']);
      if (kaprodiIds.length > 0) {
        await NotificationService.notify(kaprodiIds, {
          title: 'BKD Menunggu Persetujuan Prodi',
          message: `BKD ${namaLengkap} periode ${periodeId} telah ditandatangani dosen dan menunggu persetujuan Kaprodi/Prodi.`,
          link: '/laporan/bkd',
        });
      }
    } catch {
      // Kegagalan notifikasi tidak menggagalkan penandatanganan.
    }

    return BkdSignatureService.toDetail(dosenId, periodeId);
  }

  /** Tahap 2 — Kaprodi/Prodi menyetujui dan menerbitkan TTE QR BKD. */
  static async approveKaprodi(opts: {
    dosenId: number;
    periodeId: string;
    actorUserId: number;
  }): Promise<BkdSignatureDetail> {
    const { dosenId, periodeId, actorUserId } = opts;
    const profil = await BkdSignatureService.resolveDosen(dosenId);
    const approval = await BkdSignatureService.getApproval(dosenId, periodeId);
    const refId = bkdRefId(dosenId, periodeId);
    const activeSig = await BkdSignatureService.getActiveSignatureByRef(refId);

    if (!approval || approval.status === 'BELUM_DITANDATANGANI') {
      throw new Error('BKD belum ditandatangani Dosen Pengampu. Minta dosen menandatangani terlebih dahulu.');
    }
    if (approval.status === 'DICABUT') {
      throw new Error('Persetujuan BKD telah dicabut. Dosen perlu menandatangani ulang.');
    }

    const { payload, docHash: unsignedHash } = await BkdSignatureService.buildPayload(dosenId, periodeId);

    if (approval.dosenDocHash && approval.dosenDocHash !== unsignedHash) {
      const now = new Date();
      const reason = 'Data BKD berubah setelah ditandatangani dosen. Perlu tanda tangan ulang.';
      await BkdSignatureService.revokeActiveSig(refId, actorUserId, reason);
      await db
        .update(bkdApprovals)
        .set({ status: 'DICABUT', revokedAt: now, revokedBy: actorUserId, revokeReason: reason, updatedAt: now })
        .where(and(eq(bkdApprovals.dosenId, dosenId), eq(bkdApprovals.periodeId, periodeId)));
      throw new Error('Data BKD berubah setelah ditandatangani dosen. Minta dosen menandatangani ulang.');
    }

    if (approval.status === 'DISETUJUI' && activeSig && approval.dosenDocHash === unsignedHash) {
      return BkdSignatureService.toDetail(dosenId, periodeId);
    }

    const kaprodiSigner = await DocumentSignatureService.resolveKaprodiSigner(profil.programStudiId ?? null);
    const now = new Date();
    const dosenSignedAt = approval.dosenSignedAt ?? now;

    const fullPayload: Record<string, unknown> = {
      ...payload,
      approvalChain: {
        dosen: {
          nama: approval.dosenNama,
          jabatan: approval.dosenJabatan,
          nip: approval.dosenNip,
          signedAt: dosenSignedAt.toISOString(),
        },
        kaprodi: {
          nama: kaprodiSigner.nama,
          jabatan: kaprodiSigner.jabatan,
          nip: kaprodiSigner.nip,
          approvedAt: now.toISOString(),
        },
      },
      signer: { nama: kaprodiSigner.nama, jabatan: kaprodiSigner.jabatan, nip: kaprodiSigner.nip },
      audit: { repository: TENANT_SIMAK },
    };
    const docHash = sha256Hex(canonicalJson(fullPayload));

    if (activeSig) {
      await db
        .update(documentSignatures)
        .set({ revokedAt: now, revokedBy: actorUserId, revokeReason: 'Digantikan oleh snapshot BKD terbaru.' })
        .where(eq(documentSignatures.id, activeSig.id));
    }

    const { activeKid, keys } = getSigningKeyConfig();
    const signature = hmacSign(activeKid, keys[activeKid], docHash);
    const [sigRow] = await db
      .insert(documentSignatures)
      .values({
        tenant: TENANT_SIMAK,
        docType: DOC_TYPE_BKD,
        refId,
        docHash,
        signature,
        kid: activeKid,
        signerUserId: kaprodiSigner.userId,
        signerNama: kaprodiSigner.nama,
        signerJabatan: kaprodiSigner.jabatan,
        payloadSnapshot: fullPayload,
      })
      .returning();

    await db
      .update(bkdApprovals)
      .set({
        status: 'DISETUJUI',
        kaprodiUserId: kaprodiSigner.userId,
        kaprodiActorUserId: actorUserId,
        kaprodiNama: kaprodiSigner.nama,
        kaprodiJabatan: kaprodiSigner.jabatan,
        kaprodiNip: kaprodiSigner.nip,
        kaprodiApprovedAt: now,
        signatureId: sigRow.id,
        verifyUuid: sigRow.verifyUuid,
        revokedAt: null,
        revokedBy: null,
        revokeReason: null,
        updatedAt: now,
      })
      .where(and(eq(bkdApprovals.dosenId, dosenId), eq(bkdApprovals.periodeId, periodeId)));

    return BkdSignatureService.toDetail(dosenId, periodeId);
  }

  /** Membatalkan tanda tangan/persetujuan TTE BKD dengan alasan eksplisit (tercatat di audit). */
  static async cancel(opts: {
    dosenId: number;
    periodeId: string;
    actorUserId: number;
    reason: string;
  }): Promise<BkdSignatureDetail> {
    const { dosenId, periodeId, actorUserId } = opts;
    const reason = opts.reason.trim();
    if (reason.length < 3) {
      throw new Error('Alasan pembatalan minimal 3 karakter.');
    }
    const approval = await BkdSignatureService.getApproval(dosenId, periodeId);
    if (!approval) {
      throw new Error('Belum ada tanda tangan digital BKD yang dapat dibatalkan.');
    }
    if (approval.status === 'DICABUT') {
      return BkdSignatureService.toDetail(dosenId, periodeId);
    }
    if (approval.status === 'BELUM_DITANDATANGANI') {
      throw new Error('Belum ada tanda tangan digital BKD yang dapat dibatalkan.');
    }

    const refId = bkdRefId(dosenId, periodeId);
    const now = new Date();
    // Pencabutan TTE & status approval harus atomik agar tidak ada state setengah jadi
    // (mis. tanda tangan tercabut tetapi approval masih DISETUJUI) bila salah satu update gagal.
    await db.transaction(async (tx) => {
      const [activeSig] = await tx
        .select()
        .from(documentSignatures)
        .where(
          and(
            eq(documentSignatures.tenant, TENANT_SIMAK),
            eq(documentSignatures.docType, DOC_TYPE_BKD),
            eq(documentSignatures.refId, refId),
            isNull(documentSignatures.revokedAt),
          ),
        )
        .orderBy(desc(documentSignatures.signedAt), desc(documentSignatures.id))
        .limit(1);
      if (activeSig) {
        await tx
          .update(documentSignatures)
          .set({ revokedAt: now, revokedBy: actorUserId, revokeReason: reason })
          .where(eq(documentSignatures.id, activeSig.id));
      }

      await tx
        .update(bkdApprovals)
        .set({
          status: 'DICABUT',
          revokedAt: now,
          revokedBy: actorUserId,
          revokeReason: reason,
          updatedAt: now,
        })
        .where(and(eq(bkdApprovals.dosenId, dosenId), eq(bkdApprovals.periodeId, periodeId)));
    });

    return BkdSignatureService.toDetail(dosenId, periodeId);
  }

  /** Invalidasi proaktif saat data BKD (mis. distribusi BAP) berubah. */
  static async invalidate(
    dosenId: number,
    periodeId: string,
    actorUserId: number | null,
    reason: string,
  ): Promise<void> {
    const refId = bkdRefId(dosenId, periodeId);
    await BkdSignatureService.revokeActiveSig(refId, actorUserId, reason);
    const approval = await BkdSignatureService.getApproval(dosenId, periodeId);
    if (!approval) return;
    if (approval.status === 'DITANDATANGANI' || approval.status === 'DISETUJUI') {
      const now = new Date();
      await db
        .update(bkdApprovals)
        .set({
          status: 'DICABUT',
          revokedAt: now,
          revokedBy: actorUserId,
          revokeReason: reason,
          updatedAt: now,
        })
        .where(and(eq(bkdApprovals.dosenId, dosenId), eq(bkdApprovals.periodeId, periodeId)));
    }
  }
}
