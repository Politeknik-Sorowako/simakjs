import { useParams } from '@solidjs/router';
import QRCode from 'qrcode';
import { createEffect, createResource, createSignal, For, Show } from 'solid-js';
import KopSurat, { KOPI_FALLBACK } from '../components/cetak/KopSurat';
import { MarkdownViewer } from '../components/ui/MarkdownViewer';
import {
  type KasusTindakLanjut,
  pelanggaranTindakLanjutController,
} from '../controllers/pelanggaranTindakLanjutController';
import { systemController } from '../controllers/systemController';
import { formatRoleTitle } from '../utils/roleTitle';

const judulDokumen = (k: KasusTindakLanjut): string => {
  switch (k.tingkat) {
    case 'LEVEL_1':
      return 'FORMULIR COACHING & PEMBINAAN MAHASISWA';
    case 'LEVEL_2':
      return 'BERITA ACARA PEMBINAAN & PEMANGGILAN ORANG TUA';
    case 'LEVEL_3':
      return 'LEMBAR PEMBINAAN TINGKAT PIMPINAN DIREKTUR';
    default:
      return 'BERITA ACARA SIDANG KOMISI DISIPLIN';
  }
};

/**
 * Halaman cetak mandiri dokumen tindak lanjut kedisiplinan (SP) — A4.
 * Dipisahkan dari modal agar konten multi-halaman tidak terpotong saat
 * dicetak, dan kop surat (termasuk logo) selalu termuat sebelum dialog print
 * dipicu. Pola mengikuti halaman cetak resmi lain (KHS, SKPI, TA).
 */
export default function PelanggaranTindakLanjutCetak() {
  const params = useParams<{ id: string }>();
  const [hasPrinted, setHasPrinted] = createSignal(false);

  const [kop] = createResource(() => systemController.getKop().catch(() => KOPI_FALLBACK));

  const [kasus] = createResource(
    () => Number(params.id),
    async (id): Promise<KasusTindakLanjut | null> => {
      if (!id || Number.isNaN(id)) return null;
      return pelanggaranTindakLanjutController.getById(id);
    },
  );

  // Pastikan logo kop (bila kustom) terunduh sebelum dialog cetak dibuka.
  const [logoReady] = createResource(kop, async (k) => {
    try {
      await systemController.kopLogoObjectUrl(k);
    } catch {
      // logo gagal dimuat → tetap lanjut cetak dengan logo bawaan/teks saja
    }
    return true;
  });

  // Cache data URL QR TTE yang diregenerasi di klien dari signatureUuid.
  const [qrMap, setQrMap] = createSignal<Record<string, string>>({});
  const [qrReady, setQrReady] = createSignal(false);

  createEffect(async () => {
    const k = kasus();
    if (!k || qrReady()) return;
    const list = k.persetujuanList || [];
    const origin = window.location.origin;
    const updates: Record<string, string> = {};
    for (const p of list) {
      if (p.signatureUuid) {
        try {
          updates[p.signatureUuid] = await QRCode.toDataURL(`${origin}/v/${p.signatureUuid}`, {
            margin: 1,
            width: 240,
          });
        } catch (e: unknown) {
          console.error('Gagal generate QR TTE:', e);
        }
      }
    }
    setQrMap(updates);
    setQrReady(true);
  });

  // Cetak hanya setelah data kasus, kop, logo, dan QR siap.
  createEffect(() => {
    if (kasus() && logoReady() && qrReady() && !hasPrinted()) {
      setHasPrinted(true);
      setTimeout(() => window.print(), 350);
    }
  });

  const handleClose = () => {
    if (window.opener) {
      window.close();
    } else {
      window.history.back();
    }
  };

  return (
    <div class="min-h-screen bg-secondary-100/60 p-4 sm:p-6 print:p-0 print:bg-white text-secondary-900 font-sans">
      <style>{`
        @page {
          size: A4 portrait;
          margin: 16mm 14mm;
        }
        @media print {
          body {
            background-color: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .sp-sign-card, .sp-block {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      {/* Action Bar (hanya tampil di layar) */}
      <div class="max-w-[210mm] mx-auto mb-4 flex flex-wrap items-center justify-between gap-3 bg-white p-3.5 rounded-xl border border-secondary-200 shadow-sm print:hidden">
        <div class="flex items-center gap-2">
          <button
            type="button"
            onClick={handleClose}
            class="px-3 py-1.5 text-xs font-semibold rounded-lg border border-secondary-300 hover:bg-secondary-50 text-secondary-700 transition-all active:scale-95"
          >
            ← Kembali
          </button>
          <span class="text-xs font-bold text-secondary-800">Cetak Dokumen Tindak Lanjut (SP) — A4</span>
        </div>
        <div class="flex items-center gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            class="px-4 py-1.5 text-xs font-semibold rounded-lg bg-action hover:bg-action-dark text-white shadow-sm transition-all active:scale-95 flex items-center gap-1.5"
          >
            🖨️ Cetak Dokumen (Ctrl+P)
          </button>
          <button
            type="button"
            onClick={handleClose}
            class="px-3 py-1.5 text-xs font-semibold rounded-lg bg-secondary-100 hover:bg-secondary-200 text-secondary-700 transition-all active:scale-95"
          >
            Tutup
          </button>
        </div>
      </div>

      {/* Loading / Error */}
      <Show when={kasus.loading}>
        <div class="max-w-[210mm] mx-auto p-12 bg-white rounded-xl border border-secondary-200 text-center print:hidden">
          <div class="w-8 h-8 border-3 border-action border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p class="text-xs font-medium text-secondary-600">Menyiapkan lembar dokumen...</p>
        </div>
      </Show>

      <Show when={kasus.error}>
        <div class="max-w-[210mm] mx-auto p-8 bg-rose-50 border border-rose-200 rounded-xl text-center text-rose-700 print:hidden">
          <p class="text-sm font-bold mb-1">Gagal memuat dokumen</p>
          <p class="text-xs text-rose-600">
            {kasus.error instanceof Error ? kasus.error.message : 'Terjadi kendala jaringan'}
          </p>
        </div>
      </Show>

      <Show when={!kasus.loading && !kasus.error && !kasus()}>
        <div class="max-w-[210mm] mx-auto p-8 bg-amber-50 border border-amber-200 rounded-xl text-center text-amber-700 print:hidden">
          <p class="text-sm font-bold mb-1">Data kasus tidak ditemukan</p>
          <p class="text-xs text-amber-600">
            Kasus tindak lanjut dengan ID tersebut tidak tersedia atau telah dihapus.
          </p>
        </div>
      </Show>

      {/* KERTAS A4 */}
      <Show when={kasus()}>
        {(k) => (
          <div class="max-w-[210mm] mx-auto bg-white p-8 sm:p-12 print:p-0 shadow-md print:shadow-none print:max-w-none rounded-none text-ink text-[12px] leading-relaxed border border-secondary-200 print:border-none space-y-6">
            {/* Kop Surat */}
            <KopSurat kop={kop() ?? KOPI_FALLBACK} />

            {/* Judul Dokumen */}
            <div class="text-center space-y-1">
              <h1 class="text-base sm:text-lg font-bold uppercase tracking-wider underline underline-offset-4">
                {judulDokumen(k())}
              </h1>
              <p class="text-xs font-mono">
                Nomor Referensi Kasus: BPA/TL/{k().periodeId}/{k().id.toString().padStart(4, '0')}
              </p>
            </div>

            {/* Biodata Mahasiswa */}
            <div class="text-xs space-y-1 border border-secondary-300 p-3 rounded sp-block">
              <div class="grid grid-cols-3 gap-1">
                <span class="font-semibold">Nama Mahasiswa</span>
                <span class="col-span-2">: {k().namaMahasiswa}</span>
              </div>
              <div class="grid grid-cols-3 gap-1">
                <span class="font-semibold">NIM</span>
                <span class="col-span-2">: {k().nim}</span>
              </div>
              <div class="grid grid-cols-3 gap-1">
                <span class="font-semibold">Program Studi</span>
                <span class="col-span-2">: {k().prodiNama || '-'}</span>
              </div>
              <div class="grid grid-cols-3 gap-1">
                <span class="font-semibold">Ambang Pelanggaran</span>
                <span class="col-span-2">
                  : Peringatan Tertulis (T) {k().pemicuTNilai} ({k().pemicuTipe})
                </span>
              </div>
            </div>

            {/* Rincian */}
            <div class="text-xs space-y-3">
              <div class="sp-block">
                <h5 class="font-bold uppercase tracking-wide text-secondary-800">
                  I. Ringkasan Pelanggaran & Pembahasan
                </h5>
                <div class="mt-1 p-3 border border-secondary-200 rounded-lg min-h-[50px] bg-secondary-50/30">
                  <MarkdownViewer
                    content={String(k().formData?.ringkasanMasalah || '— Belum diisi —')}
                    class="text-xs print:text-[11px] leading-relaxed prose-sm"
                  />
                </div>
              </div>

              <div class="sp-block">
                <h5 class="font-bold uppercase tracking-wide text-secondary-800">
                  II. Hasil Coaching & Komitmen Pembinaan
                </h5>
                <div class="mt-1 p-3 border border-secondary-200 rounded-lg min-h-[50px] bg-secondary-50/30">
                  <MarkdownViewer
                    content={String(k().formData?.hasilCoaching || '— Belum diisi —')}
                    class="text-xs print:text-[11px] leading-relaxed prose-sm"
                  />
                </div>
              </div>

              <Show when={k().tingkat === 'LEVEL_2' && k().formData?.catatanOrtu}>
                <div class="sp-block">
                  <h5 class="font-bold uppercase tracking-wide text-secondary-800">
                    III. Catatan Pemanggilan Orang Tua / Wali
                  </h5>
                  <div class="mt-1 p-3 border border-secondary-200 rounded-lg min-h-[40px] bg-secondary-50/30">
                    <MarkdownViewer
                      content={String(k().formData?.catatanOrtu || '—')}
                      class="text-xs print:text-[11px] leading-relaxed prose-sm"
                    />
                  </div>
                </div>
              </Show>

              <Show when={k().tingkat === 'LEVEL_4' && k().formData?.rekomendasiKomdis}>
                <div class="sp-block">
                  <h5 class="font-bold uppercase tracking-wide text-secondary-800">
                    III. Rekomendasi Sidang Komisi Disiplin
                  </h5>
                  <div class="mt-1 p-3 border border-secondary-200 rounded-lg min-h-[40px] bg-secondary-50/30">
                    <MarkdownViewer
                      content={String(k().formData?.rekomendasiKomdis || '—')}
                      class="text-xs print:text-[11px] leading-relaxed prose-sm"
                    />
                  </div>
                </div>
              </Show>
            </div>

            {/* Slot Tanda Tangan & QR TTE */}
            <div class="pt-6 border-t border-secondary-300">
              <h5 class="text-xs font-bold uppercase tracking-wide text-center mb-4">
                LEMBAR PENGESAHAN & PERSETUJUAN BERJENJANG
              </h5>
              <div class="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center text-xs">
                <For each={k().persetujuanList || []}>
                  {(p) => (
                    <div class="sp-sign-card flex flex-col items-center justify-between border border-secondary-300 p-3 rounded-lg min-h-[190px] bg-white">
                      <span class="font-bold uppercase text-[11px] tracking-wide text-secondary-800">
                        {formatRoleTitle(p.roleTarget || p.approverRole)}
                      </span>
                      <div class="my-2 flex flex-col items-center justify-center">
                        <Show
                          when={(p.status === 'DISETUJUI_TTE' || p.status === 'DISETUJUI') && p.signatureUuid}
                          fallback={
                            <Show
                              when={p.status === 'DISETUJUI_MANUAL'}
                              fallback={
                                <div class="h-20 flex items-center justify-center">
                                  <span class="text-fine text-secondary-400 italic">(Menunggu Persetujuan)</span>
                                </div>
                              }
                            >
                              <div class="h-20 flex flex-col items-center justify-center">
                                <span class="text-fine text-success-700 font-semibold border-b border-secondary-900 pb-0.5">
                                  (Disetujui Manual)
                                </span>
                              </div>
                            </Show>
                          }
                        >
                          <Show
                            when={qrMap()[p.signatureUuid!]}
                            fallback={
                              <div class="w-20 h-20 flex items-center justify-center bg-secondary-50 rounded">
                                <span class="text-[9px] text-secondary-400">QR Code...</span>
                              </div>
                            }
                          >
                            <img
                              src={qrMap()[p.signatureUuid!]}
                              width="88"
                              height="88"
                              alt="QR Verifikasi TTE"
                              class="mx-auto"
                            />
                          </Show>
                          <span class="text-[9px] font-semibold text-action mt-1">✓ TTE Terverifikasi</span>
                        </Show>
                      </div>
                      <div class="text-center w-full pt-1 border-t border-secondary-300">
                        <p class="font-bold text-[11px] underline truncate">
                          {p.namaPenandatangan || p.approverNama || '( .......................... )'}
                        </p>
                        <p class="text-[10px] text-secondary-600 truncate">
                          {p.jabatanPenandatangan || formatRoleTitle(p.roleTarget || p.approverRole)}
                        </p>
                      </div>
                    </div>
                  )}
                </For>
              </div>

              <div class="mt-4 pt-3 border-t border-secondary-200 text-center text-[10px] text-secondary-500 space-y-0.5">
                <p class="font-semibold text-secondary-700">Dokumen ditandatangani digital (QR Signed-Hash)</p>
                <p>
                  Keaslian tanda tangan digital dapat diverifikasi dengan memindai QR Code di atas atau melalui tautan
                  resmi: <span class="font-mono text-secondary-600">{window.location.origin}/v/[UUID]</span>
                </p>
              </div>
            </div>
          </div>
        )}
      </Show>
    </div>
  );
}
