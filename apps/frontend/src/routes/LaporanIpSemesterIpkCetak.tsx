import { useSearchParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell, { PrintStatus } from '../components/cetak/PrintShell';
import { khsController } from '../controllers/khsController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';
import { prodiController } from '../controllers/prodiController';

type SortField = 'ips' | 'ipk' | 'nim' | 'nama' | 'sksSemester' | 'sksKumulatif';

function parseSortField(value: string | undefined): SortField {
  const allowed: SortField[] = ['ips', 'ipk', 'nim', 'nama', 'sksSemester', 'sksKumulatif'];
  return allowed.includes(value as SortField) ? (value as SortField) : 'ips';
}

export default function LaporanIpSemesterIpkCetak() {
  const [searchParams] = useSearchParams();

  const query = () => ({
    periodeId: searchParams.periodeId || '',
    programStudiId: searchParams.prodiId || undefined,
    angkatan: searchParams.angkatan || undefined,
    search: searchParams.search || undefined,
    sortBy: parseSortField(searchParams.sortBy),
    sortOrder: searchParams.sortOrder === 'asc' ? ('asc' as const) : ('desc' as const),
  });

  const [data] = createResource(query, async (q) => {
    if (!q.periodeId) return null;
    const [laporan, periodes, prodis] = await Promise.all([
      khsController.getLaporanIpk({ ...q, exportAll: true }),
      periodeAkademikController.getAll('', 1, 100).catch(() => null),
      prodiController.getAll('', 1, 100).catch(() => null),
    ]);
    return {
      items: laporan.data || [],
      periodeLabel: periodes?.data?.find((p) => p.id === q.periodeId)?.nama || q.periodeId,
      prodiLabel: prodis?.data?.find((p) => String(p.id) === q.programStudiId)?.nama || 'Semua Program Studi',
    };
  });

  const today = () => new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <PrintShell
      title="Laporan Perolehan IP Semester & IPK"
      ready={!data.loading && Boolean(data())}
      pageSize="A4-landscape"
      backHref="/laporan/ipk"
    >
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show when={!data.loading && data()} fallback={<PrintStatus loading={data.loading} label="laporan" />}>
          {(() => {
            const d = data()!;
            return (
              <div class="text-[11px] text-slate-900">
                <div class="mb-3 text-center">
                  <h1 class="m-0 text-[16px] font-bold uppercase">
                    LAPORAN PEROLEHAN INDEKS PRESTASI (IP) SEMESTER &amp; IPK MAHASISWA
                  </h1>
                  <p class="m-0 text-[11px] text-slate-600">
                    Periode Semester: {d.periodeLabel} • Program Studi: {d.prodiLabel} • Total Mahasiswa:{' '}
                    {d.items.length} orang
                  </p>
                  <p class="m-0 text-[11px] text-slate-600">Tanggal Cetak: {today()}</p>
                </div>
                <table class="w-full border-collapse text-[10px]">
                  <thead>
                    <tr>
                      <th class="border border-slate-400 bg-slate-100 p-1 text-center">No</th>
                      <th class="border border-slate-400 bg-slate-100 p-1">NIM</th>
                      <th class="border border-slate-400 bg-slate-100 p-1">Nama Mahasiswa</th>
                      <th class="border border-slate-400 bg-slate-100 p-1">Program Studi</th>
                      <th class="border border-slate-400 bg-slate-100 p-1 text-center">Smt</th>
                      <th class="border border-slate-400 bg-slate-100 p-1 text-center">SKS Smt</th>
                      <th class="border border-slate-400 bg-slate-100 p-1 text-center">IP Smt</th>
                      <th class="border border-slate-400 bg-slate-100 p-1 text-center">SKS Kum</th>
                      <th class="border border-slate-400 bg-slate-100 p-1 text-center">IPK</th>
                      <th class="border border-slate-400 bg-slate-100 p-1">Predikat</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={d.items}>
                      {(item, idx) => (
                        <tr>
                          <td class="border border-slate-400 p-1 text-center">{idx() + 1}</td>
                          <td class="border border-slate-400 p-1 text-center font-mono">{item.nim}</td>
                          <td class="border border-slate-400 p-1">{item.nama}</td>
                          <td class="border border-slate-400 p-1">{item.programStudiNama}</td>
                          <td class="border border-slate-400 p-1 text-center">{item.semester}</td>
                          <td class="border border-slate-400 p-1 text-center">{item.sksSemester}</td>
                          <td class="border border-slate-400 p-1 text-center font-bold">{item.ips.toFixed(2)}</td>
                          <td class="border border-slate-400 p-1 text-center">{item.sksKumulatif}</td>
                          <td class="border border-slate-400 p-1 text-center font-bold">{item.ipk.toFixed(2)}</td>
                          <td class="border border-slate-400 p-1">{item.predikat || '-'}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
                <div class="mt-8 flex justify-between">
                  <div class="w-56 text-center text-[11px]">
                    <p class="m-0">
                      Mengetahui,
                      <br />
                      Wakil Direktur I Bid. Akademik
                    </p>
                    <div class="h-14" />
                    <p class="m-0">
                      <strong>( .................................................. )</strong>
                      <br />
                      NIP/NIDN. ..................................
                    </p>
                  </div>
                  <div class="w-56 text-center text-[11px]">
                    <p class="m-0">
                      Sorowako, {today()}
                      <br />
                      Ketua Program Studi
                    </p>
                    <div class="h-14" />
                    <p class="m-0">
                      <strong>( .................................................. )</strong>
                      <br />
                      NIP/NIDN. ..................................
                    </p>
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
