import { useParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell from '../components/cetak/PrintShell';
import { presensiController } from '../controllers/presensiController';

function formatTanggal(tanggal?: string | null): string {
  if (!tanggal) return '-';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(tanggal);
  if (!m) return tanggal;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return tanggal;
  return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'long', year: 'numeric' });
}

function formatDurasi(totalMenit: number): string {
  const jam = Math.floor(totalMenit / 60);
  const sisa = totalMenit % 60;
  return sisa === 0 ? `${jam} jam` : `${jam} jam ${sisa} menit`;
}

function sumberLabel(sumber: string): string {
  if (sumber === 'perkuliahan') return 'Perkuliahan';
  if (sumber === 'apel') return 'Apel';
  return 'Kompensasi Manual';
}

export default function SlipKompensasiCetak() {
  const params = useParams();

  const [data] = createResource(
    () => {
      const id = Number(params.mahasiswaId);
      return Number.isFinite(id) && id > 0 ? id : null;
    },
    async (mhsId) => (mhsId ? presensiController.getKompensasiDetail(mhsId) : null),
  );

  return (
    <PrintShell
      title={`Rekap Kompensasi - ${data()?.mahasiswa.nama || ''}`}
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      margin="16mm"
      backHref="/ketidakhadiran-kompensasi?tab=rekap"
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show
          when={!data.loading && data()}
          fallback={<div class="py-12 text-center text-sm">Memuat rekap kompensasi...</div>}
        >
          {(() => {
            const d = data()!;
            const mhs = d.mahasiswa;
            const summary = d.summary;
            const sisa = Math.max(summary.sisaKompensasi, 0);
            return (
              <div class="mx-auto max-w-[760px] text-[12px] text-black">
                <div class="my-3 text-center">
                  <h4 class="m-0 text-[14px] font-bold uppercase underline">Rekap Kompensasi Mahasiswa</h4>
                  <p class="m-0 text-[11px] text-slate-600">Sistem Informasi Akademik Vokasi (SIMAK Vokasi)</p>
                </div>

                <div class="my-3 rounded border border-slate-300 bg-slate-50 p-3">
                  <div class="grid grid-cols-[190px_1fr] gap-2 py-0.5">
                    <span class="font-semibold text-slate-600">Nama</span>
                    <span>{mhs.nama}</span>
                  </div>
                  <div class="grid grid-cols-[190px_1fr] gap-2 py-0.5">
                    <span class="font-semibold text-slate-600">NIM</span>
                    <span>{mhs.nim}</span>
                  </div>
                  <div class="grid grid-cols-[190px_1fr] gap-2 py-0.5">
                    <span class="font-semibold text-slate-600">Email</span>
                    <span>{mhs.email}</span>
                  </div>
                </div>

                <div class="my-3 grid grid-cols-3 gap-2.5 text-center">
                  <div class="rounded border border-slate-300 bg-slate-50 p-2.5">
                    <div class="text-[10px] font-bold uppercase text-slate-500">Total Kompensasi</div>
                    <div class="text-[17px] font-bold">{formatDurasi(summary.totalKompensasi)}</div>
                    <div class="text-[10px] text-slate-500">{summary.totalKompensasi} menit</div>
                  </div>
                  <div class="rounded border border-slate-300 bg-slate-50 p-2.5">
                    <div class="text-[10px] font-bold uppercase text-slate-500">Total Dibayar</div>
                    <div class="text-[17px] font-bold text-green-700">{formatDurasi(summary.totalDibayar)}</div>
                    <div class="text-[10px] text-slate-500">{summary.totalDibayar} menit</div>
                  </div>
                  <div class="rounded border border-slate-300 bg-slate-50 p-2.5">
                    <div class="text-[10px] font-bold uppercase text-slate-500">Sisa Kompensasi</div>
                    <div class={`text-[17px] font-bold ${sisa > 0 ? 'text-red-700' : 'text-green-700'}`}>
                      {formatDurasi(sisa)}
                    </div>
                    <div class="text-[10px] text-slate-500">{sisa} menit</div>
                  </div>
                </div>

                <h5 class="mb-1 mt-3 text-[12px] font-bold uppercase">A. Riwayat Kompensasi</h5>
                <table class="mb-4 w-full border-collapse text-[11px]">
                  <thead>
                    <tr>
                      {['Tanggal', 'Sumber', 'Status', 'Durasi', 'Poin', 'Keterangan'].map((h) => (
                        <th class="border border-slate-300 bg-slate-800 p-1.5 text-left text-white">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <Show
                      when={d.historyKompensasi.length > 0}
                      fallback={
                        <tr>
                          <td colspan="6" class="border border-slate-300 p-2 text-center text-slate-500">
                            Tidak ada riwayat kompensasi
                          </td>
                        </tr>
                      }
                    >
                      <For each={d.historyKompensasi}>
                        {(h) => (
                          <tr>
                            <td class="border border-slate-300 p-1.5">{formatTanggal(h.bapTanggal)}</td>
                            <td class="border border-slate-300 p-1.5">{sumberLabel(h.sumber)}</td>
                            <td class="border border-slate-300 p-1.5">
                              {(h.verifiedStatus ?? h.status).toUpperCase()}
                            </td>
                            <td class="border border-slate-300 p-1.5 text-right">{Number(h.durasiMangkir) || 0} mnt</td>
                            <td class="border border-slate-300 p-1.5 text-right">
                              {Number(h.poinKompensasi) || 0} mnt
                            </td>
                            <td class="border border-slate-300 p-1.5">{h.keteranganAdmin || h.keterangan || '-'}</td>
                          </tr>
                        )}
                      </For>
                    </Show>
                  </tbody>
                </table>

                <h5 class="mb-1 mt-3 text-[12px] font-bold uppercase">B. Riwayat Pembayaran</h5>
                <table class="mb-4 w-full border-collapse text-[11px]">
                  <thead>
                    <tr>
                      {['Tanggal', 'Jumlah Menit', 'Keterangan'].map((h) => (
                        <th class="border border-slate-300 bg-slate-800 p-1.5 text-left text-white">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <Show
                      when={d.payments.length > 0}
                      fallback={
                        <tr>
                          <td colspan="3" class="border border-slate-300 p-2 text-center text-slate-500">
                            Belum ada pembayaran
                          </td>
                        </tr>
                      }
                    >
                      <For each={d.payments}>
                        {(p) => (
                          <tr>
                            <td class="border border-slate-300 p-1.5">{formatTanggal(p.tanggal)}</td>
                            <td class="border border-slate-300 p-1.5 text-right">{Number(p.jumlahMenit) || 0} mnt</td>
                            <td class="border border-slate-300 p-1.5">{p.keterangan || '-'}</td>
                          </tr>
                        )}
                      </For>
                    </Show>
                  </tbody>
                </table>

                <p class="mt-3 text-[10px] text-slate-600">
                  Dokumen ini dicetak otomatis dari SIMAK Vokasi pada {new Date().toLocaleString('id-ID')}.
                </p>

                <div class="mt-8 grid grid-cols-2 gap-3 border-t border-dashed border-slate-400 pt-3.5 text-center">
                  <div class="flex h-28 flex-col justify-between">
                    <span>Petugas / Admin</span>
                    <div>
                      <p class="m-0 font-bold underline">_______________</p>
                      <p class="m-0 text-[10px]">Nama &amp; Tanda Tangan</p>
                    </div>
                  </div>
                  <div class="flex h-28 flex-col justify-between">
                    <span>
                      Mengetahui,
                      <br />
                      Ketua Program Studi
                    </span>
                    <div>
                      <p class="m-0 font-bold underline">_______________</p>
                      <p class="m-0 text-[10px]">Nama &amp; Tanda Tangan</p>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
        </Show>
      </Show>
    </PrintShell>
  );
}
