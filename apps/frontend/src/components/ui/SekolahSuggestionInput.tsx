import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';
import { admisiController } from '../../controllers/admisiController';

export interface SekolahItem {
  npsn: string;
  nama: string;
  bentuk: string;
  status: 'Negeri' | 'Swasta';
  alamat?: string;
  kecamatan?: string;
  kabupatenKota: string;
  provinsi: string;
}

interface SekolahSuggestionInputProps {
  label: string;
  placeholder?: string;
  required?: boolean;
  value: string;
  npsnValue?: string;
  onInput: (val: string) => void;
  onSelectSchool?: (school: SekolahItem) => void;
}

export function SekolahSuggestionInput(props: SekolahSuggestionInputProps) {
  const [query, setQuery] = createSignal('');
  const [options, setOptions] = createSignal<SekolahItem[]>([]);
  const [isOpen, setIsOpen] = createSignal(false);
  const [loading, setLoading] = createSignal(false);
  const [highlightedIndex, setHighlightedIndex] = createSignal(-1);

  let containerRef: HTMLDivElement | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

  createEffect(() => {
    setQuery(props.value || '');
  });

  const fetchSuggestions = (search: string) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    if (!search || search.trim().length < 2) {
      setOptions([]);
      setIsOpen(false);
      return;
    }

    setLoading(true);
    debounceTimer = setTimeout(async () => {
      try {
        const res = await admisiController.searchSekolah(search.trim());
        const list = res.data || [];
        setOptions(list);
        setIsOpen(list.length > 0);
        setHighlightedIndex(-1);
      } catch {
        setOptions([]);
      } finally {
        setLoading(false);
      }
    }, 250);
  };

  const handleInput = (val: string) => {
    setQuery(val);
    props.onInput(val);
    fetchSuggestions(val);
  };

  const handleSelect = (item: SekolahItem) => {
    setQuery(item.nama);
    props.onInput(item.nama);
    if (props.onSelectSchool) {
      props.onSelectSchool(item);
    }
    setIsOpen(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!isOpen() || options().length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < options().length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : options().length - 1));
    } else if (e.key === 'Enter') {
      if (highlightedIndex() >= 0 && highlightedIndex() < options().length) {
        e.preventDefault();
        handleSelect(options()[highlightedIndex()]);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const handleClickOutside = (e: MouseEvent) => {
    if (containerRef && !containerRef.contains(e.target as Node)) {
      setIsOpen(false);
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('click', handleClickOutside);
    onCleanup(() => {
      window.removeEventListener('click', handleClickOutside);
      if (debounceTimer) clearTimeout(debounceTimer);
    });
  }

  return (
    <div ref={containerRef} class="relative w-full">
      <Show when={props.label}>
        <div class="flex items-center justify-between mb-1.5">
          <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 uppercase tracking-wider">
            {props.label}
          </label>
          <Show when={props.npsnValue}>
            <span class="text-[11px] font-mono text-secondary-500 bg-secondary-100 dark:bg-secondary-800 px-2 py-0.5 rounded">
              NPSN: {props.npsnValue}
            </span>
          </Show>
        </div>
      </Show>

      <div class="relative">
        <input
          type="text"
          required={props.required}
          placeholder={props.placeholder || 'Ketik nama sekolah atau NPSN...'}
          value={query()}
          onInput={(e) => handleInput(e.currentTarget.value)}
          onFocus={() => {
            if (options().length > 0) setIsOpen(true);
            else if (query().length >= 2) fetchSuggestions(query());
          }}
          onKeyDown={handleKeyDown}
          class="w-full px-3.5 py-2.5 pr-10 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm text-ink dark:text-white placeholder:text-secondary-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all shadow-sm"
        />

        <div class="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 pointer-events-none text-secondary-400">
          <Show when={loading()}>
            <svg class="animate-spin h-4 w-4 text-primary" viewBox="0 0 24 24">
              <title>Memuat saran...</title>
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4" fill="none" />
              <path
                class="opacity-75"
                fill="currentColor"
                d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"
              />
            </svg>
          </Show>
          <Show when={!loading()}>
            <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <title>Cari sekolah</title>
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                stroke-width="2"
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </Show>
        </div>
      </div>

      <Show when={isOpen() && options().length > 0}>
        <div class="absolute z-50 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-xl shadow-xl divide-y divide-secondary-100 dark:divide-secondary-700/60">
          <div class="px-3 py-1.5 bg-secondary-50/80 dark:bg-secondary-800/80 text-[11px] font-medium text-secondary-500 border-b border-secondary-100 dark:border-secondary-700 flex justify-between items-center">
            <span>Saran Sekolah Kemendikbud & Dapodik</span>
            <span class="text-[10px]">Pilih untuk auto-fill lokasi & NPSN</span>
          </div>

          <For each={options()}>
            {(item, idx) => {
              const isSelected = () => idx() === highlightedIndex();
              return (
                <button
                  type="button"
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setHighlightedIndex(idx())}
                  class={`w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer flex flex-col gap-0.5 ${
                    isSelected()
                      ? 'bg-primary-50 dark:bg-primary-950/40 text-primary-900 dark:text-primary-100'
                      : 'hover:bg-secondary-50 dark:hover:bg-secondary-700/40 text-ink dark:text-white'
                  }`}
                >
                  <div class="flex items-center justify-between gap-2">
                    <span class="font-semibold text-xs md:text-sm leading-tight text-ink dark:text-white">
                      {item.nama}
                    </span>
                    <div class="flex items-center gap-1 shrink-0">
                      <span class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-300">
                        {item.bentuk}
                      </span>
                      <Show when={item.npsn}>
                        <span class="text-[10px] font-mono px-1.5 py-0.5 rounded bg-secondary-100 dark:bg-secondary-700 text-secondary-700 dark:text-secondary-300">
                          NPSN: {item.npsn}
                        </span>
                      </Show>
                    </div>
                  </div>
                  <div class="text-[11px] text-secondary-500 dark:text-secondary-400 truncate">
                    {item.alamat ? `${item.alamat}, ` : ''}
                    {item.kecamatan ? `${item.kecamatan}, ` : ''}
                    {item.kabupatenKota} • {item.provinsi}
                  </div>
                </button>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}
