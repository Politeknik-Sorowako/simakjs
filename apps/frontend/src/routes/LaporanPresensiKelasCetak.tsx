import { useParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell from '../components/cetak/PrintShell';
import { presensiController } from '../controllers/presensiController';

export default function LaporanPresensiKelasCetak() {
  const params = useParams();

  const [data] = createResource(
    () => {
      const id = Number(params.kelasId);
      return Number.isFinite(id) && id > 0 ? id : null;
    },
    async (kelasId) => (kelasId ? presensiController.getRekapKehadiran(kelasId) : null),
  );

  return (
    <PrintShell
      title="Rekapitulasi Presensi Kelas"
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      backHref="/laporan/presensi-kelas"
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show
          when={!data.loading && data()}
          fallback={<div class="py-12 text-center text-sm">Memuat rekap presensi...</div>}
        >
          <div class="text-[12px] text-slate-900">
            <div class="mb-3 text-center">
              <h2 class="m-0 text-[16px] font-bold">REKAPITULASI PRESENSI KELAS</h2>
              <p class="m-0 text-[12px]">
                <strong>{data()?.kelas?.mataKuliah?.nama || ''}</strong> ({data()?.kelas?.namaKelas || ''})
                <br />
                Total Pertemuan: {data()?.totalPertemuan} | Total Peserta: {data()?.mahasiswa?.length || 0}
              </p>
            </div>
            <table class="w-full border-collapse text-[12px]">
              <thead>
                <tr>
                  <th class="border border-slate-300 bg-slate-100 p-1.5 text-center">No</th>
                  <th class="border border-slate-300 bg-slate-100 p-1.5 text-center">NIM</th>
                  <th class="border border-slate-300 bg-slate-100 p-1.5">Nama Mahasiswa</th>
                  <th class="border border-slate-300 bg-slate-100 p-1.5 text-center">Hadir</th>
                  <th class="border border-slate-300 bg-slate-100 p-1.5 text-center">Sakit</th>
                  <th class="border border-slate-300 bg-slate-100 p-1.5 text-center">Izin</th>
                  <th class="border border-slate-300 bg-slate-100 p-1.5 text-center">Alpa</th>
                  <th class="border border-slate-300 bg-slate-100 p-1.5 text-center">% Hadir</th>
                </tr>
              </thead>
              <tbody>
                <For each={data()?.mahasiswa || []}>
                  {(m, idx) => (
                    <tr>
                      <td class="border border-slate-300 p-1.5 text-center">{idx() + 1}</td>
                      <td class="border border-slate-300 p-1.5 text-center">{m.nim}</td>
                      <td class="border border-slate-300 p-1.5">{m.nama}</td>
                      <td class="border border-slate-300 p-1.5 text-center">{m.hadir}</td>
                      <td class="border border-slate-300 p-1.5 text-center">{m.sakit}</td>
                      <td class="border border-slate-300 p-1.5 text-center">{m.izin}</td>
                      <td class="border border-slate-300 p-1.5 text-center">{m.alpa}</td>
                      <td class="border border-slate-300 p-1.5 text-center font-bold">{m.persentaseHadir}%</td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </Show>
      </Show>
    </PrintShell>
  );
}
