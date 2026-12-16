import { useParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell from '../components/cetak/PrintShell';
import { khsController } from '../controllers/khsController';
import { mahasiswaController } from '../controllers/mahasiswaController';

export default function TranskripCetak() {
  const params = useParams();

  const [data] = createResource(
    () => {
      const mhsId = Number(params.mhsId);
      return Number.isFinite(mhsId) && mhsId > 0 ? mhsId : null;
    },
    async (mhsId) => {
      if (!mhsId) return null;
      const [profile, transkrip] = await Promise.all([
        mahasiswaController.getById(mhsId).catch(() => null),
        khsController.getTranskrip(mhsId),
      ]);
      return { profile, transkrip };
    },
  );

  return (
    <PrintShell title="Transkrip Nilai Akademik" ready={!data.loading && Boolean(data())} pageSize="A4" backHref="/khs">
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show
          when={!data.loading && data()}
          fallback={<div class="py-12 text-center text-sm">Memuat transkrip...</div>}
        >
          {(() => {
            const d = data()!;
            const profile = d.profile;
            const tr = d.transkrip;
            return (
              <div class="text-[13px] text-slate-900">
                <div class="mb-3 text-center">
                  <h3 class="m-0 text-base font-bold uppercase tracking-widest text-slate-700">
                    TRANSKRIP NILAI AKADEMIK KUMULATIF
                  </h3>
                </div>

                <div class="mb-3 grid grid-cols-2 gap-4 text-[12px] font-semibold text-slate-600">
                  <div class="space-y-0.5">
                    <p class="m-0">
                      NIM: <span class="font-bold text-slate-900">{profile?.nim || 'N/A'}</span>
                    </p>
                    <p class="m-0">
                      Nama: <span class="font-bold text-slate-900">{profile?.nama || 'N/A'}</span>
                    </p>
                    <p class="m-0">
                      Program Studi: <span class="font-bold">{profile?.programStudi?.nama || 'N/A'}</span>
                    </p>
                  </div>
                  <div class="space-y-0.5 text-right">
                    <p class="m-0">
                      IPK Kumulatif: <span class="font-bold">{Number(tr?.ipk ?? 0).toFixed(2)}</span>
                    </p>
                    <p class="m-0">
                      Total SKS Lulus: <span class="font-bold">{tr?.totalSksLulus} SKS</span>
                    </p>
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
                    <For each={tr?.transkripList || []}>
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
              </div>
            );
          })()}
        </Show>
      </Show>
    </PrintShell>
  );
}
