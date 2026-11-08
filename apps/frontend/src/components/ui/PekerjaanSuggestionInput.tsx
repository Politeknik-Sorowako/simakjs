import { createEffect, createSignal, For, onCleanup, Show } from 'solid-js';

export const STANDAR_PEKERJAAN_OPTIONS = [
  'Tidak Bekerja / Wafat',
  'Ibu Rumah Tangga',
  'PNS / ASN / TNI / POLRI',
  'Karyawan BUMN / BUMD',
  'Karyawan Swasta',
  'Karyawan Kontrak / Honorer',
  'Wiraswasta / Pedagang',
  'Petani / Pekebun',
  'Nelayan',
  'Buruh Harian / Pekerja Lepas',
  'Pensiunan',
  'Dokter / Bidan / Tenaga Medis',
  'Guru / Dosen / Tenaga Pendidik',
  'Sopir / Pengemudi',
  'Lainnya',
] as const;

interface PekerjaanSuggestionInputProps {
  label: string;
  placeholder?: string;
  required?: boolean;
  value: string;
  onInput: (val: string) => void;
  onSelect?: (val: string) => void;
}

export function PekerjaanSuggestionInput(props: PekerjaanSuggestionInputProps) {
  const [query, setQuery] = createSignal('');
  const [isOpen, setIsOpen] = createSignal(false);
  const [highlightedIndex, setHighlightedIndex] = createSignal(-1);

  let containerRef: HTMLDivElement | undefined;

  createEffect(() => {
    setQuery(props.value || '');
  });

  const filteredOptions = () => {
    const q = query().trim().toLowerCase();
    if (!q) return [...STANDAR_PEKERJAAN_OPTIONS];
    return STANDAR_PEKERJAAN_OPTIONS.filter((opt) => opt.toLowerCase().includes(q));
  };

  const handleInput = (val: string) => {
    setQuery(val);
    props.onInput(val);
    setIsOpen(true);
    setHighlightedIndex(-1);
  };

  const handleSelect = (item: string) => {
    setQuery(item);
    props.onInput(item);
    if (props.onSelect) {
      props.onSelect(item);
    }
    setIsOpen(false);
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    const opts = filteredOptions();
    if (!isOpen() || opts.length === 0) {
      if (e.key === 'ArrowDown') {
        setIsOpen(true);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev < opts.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev > 0 ? prev - 1 : opts.length - 1));
    } else if (e.key === 'Enter') {
      if (highlightedIndex() >= 0 && highlightedIndex() < opts.length) {
        e.preventDefault();
        handleSelect(opts[highlightedIndex()]);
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
    });
  }

  return (
    <div ref={containerRef} class="relative w-full">
      <Show when={props.label}>
        <div class="flex items-center justify-between mb-1.5">
          <label class="block text-xs font-semibold text-secondary-600 dark:text-secondary-400 uppercase tracking-wider">
            {props.label}
          </label>
        </div>
      </Show>

      <div class="relative">
        <input
          type="text"
          required={props.required}
          placeholder={props.placeholder || 'Pilih atau ketik pekerjaan...'}
          value={query()}
          onInput={(e) => handleInput(e.currentTarget.value)}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          class="w-full px-3.5 py-2.5 pr-10 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm text-ink dark:text-white placeholder:text-secondary-400 focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all shadow-sm"
        />

        <button
          type="button"
          tabIndex={-1}
          onClick={() => setIsOpen(!isOpen())}
          class="absolute right-3 top-1/2 -translate-y-1/2 text-secondary-400 hover:text-secondary-600 transition-colors cursor-pointer"
        >
          <svg class="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <title>Pilihan pekerjaan</title>
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      </div>

      <Show when={isOpen() && filteredOptions().length > 0}>
        <div class="absolute z-50 left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-xl shadow-xl divide-y divide-secondary-100 dark:divide-secondary-700/60">
          <For each={filteredOptions()}>
            {(item, idx) => {
              const isSelected = () => idx() === highlightedIndex() || item === query();
              return (
                <button
                  type="button"
                  onClick={() => handleSelect(item)}
                  onMouseEnter={() => setHighlightedIndex(idx())}
                  class={`w-full text-left px-3.5 py-2 transition-colors cursor-pointer flex items-center justify-between text-xs md:text-sm ${
                    isSelected()
                      ? 'bg-primary-50 dark:bg-primary-950/40 text-primary-900 dark:text-primary-100 font-semibold'
                      : 'hover:bg-secondary-50 dark:hover:bg-secondary-700/40 text-ink dark:text-white'
                  }`}
                >
                  <span>{item}</span>
                  <Show when={item === 'Tidak Bekerja / Wafat'}>
                    <span class="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                      Khusus
                    </span>
                  </Show>
                </button>
              );
            }}
          </For>
        </div>
      </Show>
    </div>
  );
}
