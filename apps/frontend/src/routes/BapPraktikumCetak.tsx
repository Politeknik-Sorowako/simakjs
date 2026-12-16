import { useParams, useSearchParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell from '../components/cetak/PrintShell';
import { rombelPraktikumController } from '../controllers/rombelPraktikumController';

export default function BapPraktikumCetak() {
  const params = useParams();
  const [searchParams] = useSearchParams();

  const [data] = createResource(
    () => {
      const rombelId = Number(params.rombelId);
      const kelasId = Number(searchParams.kelasId);
      if (!Number.isFinite(rombelId) || rombelId <= 0) return null;
      return { rombelId, kelasId: Number.isFinite(kelasId) && kelasId > 0 ? kelasId : null };
    },
    async (target) => {
      if (!target) return null;
      const [bapList, rombelList] = await Promise.all([
        rombelPraktikumController.getBapByRombel(target.rombelId),
        target.kelasId ? rombelPraktikumController.getByKelas(target.kelasId).catch(() => []) : Promise.resolve([]),
      ]);
      const rombel = (rombelList || []).find((r) => r.id === target.rombelId) || null;
      const rows = [...(bapList || [])].sort((a, b) => a.sesiKe - b.sesiKe || a.id - b.id);
      return { rombel, rows };
    },
  );

  const instrukturNama = () => data()?.rombel?.instruktur?.nama || data()?.rows?.[0]?.instruktur?.nama || '-';

  return (
    <PrintShell
      title="Berita Acara Praktikum (BAP)"
      ready={!data.loading && Boolean(data())}
      pageSize="A4"
      backHref={
        searchParams.kelasId ? `/jurnal-presensi?kelas=${searchParams.kelasId}&tab=praktikum` : '/jurnal-presensi'
      }
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show
          when={!data.loading && data()}
          fallback={<div class="py-12 text-center text-sm">Memuat BAP praktikum...</div>}
        >
          <div class="text-[13px] text-black">
            <div class="mb-3 text-center">
              <h2 class="m-0 text-[18px] font-bold">BERITA ACARA PRAKTIKUM (BAP)</h2>
              <p class="m-0 text-[13px]">Kelas Praktikum (Rombel): {data()?.rombel?.namaGroup || '-'}</p>
              <p class="m-0 text-[13px]">Instruktur: {instrukturNama()}</p>
            </div>
            <table class="mt-3 w-full border-collapse text-[13px]">
              <thead>
                <tr>
                  <th class="border border-black bg-neutral-200 p-2 text-left">No</th>
                  <th class="border border-black bg-neutral-200 p-2 text-left">Sesi</th>
                  <th class="border border-black bg-neutral-200 p-2 text-left">Tanggal</th>
                  <th class="border border-black bg-neutral-200 p-2 text-left">Tema</th>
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
                      <td class="border border-black p-2 text-center">{bap.sesiKe}</td>
                      <td class="border border-black p-2 text-center">{bap.tanggal}</td>
                      <td class="border border-black p-2">{bap.tema || '-'}</td>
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
                <p class="m-0">{instrukturNama()}</p>
              </div>
            </div>
          </div>
        </Show>
      </Show>
    </PrintShell>
  );
}
