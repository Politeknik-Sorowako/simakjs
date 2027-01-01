import { useParams } from '@solidjs/router';
import QRCode from 'qrcode';
import { createEffect, createResource, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import KopSurat, { KOPI_FALLBACK } from '../components/cetak/KopSurat';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { useAuth } from '../contexts/AuthContext';
import {
  documentSignatureController,
  type KhsApprovalDetail,
  type KhsApprovalStage,
  type SignKhsResult,
} from '../controllers/documentSignatureController';
import { type KhsResponse, khsController } from '../controllers/khsController';
import { mahasiswaController } from '../controllers/mahasiswaController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { systemController } from '../controllers/systemController';
import { formatDateTimeWita } from '../utils/format';
import { generateSealedKhsPdf } from '../utils/khs-pdf';
import { kopLogoDataUrl, loadPrintKop } from '../utils/print-kop';

interface PrintData {
  nim: string;
  nama: string;
  prodi: string;
  programStudiId: number | null;
  jenjang: string | null;
  periodeId: string;
  khs: KhsResponse;
}

function isGenericOfficialName(name?: string | null): boolean {
  if (!name || !name.trim()) return true;
  const lower = name.trim().toLowerCase();
  return (
    lower === 'ketua program studi' ||
    lower === 'pimpinan politeknik sorowako' ||
    lower === 'wakil direktur i bidang akademik' ||
    lower === 'kaprodi'
  );
}

function cleanNuptk(val?: string | null): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed || /^istc[-_]/i.test(trimmed)) return null;
  return trimmed;
}

type ApprovalView = KhsApprovalDetail & { qrDataUrl?: string };

async function ensureQrDataUrl(sig: ApprovalView | SignKhsResult): Promise<ApprovalView | null> {
  const approval = 'approval' in sig && sig.approval ? sig.approval : (sig as KhsApprovalDetail);
  const qrExisting = 'qrDataUrl' in sig ? sig.qrDataUrl : undefined;
  const view: ApprovalView = { ...approval, qrDataUrl: qrExisting };
  if (view.status === 'DISAHKAN' && !view.qrDataUrl && view.verifyUrl) {
    try {
      view.qrDataUrl = await QRCode.toDataURL(view.verifyUrl, { margin: 1, width: 240 });
    } catch {
      // QR gagal dibuat — dokumen tetap dapat dicetak.
    }
  }
  return view;
}

function fmt2(val: unknown): string {
  if (val === null || val === undefined || val === '') return '-';
  const num = Number(val);
  return Number.isNaN(num) ? '-' : num.toFixed(2);
}

export default function KhsCetak() {
  const auth = useAuth();
  const params = useParams();
  const [hasPrinted, setHasPrinted] = createSignal(false);
  const [printedAt, setPrintedAt] = createSignal(formatDateTimeWita());
  const refreshPrintedAt = () => setPrintedAt(formatDateTimeWita());
  onMount(() => {
    window.addEventListener('beforeprint', refreshPrintedAt);
    onCleanup(() => window.removeEventListener('beforeprint', refreshPrintedAt));
  });
  const [kop] = createResource(() => systemController.getKop().catch(() => null));
  const [pejabatGlobal] = createResource(() => systemController.getPejabatAkademik().catch(() => null));
  const [downloadingPdf, setDownloadingPdf] = createSignal(false);

  const [printData] = createResource(
    () => {
      const mhsId = Number(params.mhsId);
      if (!mhsId) return null;
      return { mhsId, periodeId: params.periodeId || '' };
    },
    async (target): Promise<PrintData | null> => {
      if (!target) return null;
      try {
        const khs = await khsController.getByMhsIdAndPeriode(target.mhsId, target.periodeId);
        const profile = await mahasiswaController.getById(target.mhsId).catch(() => null);
        return {
          nim: profile?.nim || '',
          nama: profile?.nama || '',
          prodi: profile?.programStudi?.nama || '',
          programStudiId: profile?.programStudiId ?? null,
          jenjang: profile?.programStudi?.jenjang || null,
          periodeId: target.periodeId,
          khs,
        };
      } catch {
        return null;
      }
    },
  );

  const isAdmin = () => auth.hasRole(['admin', 'super_admin']);
  const isWadir1 = () => auth.hasRole(['wadir1']);
  const isKaprodi = () => auth.hasRole(['kaprodi']);

  const [signature, { mutate: mutateSignature }] = createResource(
    () => {
      const mhsId = Number(params.mhsId);
      const periodeId = params.periodeId || '';
      if (!mhsId || !periodeId) return null;
      return { mhsId, periodeId };
    },
    async (target): Promise<ApprovalView | null> => {
      if (!target) return null;
      const existing = await documentSignatureController.getByRef(target.mhsId, target.periodeId);
      return existing ? ensureQrDataUrl(existing) : null;
    },
  );

  const sigData = () => (signature.error ? null : signature());
  const isOfficialApproved = () => sigData()?.status === 'DISAHKAN' && Boolean(sigData()?.verifyUuid);

  const globalKaprodi = () => {
    const pid = printData()?.programStudiId;
    if (!pid) return null;
    return pejabatGlobal()?.kaprodiByProdi?.[String(pid)] ?? null;
  };

  const resolvedWadir1 = () => {
    const sig = sigData();
    const g = pejabatGlobal()?.wadir1;
    const approved = isOfficialApproved();
    const rawNama = sig?.wadir1Nama;
    const hasSpecificSigNama = !isGenericOfficialName(rawNama) && Boolean(rawNama);
    const nama =
      hasSpecificSigNama && rawNama
        ? rawNama
        : approved && g?.nama?.trim()
          ? g.nama.trim()
          : approved
            ? rawNama || ''
            : '';
    const jabatan = sig?.wadir1Jabatan || g?.jabatan || 'Wakil Direktur I Bidang Akademik';
    const allowGlobalNuptk = approved && (!hasSpecificSigNama || nama.trim() === g?.nama?.trim());
    const nuptk =
      cleanNuptk(sig?.wadir1Nuptk ?? sig?.wadir1Nip) || (allowGlobalNuptk ? cleanNuptk(g?.nuptk ?? g?.nip) : null);
    return { nama, jabatan, nuptk };
  };

  const resolvedKaprodi = () => {
    const sig = sigData();
    const g = globalKaprodi();
    const prodiNama = printData()?.prodi || '';
    const stage1Done = Boolean(sig?.kaprodiApprovedAt || isOfficialApproved());
    const rawNama = sig?.kaprodiNama;
    const hasSpecificSigNama = !isGenericOfficialName(rawNama) && Boolean(rawNama);
    const nama =
      hasSpecificSigNama && rawNama
        ? rawNama
        : stage1Done && g?.nama?.trim()
          ? g.nama.trim()
          : stage1Done
            ? rawNama || ''
            : '';
    const jabatan = sig?.kaprodiJabatan || g?.jabatan || `Ketua Program Studi ${prodiNama}`;
    const allowGlobalNuptk = stage1Done && (!hasSpecificSigNama || nama.trim() === g?.nama?.trim());
    const nuptk =
      cleanNuptk(sig?.kaprodiNuptk ?? sig?.kaprodiNip) || (allowGlobalNuptk ? cleanNuptk(g?.nuptk ?? g?.nip) : null);
    return { nama, jabatan, nuptk };
  };

  const [pendingStage, setPendingStage] = createSignal<KhsApprovalStage | null>(null);
  const [signBusy, setSignBusy] = createSignal(false);
  const [signActionError, setSignActionError] = createSignal<string | null>(null);

  const handleApproveStage = async () => {
    const stage = pendingStage();
    const mhsId = Number(params.mhsId);
    const periodeId = params.periodeId || '';
    if (!stage || !mhsId || !periodeId) return;
    setSignActionError(null);
    setSignBusy(true);
    try {
      const res = await documentSignatureController.approveKhs(mhsId, periodeId, stage);
      mutateSignature(await ensureQrDataUrl(res));
    } catch (e: unknown) {
      setSignActionError(e instanceof Error ? e.message : 'Gagal memproses persetujuan KHS.');
    } finally {
      setPendingStage(null);
      setSignBusy(false);
    }
  };

  const handleDownloadOfficialPdf = async () => {
    const data = printData();
    const sig = sigData();
    if (!data || !sig || sig.status !== 'DISAHKAN' || !sig.verifyUuid || !sig.verifyUrl) return;
    setDownloadingPdf(true);
    refreshPrintedAt();
    try {
      const { kop: loadedKop } = await loadPrintKop();
      const logo = await kopLogoDataUrl(loadedKop);
      const mataKuliah = [...(data.khs.krsList ?? [])]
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

      await generateSealedKhsPdf({
        verifyUuid: sig.verifyUuid,
        verifyUrl: sig.verifyUrl,
        docHash: sig.docHash ?? '',
        signedAtWITA: sig.wadir1ApprovedAtWITA ?? sig.kaprodiApprovedAtWITA ?? '-',
        printedAtWITA: printedAt(),
        signerNama: sig.signerNama,
        signerJabatan: sig.signerJabatan,
        kop: loadedKop,
        kopLogoDataUrl: logo,
        pejabatFallback: {
          kaprodi: resolvedKaprodi().nama
            ? {
                nama: resolvedKaprodi().nama,
                jabatan: resolvedKaprodi().jabatan,
                nuptk: resolvedKaprodi().nuptk,
                nip: resolvedKaprodi().nuptk,
              }
            : undefined,
          wadir1: resolvedWadir1().nama
            ? {
                nama: resolvedWadir1().nama,
                jabatan: resolvedWadir1().jabatan,
                nuptk: resolvedWadir1().nuptk,
                nip: resolvedWadir1().nuptk,
              }
            : undefined,
        },
        payloadSnapshot: {
          nama: data.nama,
          nim: data.nim,
          prodi: data.prodi,
          jenjang: data.jenjang,
          periodeId: data.periodeId,
          periodeNama: periodeName(),
          semester: data.khs.semester ?? '-',
          ipSemester: data.khs.summary?.ipSemester ?? null,
          ipk: data.khs.summary?.ipk ?? null,
          totalSks: data.khs.summary?.totalSks ?? null,
          totalSksKumulatif: data.khs.summary?.totalSksKumulatif ?? null,
          nilaiSikap: data.khs.nilaiSikap?.narasi ?? null,
          mataKuliah,
          approvalChain: {
            kaprodi: {
              nama: resolvedKaprodi().nama || sig.kaprodiNama,
              jabatan: resolvedKaprodi().jabatan || sig.kaprodiJabatan,
              nuptk: resolvedKaprodi().nuptk,
              nip: resolvedKaprodi().nuptk,
              approvedAt: sig.kaprodiApprovedAt,
            },
            wadir1: {
              nama: resolvedWadir1().nama || sig.wadir1Nama,
              jabatan: resolvedWadir1().jabatan || sig.wadir1Jabatan,
              nuptk: resolvedWadir1().nuptk,
              nip: resolvedWadir1().nuptk,
              approvedAt: sig.wadir1ApprovedAt,
            },
          },
        },
      });
    } catch (e: unknown) {
      setSignActionError(e instanceof Error ? e.message : 'Gagal membuat PDF resmi.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  createEffect(() => {
    if (printData() && !signature.loading && !kop.loading && !pejabatGlobal.loading && !hasPrinted()) {
      setHasPrinted(true);
      setTimeout(() => window.print(), 300);
    }
  });

  const showTunggakanWatermark = () =>
    printData()?.khs.warningTunggakan || (printData()?.khs.blocked && !auth.hasRole(['mahasiswa']));

  const showPreviewWatermark = () =>
    Boolean(printData() && !signature.loading && !isOfficialApproved() && !showTunggakanWatermark());

  const [periodes] = createResource(() => periodeAkademikController.getAll('', 1, 100));
  const periodeName = () => {
    const pid = printData()?.periodeId;
    if (!pid) return '-';
    return periodes()?.data?.find((p) => p.id === pid)?.nama || pid;
  };

  const canDoStage1 = () =>
    (isKaprodi() || isAdmin()) &&
    (!sigData() || sigData()?.status === 'BELUM_DISETUJUI' || sigData()?.status === 'DICABUT');
  const canDoStage2 = () => (isWadir1() || isAdmin()) && sigData()?.status === 'MENUNGGU_WADIR1';

  const stageModalLabel = () => {
    const s = pendingStage();
    if (s === 'kaprodi') return 'Setujui Tahap 1 — Ketua Program Studi';
    if (s === 'wadir1') return 'Sahkan Tahap 2 — Wakil Direktur I Bidang Akademik';
    return 'Sahkan Langsung (Override Darurat Admin)';
  };

  return (
    <div class="min-h-screen bg-white p-8 text-secondary-800">
      <Show when={signActionError()}>
        <div
          role="alert"
          class="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 print:hidden"
        >
          <p class="font-semibold">Aksi gagal</p>
          <p class="mt-1 text-red-600">{signActionError()}</p>
        </div>
      </Show>
      <Show when={signature.error}>
        <div
          role="alert"
          class="mb-4 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 print:hidden"
        >
          <p class="font-semibold">Status pengesahan digital gagal dimuat</p>
          <p class="mt-1 text-red-600">Dokumen cetak sementara berstatus pratinjau TANPA QR verifikasi.</p>
        </div>
      </Show>

      <Show when={printData() && !signature.loading && !signature.error && !isOfficialApproved()}>
        <div
          role="status"
          class="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 print:hidden"
        >
          <p class="font-semibold">
            <Show
              when={sigData()?.status === 'MENUNGGU_WADIR1'}
              fallback={
                <Show when={sigData()?.status === 'DICABUT'} fallback="PRATINJAU — KHS Belum Disahkan">
                  Tanda Tangan Digital Dicabut (REVOKED)
                </Show>
              }
            >
              Tahap 1 Disetujui Kaprodi — Menunggu Pengesahan Wakil Direktur I Bidang Akademik
            </Show>
          </p>
          <p class="mt-1 text-amber-700">
            <Show
              when={sigData()?.status === 'MENUNGGU_WADIR1'}
              fallback="QR Digital Sign hanya terbit setelah persetujuan berjenjang Ketua Program Studi dan Wakil Direktur I Bidang Akademik selesai."
            >
              Disetujui oleh {sigData()?.kaprodiNama || 'Kaprodi'}
              {sigData()?.kaprodiApprovedAtWITA ? ` pada ${sigData()?.kaprodiApprovedAtWITA} WITA` : ''}.
            </Show>
          </p>
          <div class="mt-3 flex flex-wrap justify-end gap-2">
            <Show when={canDoStage1()}>
              <button
                type="button"
                onClick={() => {
                  setSignActionError(null);
                  setPendingStage('kaprodi');
                }}
                disabled={signBusy()}
                class="rounded-full bg-action px-5 py-2 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95 disabled:opacity-50"
              >
                Setujui Tahap 1 (Kaprodi)
              </button>
            </Show>
            <Show when={canDoStage2()}>
              <button
                type="button"
                onClick={() => {
                  setSignActionError(null);
                  setPendingStage('wadir1');
                }}
                disabled={signBusy()}
                class="rounded-full bg-emerald-600 px-5 py-2 text-sm font-bold text-white transition-all hover:bg-emerald-700 active:scale-95 disabled:opacity-50"
              >
                Sahkan &amp; Terbitkan TTE (Wadir I)
              </button>
            </Show>
            <Show when={isAdmin()}>
              <button
                type="button"
                onClick={() => {
                  setSignActionError(null);
                  setPendingStage('override_full');
                }}
                disabled={signBusy()}
                class="rounded-full border border-amber-600 px-5 py-2 text-sm font-bold text-amber-800 transition-all hover:bg-amber-100 active:scale-95 disabled:opacity-50"
              >
                Override Darurat Admin
              </button>
            </Show>
          </div>
        </div>
      </Show>

      <div class="mb-4 flex flex-wrap justify-end gap-2 print:hidden">
        <Show when={isOfficialApproved()}>
          <button
            type="button"
            onClick={() => void handleDownloadOfficialPdf()}
            disabled={downloadingPdf()}
            class="rounded-full bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition-all hover:bg-emerald-700 active:scale-95 disabled:opacity-50"
          >
            {downloadingPdf() ? 'Menyiapkan PDF...' : '📥 Unduh PDF KHS Resmi (TTE)'}
          </button>
        </Show>
        <button
          type="button"
          onClick={() => window.print()}
          class="rounded-full bg-action px-5 py-2.5 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95"
        >
          🖨️ Cetak Sekarang
        </button>
      </div>

      <Show
        when={!printData.loading}
        fallback={
          <div class="flex items-center justify-center py-24 text-secondary-400">
            <div class="mr-2 h-5 w-5 animate-spin rounded-full border-2 border-action border-t-transparent" />
            <span class="text-sm">Menyiapkan data cetak...</span>
          </div>
        }
      >
        <Show
          when={printData()}
          fallback={
            <div class="rounded-2xl border border-secondary-100 p-10 text-center text-secondary-500">
              Data KHS tidak dapat dimuat. Pastikan Anda memiliki akses ke data mahasiswa ini.
            </div>
          }
        >
          {(data) => (
            <div id="print-area-khs" class="relative text-secondary-800">
              <Show when={showTunggakanWatermark()}>
                <div class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center print:fixed">
                  <span class="rotate-[-30deg] border-4 border-red-500/40 px-10 py-2 text-3xl font-black uppercase tracking-widest text-red-500/40">
                    TUNGGAKAN — CETAK ADMIN
                  </span>
                </div>
              </Show>
              <Show when={showPreviewWatermark()}>
                <div class="pointer-events-none absolute inset-0 z-10 flex items-center justify-center print:fixed">
                  <span class="rotate-[-28deg] border-4 border-secondary-400/35 px-10 py-2 text-3xl font-black uppercase tracking-widest text-secondary-500/30">
                    PRATINJAU — BELUM DISAHKAN
                  </span>
                </div>
              </Show>

              <KopSurat kop={kop() ?? KOPI_FALLBACK} />
              <div class="mt-3 text-center">
                <h3 class="text-base font-bold uppercase tracking-widest text-secondary-700">
                  Kartu Hasil Studi (KHS) — Semester
                </h3>
                <p class="text-xs text-secondary-500">Periode Akademik: {periodeName()}</p>
                <p class="text-[11px] text-secondary-500">Tanggal Cetak: {printedAt()}</p>
              </div>

              <div class="mt-4 grid grid-cols-2 gap-4 text-xs text-secondary-700">
                <div>
                  <p>
                    NIM: <span class="font-bold">{data().nim || '-'}</span>
                  </p>
                  <p>
                    Nama: <span class="font-bold text-secondary-900">{data().nama || '-'}</span>
                  </p>
                  <p>
                    Program Studi: <span class="font-bold">{data().prodi || '-'}</span>
                  </p>
                </div>
                <div class="text-right">
                  <p>
                    Semester: <span class="font-bold">{data().khs.semester ?? '-'}</span>
                  </p>
                  <p>
                    IP Semester: <span class="font-bold">{fmt2(data().khs.summary?.ipSemester)}</span>
                  </p>
                  <p>
                    IPK: <span class="font-bold">{fmt2(data().khs.summary?.ipk)}</span>
                  </p>
                  <p>
                    Nilai Sikap: <span class="font-bold">{data().khs.nilaiSikap?.narasi || '-'}</span>
                  </p>
                </div>
              </div>

              <Show when={data().khs.warningTunggakan}>
                {(wt) => (
                  <div class="mt-3 border border-red-300 bg-red-50 p-3 text-xs text-red-700">
                    <p class="font-bold">Peringatan: {wt().reason}</p>
                    <p>{wt().detail}</p>
                  </div>
                )}
              </Show>

              <table class="mt-4 w-full border-collapse text-left text-xs">
                <thead>
                  <tr class="border-b border-secondary-200 bg-secondary-50 font-bold uppercase text-secondary-500">
                    <th class="border-r border-secondary-200 p-2">Kode MK</th>
                    <th class="border-r border-secondary-200 p-2">Mata Kuliah</th>
                    <th class="border-r border-secondary-200 p-2 text-center">SKS</th>
                    <th class="border-r border-secondary-200 p-2 text-center">Nilai Huruf</th>
                    <th class="p-2 text-center">Indeks</th>
                  </tr>
                </thead>
                <tbody>
                  <For each={data().khs.krsList || []}>
                    {(r) => (
                      <tr class="border-b border-secondary-200">
                        <td class="border-r border-secondary-200 p-2">{r.mataKuliah.kode}</td>
                        <td class="border-r border-secondary-200 p-2 font-bold text-secondary-800">
                          {r.mataKuliah.nama}
                        </td>
                        <td class="border-r border-secondary-200 p-2 text-center">{r.mataKuliah.sksTotal}</td>
                        <td class="border-r border-secondary-200 p-2 text-center font-bold">{r.nilaiHuruf ?? '-'}</td>
                        <td class="p-2 text-center">{fmt2(r.nilaiIndeks)}</td>
                      </tr>
                    )}
                  </For>
                  <Show when={!data().khs.krsList?.length}>
                    <tr>
                      <td colspan="5" class="p-6 text-center text-secondary-400">
                        Tidak ada mata kuliah pada periode ini.
                      </td>
                    </tr>
                  </Show>
                </tbody>
                <tfoot>
                  <tr class="font-bold text-secondary-800">
                    <td colspan="2" class="border-r border-secondary-200 p-2 text-right">
                      Total SKS
                    </td>
                    <td class="border-r border-secondary-200 p-2 text-center">{data().khs.summary?.totalSks ?? 0}</td>
                    <td colspan="2" class="p-2 text-center">
                      IP Semester: {fmt2(data().khs.summary?.ipSemester)}
                    </td>
                  </tr>
                </tfoot>
              </table>

              {/* Blok Tanda Tangan Berjenjang 2 Pejabat + QR Tengah */}
              <div class="mt-10 grid grid-cols-3 items-start gap-4 text-xs text-secondary-700">
                <div class="text-center">
                  <p>Mengetahui,</p>
                  <p class="font-semibold">{resolvedWadir1().jabatan}</p>
                  <div class="my-2 flex h-20 items-center justify-center">
                    <Show when={isOfficialApproved()}>
                      <span class="rounded-lg border border-action/30 bg-action-50 px-2.5 py-1 text-[10px] font-semibold text-action">
                        Disahkan Digital
                        <Show when={sigData()?.wadir1ApprovedAtWITA}>
                          <br />
                          {sigData()?.wadir1ApprovedAtWITA}
                        </Show>
                      </span>
                    </Show>
                  </div>
                  <p class="font-bold underline">
                    {resolvedWadir1().nama || '...............................................'}
                  </p>
                  <Show when={resolvedWadir1().nuptk}>
                    <p class="mt-0.5 text-[11px] text-secondary-500">NUPTK. {resolvedWadir1().nuptk}</p>
                  </Show>
                </div>

                <div class="flex flex-col items-center justify-center text-center">
                  <Show when={isOfficialApproved() && sigData()?.qrDataUrl} fallback={<div class="h-24" />}>
                    <img
                      src={sigData()?.qrDataUrl}
                      width="108"
                      height="108"
                      alt="QR verifikasi dokumen KHS"
                      class="mx-auto mb-1"
                    />
                    <span class="text-[10px] text-secondary-500">Pindai QR untuk verifikasi keaslian</span>
                  </Show>
                </div>

                <div class="text-center">
                  <p>Menyetujui,</p>
                  <p class="font-semibold">{resolvedKaprodi().jabatan}</p>
                  <div class="my-2 flex h-20 items-center justify-center">
                    <Show when={sigData()?.kaprodiApprovedAtWITA}>
                      <span class="rounded-lg border border-action/30 bg-action-50 px-2.5 py-1 text-[10px] font-semibold text-action">
                        Disetujui Digital
                        <br />
                        {sigData()?.kaprodiApprovedAtWITA}
                      </span>
                    </Show>
                  </div>
                  <p class="font-bold underline">
                    {resolvedKaprodi().nama || '...............................................'}
                  </p>
                  <Show when={resolvedKaprodi().nuptk}>
                    <p class="mt-0.5 text-[11px] text-secondary-500">NUPTK. {resolvedKaprodi().nuptk}</p>
                  </Show>
                </div>
              </div>

              <Show when={isOfficialApproved() ? sigData() : null}>
                {(sig) => (
                  <div class="mt-6 flex flex-col items-center border-t border-secondary-200 pt-4 text-center text-xs text-secondary-500">
                    <p class="font-semibold text-secondary-700">
                      Dokumen ditandatangani digital (QR Signed-Hash) — Valid, Unik &amp; Identik
                    </p>
                    <p>Verifikasi: {sig().verifyUrl}</p>
                    <p class="font-mono text-[11px] break-all">Fingerprint (SHA-256): {sig().docHash}</p>
                  </div>
                )}
              </Show>
            </div>
          )}
        </Show>
      </Show>

      <Modal
        isOpen={pendingStage() !== null}
        onClose={() => setPendingStage(null)}
        title="Konfirmasi Pengesahan KHS"
        maxWidth="md"
      >
        <div class="flex flex-col gap-4">
          <p class="text-base text-secondary-600 dark:text-secondary-300">
            Akan menjalankan <b>{stageModalLabel()}</b> untuk KHS <b>{printData()?.nama || '-'}</b>
            {printData()?.nim ? ` (NIM ${printData()?.nim})` : ''} pada periode <b>{periodeName()}</b>.
          </p>
          <div class="bg-amber-50 border border-amber-200 p-4 rounded-2xl text-caption text-amber-800 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300">
            ⚠{' '}
            <Show
              when={pendingStage() === 'kaprodi'}
              fallback="Pengesahan menerbitkan QR Digital Sign (TTE) resmi dan mengunci snapshot nilai KHS."
            >
              Persetujuan Tahap 1 mengunci hash nilai sementara dan meneruskan KHS ke Wakil Direktur I Bidang Akademik.
            </Show>
          </div>
          <div class="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setPendingStage(null)}>
              Batal
            </Button>
            <Button variant="primary" onClick={handleApproveStage} disabled={signBusy()}>
              {signBusy() ? 'Memproses...' : 'Konfirmasi'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
