import { Index, Show } from 'solid-js';
import type { MetodeAgregasiKomponen, SubKomponenNilai } from '../../controllers/khsController';
import SubKomponenEditor from '../SubKomponenEditor';

interface EditableComponent {
  id?: number;
  name: string;
  bobot: number;
  metodeAgregasi: MetodeAgregasiKomponen;
}

interface KomposisiBobotPanelProps {
  editableComponents: EditableComponent[];
  komponenIdAt: (idx: number) => number | undefined;
  expandedKomponenId: number | null;
  expandedSubs: SubKomponenNilai[];
  isLocked: boolean;
  rencanaEvalsCount: number;
  totalBobot: number;
  onToggleExpand: (id: number) => void;
  onUpdateField: (index: number, field: 'name' | 'bobot', value: string | number) => void;
  onUpdateAggregation: (index: number, mode: MetodeAgregasiKomponen) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
  onSave: () => void;
  onImportFromRps: () => void;
  onSaveSub: (komponenId: number, list: Array<{ id?: number; nama: string; bobot: number }>) => Promise<void>;
}

export default function KomposisiBobotPanel(props: KomposisiBobotPanelProps) {
  return (
    <div class="flex flex-col gap-3">
      {/* We use Index instead of For to preserve focus when elements update */}
      <Index each={props.editableComponents}>
        {(comp, idx) => {
          const komponenId = () => props.komponenIdAt(idx);
          const isExpanded = () => komponenId() !== undefined && props.expandedKomponenId === komponenId();
          return (
            <div class="flex flex-col gap-1 border-b pb-2">
              <div class="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Nama Komponen"
                  value={comp().name}
                  disabled={props.isLocked}
                  onInput={(e) => props.onUpdateField(idx, 'name', e.currentTarget.value)}
                  class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-xs flex-1 focus:outline-none disabled:bg-secondary-50 disabled:text-secondary-400 text-secondary-900 dark:border-secondary-700 dark:text-white"
                />
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  placeholder="Bobot"
                  value={comp().bobot}
                  disabled={props.isLocked}
                  onInput={(e) => props.onUpdateField(idx, 'bobot', e.currentTarget.value)}
                  class="border border-secondary-200 rounded-lg px-2.5 py-1.5 text-xs w-16 focus:outline-none disabled:bg-secondary-50 disabled:text-secondary-400 text-secondary-900 text-center dark:border-secondary-700 dark:text-white"
                />
                <span class="text-xs text-secondary-400 font-bold">%</span>
                <Show when={komponenId() !== undefined}>
                  <button
                    type="button"
                    title="Breakdown sub-komponen"
                    onClick={() => props.onToggleExpand(komponenId() as number)}
                    class={`text-xs p-1 rounded ${isExpanded() ? 'text-action' : 'text-secondary-400 hover:text-action'}`}
                  >
                    [S]
                  </button>
                </Show>
                <Show when={!props.isLocked}>
                  <button onClick={() => props.onRemove(idx)} class="text-rose-500 hover:text-rose-700 text-xs p-1">
                    ×
                  </button>
                </Show>
              </div>
              <Show when={komponenId() !== undefined}>
                <div class="flex flex-wrap items-center gap-2 pl-0.5">
                  <span class="text-[10px] font-bold uppercase tracking-wider text-secondary-400">Agregasi Sub</span>
                  <div class="flex items-center gap-0.5 bg-secondary-100 dark:bg-secondary-700/60 p-0.5 rounded-full">
                    <button
                      type="button"
                      disabled={props.isLocked}
                      aria-pressed={comp().metodeAgregasi === 'BOBOT'}
                      onClick={() => props.onUpdateAggregation(idx, 'BOBOT')}
                      class={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all active:scale-95 disabled:opacity-50 ${
                        comp().metodeAgregasi === 'BOBOT'
                          ? 'bg-white text-action shadow-sm dark:bg-secondary-900 dark:text-action-ondark'
                          : 'text-secondary-500 hover:text-secondary-800 dark:text-secondary-300'
                      }`}
                      title="Nilai komponen = rata-rata berbobot seluruh sub-komponen"
                    >
                      Bobot
                    </button>
                    <button
                      type="button"
                      disabled={props.isLocked}
                      aria-pressed={comp().metodeAgregasi === 'TERTINGGI'}
                      onClick={() => props.onUpdateAggregation(idx, 'TERTINGGI')}
                      class={`px-2.5 py-1 rounded-full text-[10px] font-semibold transition-all active:scale-95 disabled:opacity-50 ${
                        comp().metodeAgregasi === 'TERTINGGI'
                          ? 'bg-white text-action shadow-sm dark:bg-secondary-900 dark:text-action-ondark'
                          : 'text-secondary-500 hover:text-secondary-800 dark:text-secondary-300'
                      }`}
                      title="Nilai komponen = nilai sub-komponen tertinggi (cocok untuk remedial)"
                    >
                      Nilai Tertinggi
                    </button>
                  </div>
                  <Show when={comp().metodeAgregasi === 'TERTINGGI'}>
                    <span class="text-[10px] font-medium text-secondary-500 dark:text-secondary-400">
                      Nilai diambil dari sub tertinggi, bobot sub diabaikan.
                    </span>
                  </Show>
                </div>
              </Show>
              <Show when={isExpanded()}>
                <SubKomponenEditor
                  komponenId={komponenId() as number}
                  disabled={props.isLocked}
                  metodeAgregasi={comp().metodeAgregasi}
                  subs={props.expandedSubs}
                  onSave={props.onSaveSub}
                />
              </Show>
            </div>
          );
        }}
      </Index>

      <div class="flex justify-between items-center mt-2">
        <Show
          when={!props.isLocked}
          fallback={<span class="text-xs text-secondary-400 font-medium">Pengaturan komponen dinonaktifkan.</span>}
        >
          <div class="flex flex-col gap-2 align-start">
            <button
              onClick={props.onAdd}
              class="text-action hover:text-action font-bold text-xs flex items-center gap-1 text-left"
            >
              + Tambah Komponen
            </button>
            <Show when={props.rencanaEvalsCount > 0}>
              <button
                onClick={props.onImportFromRps}
                class="text-action hover:text-action font-bold text-xs flex items-center gap-1 text-left"
              >
                Ambil Komposisi dari RPS
              </button>
            </Show>
          </div>
        </Show>
        <span class="text-xs font-bold text-secondary-600">Total: {props.totalBobot}%</span>
      </div>

      <Show when={!props.isLocked}>
        <button
          onClick={props.onSave}
          class="mt-4 px-4 py-2 bg-action text-white font-bold rounded-xl text-xs hover:bg-action-dark active:scale-95 transition-all shadow-accent-100 dark:bg-action-dark dark:hover:bg-action"
        >
          Simpan Bobot Komponen
        </button>
      </Show>
    </div>
  );
}
