import { useParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell from '../components/cetak/PrintShell';
import { khsController } from '../controllers/khsController';
import { mahasiswaController } from '../controllers/mahasiswaController';
import { periodeAkademikController } from '../controllers/periodeAkademikController';

export default function KartuUjianCetak() {
  const params = useParams();

  const [data] = createResource(
    () => {
      const mhsId = Number(params.mhsId);
      const periodeId = params.periodeId || '';
      return mhsId > 0 && periodeId ? { mhsId, periodeId } : null;
    },
    async (target) => {
      if (!target) return null;
      const [profile, khs, eligibility, periodes] = await Promise.all([
        mahasiswaController.getById(target.mhsId).catch(() => null),
        khsController.getByMhsIdAndPeriode(target.mhsId, target.periodeId).catch(() => null),
        khsController.getExamEligibility(target.mhsId, target.periodeId).catch(() => null),
        periodeAkademikController.getAll('', 1, 100).catch(() => null),
      ]);
      return {
        profile,
        khs,
        eligibility,
        periodeNama: periodes?.data?.find((p) => p.id === target.periodeId)?.nama || target.periodeId,
      };
    },
  );

  return (
    <PrintShell title="Kartu Ujian Mahasiswa" ready={!data.loading && Boolean(data())} pageSize="A4" backHref="/khs">
      <Show
        when={!data.error}
        fallback={<div class="py-12 text-center text-sm text-red-600">{String(data.error)}</div>}
      >
        <Show
          when={!data.loading && data()}
          fallback={<div class="py-12 text-center text-sm">Memuat kartu ujian...</div>}
        >
          {(() => {
            const d = data()!;
            const profile = d.profile;
            const eligible = d.eligibility?.bimbingan?.eligible;
            return (
              <div class="text-[13px] text-slate-900">
                <div class="mb-3 text-center">
                  <h3 class="m-0 text-base font-bold uppercase tracking-widest text-slate-700">
                    KARTU UJIAN MAHASISWA (UTS/UAS)
                  </h3>
                  <p class="m-0 text-[11px] text-slate-500">Periode Akademik: {d.periodeNama}</p>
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
                      Semester: <span class="font-bold">{d.khs?.semester ?? '-'}</span>
                    </p>
                    <p class="m-0">
                      Bimbingan PA:{' '}
                      <span class={`font-bold ${eligible ? 'text-blue-700' : 'text-rose-600'}`}>
                        {eligible ? 'TERPENUHI' : 'BELUM TERPENUHI'}
                      </span>
                    </p>
                  </div>
                </div>

                <table class="w-full border-collapse text-[12px]">
                  <thead>
                    <tr>
                      {['Kode', 'Mata Kuliah', 'Kehadiran', 'Status Kelayakan'].map((h) => (
                        <th class="border border-slate-300 bg-slate-100 p-2 text-left font-bold">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <For each={d.eligibility?.classes || []}>
                      {(c) => (
                        <tr>
                          <td class="border border-slate-300 p-2">{c.mataKuliahKode}</td>
                          <td class="border border-slate-300 p-2 font-bold">
                            {c.mataKuliahNama} ({c.namaKelas})
                          </td>
                          <td class="border border-slate-300 p-2 text-center">
                            {c.attendanceRate}% ({c.presentMeetings}/{c.totalMeetings})
                          </td>
                          <td class="border border-slate-300 p-2 text-center font-bold">
                            {c.eligible ? 'LAYAK' : 'TIDAK LAYAK'}
                          </td>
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
