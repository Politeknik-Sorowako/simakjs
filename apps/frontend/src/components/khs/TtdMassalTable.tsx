import { For, Show } from 'solid-js';
import type { KhsSignStatusItem } from '../../controllers/documentSignatureController';
import { fmtWaktu } from '../../utils/format';

interface TtdMassalTableProps {
  rows: KhsSignStatusItem[];
  loading: boolean;
  error: string | null;
  periodeId: string;
  showProdiColumn?: boolean;
  isRowChecked: (id: number) => boolean;
  onToggleRow: (row: KhsSignStatusItem) => void;
}

function SkeletonRows(props: { cols: number }) {
  return (
    <>
      <For each={Array.from({ length: 5 }, (_, i) => i)}>
        {() => (
          <tr class="opacity-70">
            <For each={Array.from({ length: props.cols }, (_, j) => j)}>
              {() => (
                <td class="p-3">
                  <div class="h-4 w-24 rounded bg-secondary-100 dark:bg-secondary-800 animate-pulse" />
                </td>
              )}
            </For>
          </tr>
        )}
      </For>
    </>
  );
}

/**
 * Tabel daftar status approval 2 tahap & TTE untuk tab Approval & TTE KHS.
 * `<thead>` selalu ter-mount agar input pencarian di luar tabel tidak kehilangan fokus.
 */
export function TtdMassalTable(props: TtdMassalTableProps) {
  const totalCols = () => (props.showProdiColumn ? 7 : 6);

  return (
    <div class="min-h-[240px] w-full overflow-x-auto">
      <table class="w-full text-left text-caption border-collapse">
        <thead>
          <tr class="border-b border-secondary-100 bg-secondary-50/50 text-secondary-400 uppercase tracking-wider font-bold dark:border-secondary-800 dark:bg-secondary-800 dark:text-secondary-200">
            <th class="p-3 w-10" />
            <th class="p-3">NIM</th>
            <th class="p-3">Nama Mahasiswa</th>
            <Show when={props.showProdiColumn}>
              <th class="p-3">Program Studi</th>
            </Show>
            <th class="p-3">Tahap 1: Kaprodi</th>
            <th class="p-3">Tahap 2: Wadir I & TTE</th>
            <th class="p-3 text-center">Dokumen</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-secondary-50 text-secondary-600 dark:text-secondary-200 font-medium">
          <Show
            when={!props.error}
            fallback={
              <tr>
                <td colspan={totalCols()} class="p-4 text-center text-rose-600 font-bold">
                  {props.error}
                </td>
              </tr>
            }
          >
            <Show when={!props.loading || props.rows.length > 0} fallback={<SkeletonRows cols={totalCols()} />}>
              <Show
                when={props.rows.length > 0}
                fallback={
                  <tr>
                    <td colspan={totalCols()} class="p-4 text-center text-secondary-400 italic">
                      Tidak ada mahasiswa ditemukan pada filter ini.
                    </td>
                  </tr>
                }
              >
                <For each={props.rows}>
                  {(row) => {
                    const toggle = () => props.onToggleRow(row);
                    return (
                      <tr
                        class="cursor-pointer transition-colors hover:bg-secondary-50/50 dark:hover:bg-secondary-800/20"
                        onClick={toggle}
                      >
                        <td class="p-3" onClick={(e) => e.stopPropagation()}>
                          <input
                            type="checkbox"
                            checked={props.isRowChecked(row.mahasiswaId)}
                            onChange={toggle}
                            class="rounded border-secondary-300 text-action focus:ring-action-focus h-4 w-4 cursor-pointer dark:border-secondary-700"
                          />
                        </td>
                        <td class="p-3 whitespace-nowrap font-mono">{row.nim}</td>
                        <td class="p-3 font-bold text-secondary-800 dark:text-white">{row.nama}</td>
                        <Show when={props.showProdiColumn}>
                          <td class="p-3 text-secondary-500 dark:text-secondary-300">{row.prodiNama}</td>
                        </Show>
                        <td class="p-3">
                          <Show
                            when={row.kaprodiApprovedAt}
                            fallback={
                              <span class="inline-block px-2 py-0.5 rounded-full text-fine font-bold bg-secondary-100 text-secondary-600 border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700 dark:text-secondary-300">
                                Belum Disetujui
                              </span>
                            }
                          >
                            <span class="flex flex-col gap-0.5">
                              <span class="inline-block w-fit px-2 py-0.5 rounded-full text-fine font-bold bg-blue-50 text-action border border-blue-200 dark:bg-blue-950/40 dark:border-blue-800 dark:text-action-ondark">
                                ✓ Disetujui Kaprodi
                              </span>
                              <span class="text-fine text-secondary-400 dark:text-secondary-300">
                                {row.kaprodiNama || 'Kaprodi'}
                                {row.kaprodiApprovedAt ? ` · ${fmtWaktu(row.kaprodiApprovedAt)}` : ''}
                              </span>
                            </span>
                          </Show>
                        </td>
                        <td class="p-3">
                          <Show
                            when={row.approvalStatus === 'DISAHKAN' && row.signed}
                            fallback={
                              <Show
                                when={row.approvalStatus === 'MENUNGGU_WADIR1'}
                                fallback={
                                  <Show
                                    when={row.approvalStatus === 'DICABUT'}
                                    fallback={
                                      <span class="inline-block px-2 py-0.5 rounded-full text-fine font-bold bg-secondary-100 text-secondary-500 border border-secondary-200 dark:bg-secondary-800 dark:border-secondary-700 dark:text-secondary-300">
                                        Menunggu Tahap 1
                                      </span>
                                    }
                                  >
                                    <span class="inline-block px-2 py-0.5 rounded-full text-fine font-bold bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-300">
                                      Dicabut (REVOKED)
                                    </span>
                                  </Show>
                                }
                              >
                                <span class="inline-block px-2 py-0.5 rounded-full text-fine font-bold bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-300">
                                  Menunggu Wadir I
                                </span>
                              </Show>
                            }
                          >
                            <span class="flex flex-col gap-0.5">
                              <span class="inline-block w-fit px-2 py-0.5 rounded-full text-fine font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300">
                                ✓ Disahkan & TTE Aktif
                              </span>
                              <span class="text-fine text-secondary-400 dark:text-secondary-300">
                                {row.wadir1Nama || row.signerNama || 'Wadir I'}
                                {row.signedAt ? ` · ${fmtWaktu(row.signedAt)}` : ''}
                              </span>
                            </span>
                          </Show>
                        </td>
                        <td class="p-3 text-center" onClick={(e) => e.stopPropagation()}>
                          <div class="flex items-center justify-center gap-1.5">
                            <a
                              href={`/khs/cetak/${row.mahasiswaId}/${props.periodeId}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              class="px-3 py-1.5 border border-action text-action font-bold rounded-full text-caption hover:bg-action-50 active:scale-95 transition-all dark:border-brand-400 dark:text-brand-400"
                            >
                              Cetak
                            </a>
                            <Show when={row.approvalStatus === 'DISAHKAN' && row.verifyUuid}>
                              <a
                                href={`/v/${row.verifyUuid}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold rounded-full text-caption hover:bg-emerald-100 active:scale-95 transition-all dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300"
                              >
                                Lacak
                              </a>
                            </Show>
                          </div>
                        </td>
                      </tr>
                    );
                  }}
                </For>
              </Show>
            </Show>
          </Show>
        </tbody>
      </table>
    </div>
  );
}
