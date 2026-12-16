import { useParams, useSearchParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell, { PrintStatus } from '../components/cetak/PrintShell';
import { khsController } from '../controllers/khsController';

export default function LaporanRekapNilaiCetak() {
  const params = useParams();
  const [searchParams] = useSearchParams();

  const jenis = () => (searchParams.jenis === 'bap' ? 'bap' : 'nilai');

  const [data] = createResource(
    () => {
      const mkId = Number(params.mkId);
      return {
        mkId: Number.isFinite(mkId) && mkId > 0 ? mkId : null,
        periodeId: searchParams.periodeId || undefined,
      };
    },
    async (target) => (target.mkId ? khsController.getDetailNilaiMK(target.mkId, target.periodeId) : null),
  );

  return (
    <PrintShell
      title={jenis() === 'bap' ? 'BAP Perkuliahan' : 'Daftar Nilai Kuliah'}
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      backHref="/laporan/rekap-nilai"
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show when={!data.loading && data()} fallback={<PrintStatus loading={data.loading} label="data" />}>
          {(() => {
            const d = data()!;
            const pk = searchParams.periodeId || '';
            return (
              <div class="text-[12px] text-slate-900">
                <Show
                  when={jenis() === 'nilai'}
                  fallback={
                    <>
                      <div class="mb-3 text-center">
                        <h2 class="m-0 text-[16px] font-bold">BERITA ACARA PERKULIAHAN (BAP)</h2>
                        <p class="m-0 text-[12px]">
                          <strong>{d.mataKuliah.nama}</strong> ({d.mataKuliah.kode})
                          <br />
                          Dosen: {(d.dosenPengampu || []).join(', ') || '-'}
                        </p>
                      </div>
                      <table class="w-full border-collapse text-[12px]">
                        <thead>
                          <tr>
                            <th class="border border-slate-300 bg-slate-100 p-2 text-center">Pertemuan</th>
                            <th class="border border-slate-300 bg-slate-100 p-2 text-center">Tanggal</th>
                            <th class="border border-slate-300 bg-slate-100 p-2">Materi / Pokok Bahasan</th>
                            <th class="border border-slate-300 bg-slate-100 p-2 text-center">Durasi (Menit)</th>
                            <th class="border border-slate-300 bg-slate-100 p-2">Dosen Pengajar</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={d.bapList || []}>
                            {(b) => (
                              <tr>
                                <td class="border border-slate-300 p-2 text-center">{b.pertemuanKe}</td>
                                <td class="border border-slate-300 p-2 text-center">
                                  {/^(\d{4})-(\d{2})-(\d{2})/.exec(b.tanggal)
                                    ? `${b.tanggal.slice(8, 10)}/${b.tanggal.slice(5, 7)}/${b.tanggal.slice(0, 4)}`
                                    : b.tanggal}
                                </td>
                                <td class="border border-slate-300 p-2">{b.materi}</td>
                                <td class="border border-slate-300 p-2 text-center">{b.durasiMenit}</td>
                                <td class="border border-slate-300 p-2">{b.dosenNama}</td>
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                    </>
                  }
                >
                  <div class="mb-3 text-center">
                    <h2 class="m-0 text-[16px] font-bold">DAFTAR NILAI KULIAH</h2>
                    <p class="m-0 text-[12px]">
                      <strong>{d.mataKuliah.nama}</strong> ({d.mataKuliah.kode}) - {d.mataKuliah.sksTotal} SKS
                      <br />
                      Program Studi: {d.mataKuliah.prodiNama} | Periode: {pk || '-'}
                    </p>
                  </div>
                  <table class="w-full border-collapse text-[12px]">
                    <thead>
                      <tr>
                        <th class="w-[5%] border border-slate-300 bg-slate-100 p-2 text-center">No</th>
                        <th class="w-[20%] border border-slate-300 bg-slate-100 p-2 text-center">NIM</th>
                        <th class="border border-slate-300 bg-slate-100 p-2">Nama Mahasiswa</th>
                        <th class="w-[15%] border border-slate-300 bg-slate-100 p-2 text-center">Nilai Angka</th>
                        <th class="w-[15%] border border-slate-300 bg-slate-100 p-2 text-center">Nilai Huruf</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={d.peserta || []}>
                        {(p, idx) => (
                          <tr>
                            <td class="border border-slate-300 p-2 text-center">{idx() + 1}</td>
                            <td class="border border-slate-300 p-2 text-center">{p.nim}</td>
                            <td class="border border-slate-300 p-2">{p.nama}</td>
                            <td class="border border-slate-300 p-2 text-center">{p.nilaiAngka || '-'}</td>
                            <td class="border border-slate-300 p-2 text-center font-bold">{p.nilaiHuruf || '-'}</td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                  <div class="mt-10 flex justify-end">
                    <div class="w-64 text-center">
                      <p class="m-0">
                        Dosen Pengampu,
                        <br />
                        <br />
                        <br />
                        <br />
                        <strong>{(d.dosenPengampu || []).join(', ') || '(...........................)'}</strong>
                      </p>
                    </div>
                  </div>
                </Show>
              </div>
            );
          })()}
        </Show>
      </Show>
    </PrintShell>
  );
}
