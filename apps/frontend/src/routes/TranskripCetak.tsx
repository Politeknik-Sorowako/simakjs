import { useParams } from '@solidjs/router';
import { createResource, createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import PrintShell, { PrintStatus } from '../components/cetak/PrintShell';
import { khsController, sortTranskripItems } from '../controllers/khsController';
import { mahasiswaController } from '../controllers/mahasiswaController';
import { systemController } from '../controllers/systemController';
import { formatDateTimeWita } from '../utils/format';

function cleanNuptk(val?: string | null): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (!trimmed || /^istc[-_]/i.test(trimmed)) return null;
  return trimmed;
}

export default function TranskripCetak() {
  const params = useParams();
  const [printedAt, setPrintedAt] = createSignal(formatDateTimeWita());
  onMount(() => {
    const refresh = () => setPrintedAt(formatDateTimeWita());
    window.addEventListener('beforeprint', refresh);
    onCleanup(() => window.removeEventListener('beforeprint', refresh));
  });

  const [data] = createResource(
    () => {
      const mhsId = Number(params.mhsId);
      return Number.isFinite(mhsId) && mhsId > 0 ? mhsId : null;
    },
    async (mhsId) => {
      if (!mhsId) return null;
      const [profile, transkrip, pejabat] = await Promise.all([
        mahasiswaController.getById(mhsId).catch(() => null),
        khsController.getTranskrip(mhsId),
        systemController.getPejabatAkademik().catch(() => null),
      ]);
      return { profile, transkrip, pejabat };
    },
  );

  return (
    <PrintShell title="Transkrip Nilai Akademik" ready={!data.loading && Boolean(data())} pageSize="A4" backHref="/khs">
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show when={!data.loading && data()} fallback={<PrintStatus loading={data.loading} label="transkrip" />}>
          {(() => {
            const d = data()!;
            const profile = d.profile;
            const tr = d.transkrip;
            const pejabat = d.pejabat;
            // Identitas utama dari payload transkrip (tidak terkena scoping RBAC /mahasiswa/:id).
            const nim = tr?.mahasiswa?.nim || profile?.nim || 'N/A';
            const nama = tr?.mahasiswa?.nama || profile?.nama || 'N/A';
            const prodiNama = tr?.mahasiswa?.prodi || profile?.programStudi?.nama || '';
            const jenjang = tr?.mahasiswa?.jenjang || profile?.programStudi?.jenjang || '';
            const programStudiId = tr?.mahasiswa?.programStudiId ?? profile?.programStudiId ?? null;
            const kaprodi = programStudiId ? pejabat?.kaprodiByProdi?.[String(programStudiId)] : undefined;
            const wadir1 = pejabat?.wadir1;
            const wadir1Jabatan = wadir1?.jabatan?.trim() || 'Wakil Direktur I Bidang Akademik';
            const wadir1Nama = wadir1?.nama?.trim() || '';
            const wadir1Nuptk = cleanNuptk(wadir1?.nuptk ?? wadir1?.nip);
            const kaprodiJabatan =
              kaprodi?.jabatan?.trim() || (prodiNama ? `Ketua Program Studi ${prodiNama}` : 'Ketua Program Studi');
            const kaprodiNama = kaprodi?.nama?.trim() || '';
            const kaprodiNuptk = cleanNuptk(kaprodi?.nuptk ?? kaprodi?.nip);

            return (
              <div id="print-area-transkrip" class="text-[13px] text-slate-900">
                <div class="mb-3 text-center">
                  <h3 class="m-0 text-base font-bold uppercase tracking-widest text-slate-700">
                    TRANSKRIP NILAI AKADEMIK KUMULATIF
                  </h3>
                  <p class="m-0 mt-1 text-[11px] text-slate-600">Tanggal Cetak: {printedAt()}</p>
                </div>

                <div class="mb-3 grid grid-cols-2 gap-4 text-[12px] font-semibold text-slate-600">
                  <div class="space-y-0.5">
                    <p class="m-0">
                      NIM: <span class="font-bold text-slate-900">{nim}</span>
                    </p>
                    <p class="m-0">
                      Nama: <span class="font-bold text-slate-900">{nama}</span>
                    </p>
                    <p class="m-0">
                      Program Studi:{' '}
                      <span class="font-bold">
                        {prodiNama || 'N/A'}
                        {prodiNama && jenjang ? ` (${jenjang})` : ''}
                      </span>
                    </p>
                  </div>
                  <div class="space-y-0.5 text-right">
                    <p class="m-0">
                      IPK Kumulatif: <span class="font-bold">{Number(tr?.ipk ?? 0).toFixed(2)}</span>
                    </p>
                    <p class="m-0">
                      Total SKS Lulus: <span class="font-bold">{tr?.totalSksLulus} SKS</span>
                    </p>
                    <Show when={tr?.predikatKelulusan && tr.predikatKelulusan !== '-'}>
                      <p class="m-0">
                        Predikat Kelulusan: <span class="font-bold">{tr?.predikatKelulusan}</span>
                      </p>
                    </Show>
                  </div>
                </div>

                <table class="w-full border-collapse text-[11px]">
                  <thead>
                    <tr>
                      {[
                        'Semester',
                        'Kode MK',
                        'Nama Mata Kuliah',
                        'SKS',
                        'Nilai Angka',
                        'Nilai Huruf',
                        'Nilai Indeks',
                      ].map((h) => (
                        <th class="border border-slate-300 bg-slate-100 p-1.5 text-left font-bold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <For each={sortTranskripItems(tr?.transkripList)}>
                      {(item) => (
                        <tr>
                          <td class="border border-slate-300 p-1.5">{item.semester ?? item.periodeId}</td>
                          <td class="border border-slate-300 p-1.5">{item.mataKuliah?.kode}</td>
                          <td class="border border-slate-300 p-1.5 font-bold">{item.mataKuliah?.nama}</td>
                          <td class="border border-slate-300 p-1.5 text-center">{item.mataKuliah?.sksTotal}</td>
                          <td class="border border-slate-300 p-1.5 text-center">{item.nilaiAngka || '-'}</td>
                          <td class="border border-slate-300 p-1.5 text-center">{item.nilaiHuruf || '-'}</td>
                          <td class="border border-slate-300 p-1.5 text-center">{item.nilaiIndeks || '-'}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>

                {/* Blok Pengesahan Resmi 2 Pejabat (NUPTK) */}
                <div class="mt-10 grid grid-cols-2 items-start gap-8 break-inside-avoid text-[12px] text-slate-800">
                  <div class="text-center">
                    <p class="m-0">Mengetahui,</p>
                    <p class="m-0 font-semibold">{wadir1Jabatan}</p>
                    <div class="h-16" />
                    <p class="m-0 font-bold underline">
                      {wadir1Nama || '...............................................'}
                    </p>
                    <Show when={wadir1Nuptk}>
                      <p class="m-0 mt-0.5 text-[11px] text-slate-600">NUPTK. {wadir1Nuptk}</p>
                    </Show>
                  </div>

                  <div class="text-center">
                    <p class="m-0">Menyetujui,</p>
                    <p class="m-0 font-semibold">{kaprodiJabatan}</p>
                    <div class="h-16" />
                    <p class="m-0 font-bold underline">
                      {kaprodiNama || '...............................................'}
                    </p>
                    <Show when={kaprodiNuptk}>
                      <p class="m-0 mt-0.5 text-[11px] text-slate-600">NUPTK. {kaprodiNuptk}</p>
                    </Show>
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
