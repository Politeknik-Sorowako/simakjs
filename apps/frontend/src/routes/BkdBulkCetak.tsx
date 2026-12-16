import { useSearchParams } from '@solidjs/router';
import { createResource, For, Show } from 'solid-js';
import PrintShell, { PrintStatus } from '../components/cetak/PrintShell';
import { useAuth } from '../contexts/AuthContext';
import { type BkdPertemuanPraktikum, bkdController } from '../controllers/bkdController';
import {
  filterKelasBerBap,
  filterKelasBerpresensi,
  filterRombelBerBap,
  filterRombelBerpresensi,
} from '../utils/bkd-bulk-print';

type Jenis = 'bap' | 'presensi' | 'bap-praktikum' | 'presensi-praktikum';

const parseJenis = (value: string | undefined): Jenis => {
  if (value === 'presensi' || value === 'bap-praktikum' || value === 'presensi-praktikum') return value;
  return 'bap';
};

export default function BkdBulkCetak() {
  const auth = useAuth();
  const isDosenRole = () =>
    auth.hasRole(['dosen', 'instruktur']) && !auth.hasRole(['admin', 'super_admin', 'prodi', 'kaprodi']);
  const [searchParams] = useSearchParams();
  const jenis = () => parseJenis(searchParams.jenis);

  const [rekap] = createResource(
    () => {
      const dosenId = Number(searchParams.dosenId);
      const periodeId = searchParams.periodeId || '';
      if ((!dosenId && !isDosenRole()) || !periodeId) return null;
      return { dosenId, periodeId };
    },
    async (target) => {
      if (!target) return null;
      try {
        const res = await bkdController.getRekap(target.dosenId, target.periodeId);
        return res.data;
      } catch {
        return null;
      }
    },
  );

  const sectionClass = (index: number) => (index > 0 ? 'print-page-break mt-5' : 'mt-5');

  const heading = () => {
    switch (jenis()) {
      case 'presensi':
        return 'REKAP PRESENSI PERKULIAHAN';
      case 'bap-praktikum':
        return 'BERITA ACARA PRAKTIKUM (BAP PRAKTIKUM)';
      case 'presensi-praktikum':
        return 'REKAP PRESENSI PRAKTIKUM';
      default:
        return 'BERITA ACARA PERKULIAHAN (BAP)';
    }
  };
  const subheading = () => {
    switch (jenis()) {
      case 'presensi':
        return 'Seluruh kelas & sesi perkuliahan per periode';
      case 'bap-praktikum':
        return 'Seluruh rombel & sesi praktikum per periode';
      case 'presensi-praktikum':
        return 'Seluruh rombel & sesi praktikum per periode';
      default:
        return 'Seluruh sesi perkuliahan per periode';
    }
  };

  return (
    <PrintShell title={heading()} ready={!rekap.loading && Boolean(rekap())} pageSize="A4" backHref="/laporan/bkd">
      <Show
        when={!rekap.error && !rekap.loading && rekap()}
        fallback={<PrintStatus loading={rekap.loading} label="data BKD" />}
      >
        {(() => {
          const data = rekap()!;
          const dosenNama = data.dosen.nama;
          const pertemuanByKelas = new Map<number, (typeof data.mengajar)[number]['pertemuan']>();
          for (const mk of data.mengajar) pertemuanByKelas.set(mk.kelasId, mk.pertemuan);
          const pertemuanByRombel = new Map<number, BkdPertemuanPraktikum[]>();
          for (const mk of data.mengajarPraktikum || []) pertemuanByRombel.set(mk.rombelId, mk.pertemuan);

          return (
            <div class="text-[12px] text-black">
              <div class="mb-3 text-center">
                <h2 class="m-0 text-[17px] font-bold uppercase">{heading()}</h2>
                <p class="m-0 text-[12px]">{subheading()}</p>
                <p class="m-0 text-[12px]">
                  Periode Akademik: {data.periode.nama} · Dosen: {dosenNama} (NIP: {data.dosen.nip} · NUPTK:{' '}
                  {data.dosen.nuptk || data.dosen.nidn || '-'})
                </p>
              </div>

              <Show when={jenis() === 'bap'}>
                <For each={filterKelasBerBap(data.mengajar)}>
                  {(mk, i) => (
                    <div class={sectionClass(i())}>
                      <h3 class="m-0 mb-1.5 text-[13px] font-bold">
                        [{mk.mataKuliah.kode}] {mk.mataKuliah.nama} · Kelas {mk.namaKelas}
                      </h3>
                      <table class="w-full border-collapse text-[12px]">
                        <thead>
                          <tr>
                            <th class="border border-black bg-neutral-200 p-1.5">No</th>
                            <th class="border border-black bg-neutral-200 p-1.5">Pertemuan</th>
                            <th class="border border-black bg-neutral-200 p-1.5">Tanggal</th>
                            <th class="border border-black bg-neutral-200 p-1.5">Materi</th>
                            <th class="border border-black bg-neutral-200 p-1.5">Durasi</th>
                            <th class="border border-black bg-neutral-200 p-1.5">Tanda Tangan</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={mk.pertemuan}>
                            {(p, i) => (
                              <tr>
                                <td class="border border-black p-1.5 text-center">{i() + 1}</td>
                                <td class="border border-black p-1.5 text-center">{p.pertemuanKe}</td>
                                <td class="border border-black p-1.5 text-center">{p.tanggal}</td>
                                <td class="border border-black p-1.5">
                                  {p.tema ? `${p.tema} — ` : ''}
                                  {p.materi}
                                </td>
                                <td class="border border-black p-1.5 text-center">{p.durasiMenit} mnt</td>
                                <td class="border border-black p-1.5" />
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                      <div class="mt-8 text-right">
                        <div class="inline-block text-center">
                          <p class="mb-10">(_______________)</p>
                          <p class="m-0">{dosenNama}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </For>
              </Show>

              <Show when={jenis() === 'presensi'}>
                <For each={filterKelasBerpresensi(data.rekapPresensi || [])}>
                  {(rk, i) => {
                    const sesi = pertemuanByKelas.get(rk.kelasId) || [];
                    return (
                      <div class={sectionClass(i())}>
                        <h3 class="m-0 mb-1.5 text-[13px] font-bold">
                          [{rk.mataKuliah.kode}] {rk.mataKuliah.nama} · Kelas {rk.namaKelas} ({rk.jumlahPertemuan}{' '}
                          pertemuan, {rk.totalMenit} mnt)
                        </h3>
                        <h4 class="m-0 mb-1 text-[11px] font-bold">A. Rekap Presensi per Mahasiswa</h4>
                        <table class="mb-3 w-full border-collapse text-[11px]">
                          <thead>
                            <tr>
                              {['No', 'NIM', 'Nama', 'H', 'S', 'I', 'A', 'Total Hadir', '% Hadir'].map((h) => (
                                <th class="border border-black bg-neutral-200 p-1.5">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <For each={rk.mahasiswa}>
                              {(m, i) => (
                                <tr>
                                  <td class="border border-black p-1.5 text-center">{i() + 1}</td>
                                  <td class="border border-black p-1.5 text-center">{m.nim}</td>
                                  <td class="border border-black p-1.5">{m.nama}</td>
                                  <td class="border border-black p-1.5 text-center">{m.hadir}</td>
                                  <td class="border border-black p-1.5 text-center">{m.sakit}</td>
                                  <td class="border border-black p-1.5 text-center">{m.izin}</td>
                                  <td class="border border-black p-1.5 text-center">{m.alpa}</td>
                                  <td class="border border-black p-1.5 text-center">{m.totalKehadiran}</td>
                                  <td class="border border-black p-1.5 text-center">{m.persentaseHadir}%</td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                        <h4 class="m-0 mb-1 text-[11px] font-bold">B. Rekap Presensi per Sesi</h4>
                        <table class="w-full border-collapse text-[11px]">
                          <thead>
                            <tr>
                              {['No', 'Pertemuan', 'Tanggal', 'H', 'S', 'I', 'A', 'Total'].map((h) => (
                                <th class="border border-black bg-neutral-200 p-1.5">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <For each={sesi}>
                              {(p, i) => (
                                <tr>
                                  <td class="border border-black p-1.5 text-center">{i() + 1}</td>
                                  <td class="border border-black p-1.5 text-center">{p.pertemuanKe}</td>
                                  <td class="border border-black p-1.5 text-center">{p.tanggal}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.hadir}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.sakit}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.izin}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.alpa}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.total}</td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                        <div class="mt-8 text-right">
                          <div class="inline-block text-center">
                            <p class="mb-10">(_______________)</p>
                            <p class="m-0">{dosenNama}</p>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </Show>

              <Show when={jenis() === 'bap-praktikum'}>
                <For each={filterRombelBerBap(data.mengajarPraktikum || [])}>
                  {(mk, i) => (
                    <div class={sectionClass(i())}>
                      <h3 class="m-0 mb-1.5 text-[13px] font-bold">
                        [PRAKTIKUM] [{mk.mataKuliah.kode}] {mk.mataKuliah.nama} · Kelas {mk.namaKelas} · Group{' '}
                        {mk.namaGroup}
                        {mk.mataKuliah.sksPraktek != null ? ` · SKS Praktikum: ${mk.mataKuliah.sksPraktek}` : ''}
                      </h3>
                      <table class="w-full border-collapse text-[12px]">
                        <thead>
                          <tr>
                            {['No', 'Sesi', 'Tanggal', 'Materi', 'Durasi', 'Tanda Tangan'].map((h) => (
                              <th class="border border-black bg-neutral-200 p-1.5">{h}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          <For each={mk.pertemuan}>
                            {(p, i) => (
                              <tr>
                                <td class="border border-black p-1.5 text-center">{i() + 1}</td>
                                <td class="border border-black p-1.5 text-center">{p.sesiKe}</td>
                                <td class="border border-black p-1.5 text-center">{p.tanggal}</td>
                                <td class="border border-black p-1.5">
                                  {p.tema ? `${p.tema} — ` : ''}
                                  {p.materi}
                                </td>
                                <td class="border border-black p-1.5 text-center">{p.durasiMenit} mnt</td>
                                <td class="border border-black p-1.5" />
                              </tr>
                            )}
                          </For>
                        </tbody>
                      </table>
                      <div class="mt-8 text-right">
                        <div class="inline-block text-center">
                          <p class="mb-10">(_______________)</p>
                          <p class="m-0">{dosenNama}</p>
                        </div>
                      </div>
                    </div>
                  )}
                </For>
              </Show>

              <Show when={jenis() === 'presensi-praktikum'}>
                <For each={filterRombelBerpresensi(data.rekapPresensiPraktikum || [])}>
                  {(rk, i) => {
                    const sesi = pertemuanByRombel.get(rk.rombelId) || [];
                    return (
                      <div class={sectionClass(i())}>
                        <h3 class="m-0 mb-1.5 text-[13px] font-bold">
                          [PRAKTIKUM] [{rk.mataKuliah.kode}] {rk.mataKuliah.nama} · Kelas {rk.namaKelas} · Group{' '}
                          {rk.namaGroup} ({rk.jumlahPertemuan} pertemuan, {rk.totalMenit} mnt
                          {rk.mataKuliah.sksPraktek != null ? `, SKS Praktikum: ${rk.mataKuliah.sksPraktek}` : ''})
                        </h3>
                        <h4 class="m-0 mb-1 text-[11px] font-bold">A. Rekap Presensi per Mahasiswa</h4>
                        <table class="mb-3 w-full border-collapse text-[11px]">
                          <thead>
                            <tr>
                              {['No', 'NIM', 'Nama', 'H', 'S', 'I', 'A', 'Total Hadir', '% Hadir'].map((h) => (
                                <th class="border border-black bg-neutral-200 p-1.5">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <For each={rk.mahasiswa}>
                              {(m, i) => (
                                <tr>
                                  <td class="border border-black p-1.5 text-center">{i() + 1}</td>
                                  <td class="border border-black p-1.5 text-center">{m.nim}</td>
                                  <td class="border border-black p-1.5">{m.nama}</td>
                                  <td class="border border-black p-1.5 text-center">{m.hadir}</td>
                                  <td class="border border-black p-1.5 text-center">{m.sakit}</td>
                                  <td class="border border-black p-1.5 text-center">{m.izin}</td>
                                  <td class="border border-black p-1.5 text-center">{m.alpa}</td>
                                  <td class="border border-black p-1.5 text-center">{m.totalKehadiran}</td>
                                  <td class="border border-black p-1.5 text-center">{m.persentaseHadir}%</td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                        <h4 class="m-0 mb-1 text-[11px] font-bold">B. Rekap Presensi per Sesi</h4>
                        <table class="w-full border-collapse text-[11px]">
                          <thead>
                            <tr>
                              {['No', 'Sesi', 'Tanggal', 'H', 'S', 'I', 'A', 'Total'].map((h) => (
                                <th class="border border-black bg-neutral-200 p-1.5">{h}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            <For each={sesi}>
                              {(p, i) => (
                                <tr>
                                  <td class="border border-black p-1.5 text-center">{i() + 1}</td>
                                  <td class="border border-black p-1.5 text-center">{p.sesiKe}</td>
                                  <td class="border border-black p-1.5 text-center">{p.tanggal}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.hadir}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.sakit}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.izin}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.alpa}</td>
                                  <td class="border border-black p-1.5 text-center">{p.presensiRingkasan.total}</td>
                                </tr>
                              )}
                            </For>
                          </tbody>
                        </table>
                        <div class="mt-8 text-right">
                          <div class="inline-block text-center">
                            <p class="mb-10">(_______________)</p>
                            <p class="m-0">{dosenNama}</p>
                          </div>
                        </div>
                      </div>
                    );
                  }}
                </For>
              </Show>
            </div>
          );
        })()}
      </Show>
    </PrintShell>
  );
}
