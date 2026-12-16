import { useParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell, { PrintStatus } from '../components/cetak/PrintShell';
import { kelasKuliahController } from '../controllers/kelasKuliahController';
import { presensiController } from '../controllers/presensiController';

export default function BapCetak() {
  const params = useParams();

  const [data] = createResource(
    () => {
      const id = Number(params.kelasId);
      return Number.isFinite(id) && id > 0 ? id : null;
    },
    async (kelasId) => {
      if (!kelasId) return null;
      const [kelas, bapList] = await Promise.all([
        kelasKuliahController.getById(kelasId),
        presensiController.getBapByKelas(kelasId),
      ]);
      const rows = [...(bapList || [])].sort((a, b) => a.pertemuanKe - b.pertemuanKe || a.id - b.id);
      return { kelas, rows };
    },
  );

  const title = () => {
    const mk = data()?.kelas?.mataKuliah;
    return mk
      ? `[${mk.kode || ''}] ${mk.nama || ''} · Kelas ${data()?.kelas?.namaKelas || ''}`
      : 'Berita Acara Perkuliahan';
  };
  const dosenNama = () =>
    data()
      ?.kelas?.dosenPengajarKelas?.map((d) => d.dosen?.nama)
      .filter(Boolean)
      .join(', ') || '-';

  return (
    <PrintShell
      title="Berita Acara Perkuliahan (BAP)"
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      backHref={params.kelasId ? `/jurnal-presensi?kelas=${params.kelasId}` : '/jurnal-presensi'}
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show when={!data.loading && data()} fallback={<PrintStatus loading={data.loading} label="BAP" />}>
          <div class="text-[13px] text-black">
            <div class="mb-3 text-center">
              <h2 class="m-0 text-[18px] font-bold">BERITA ACARA PERKULIAHAN (BAP)</h2>
              <p class="m-0 text-[13px]">{title()}</p>
              <p class="m-0 text-[13px]">Dosen Pengampu: {dosenNama()}</p>
            </div>
            <table class="mt-3 w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  <th class="border border-black bg-neutral-200 p-2 text-left">No</th>
                  <th class="border border-black bg-neutral-200 p-2 text-left">Pertemuan</th>
                  <th class="border border-black bg-neutral-200 p-2 text-left">Tanggal</th>
                  <th class="border border-black bg-neutral-200 p-2 text-left">Materi</th>
                  <th class="border border-black bg-neutral-200 p-2 text-left">Durasi</th>
                  <th class="border border-black bg-neutral-200 p-2 text-left">Tanda Tangan</th>
                </tr>
              </thead>
              <tbody>
                <For each={data()!.rows}>
                  {(bap, i) => (
                    <tr>
                      <td class="border border-black p-2 text-center">{i() + 1}</td>
                      <td class="border border-black p-2 text-center">{bap.pertemuanKe}</td>
                      <td class="border border-black p-2 text-center">{bap.tanggal}</td>
                      <td class="border border-black p-2">{bap.materi}</td>
                      <td class="border border-black p-2 text-center">{bap.durasiMenit} mnt</td>
                      <td class="border border-black p-2" />
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
            <div class="mt-12 text-right">
              <div class="inline-block text-center">
                <p class="mb-14">(_______________)</p>
                <p class="m-0">{dosenNama()}</p>
              </div>
            </div>
          </div>
        </Show>
      </Show>
    </PrintShell>
  );
}
