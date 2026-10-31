import { createSignal, For, onCleanup, onMount, Show } from 'solid-js';
import { admisiController } from '../../controllers/admisiController';

export interface WilayahOption {
  label: string;
  value: string;
  sublabel?: string;
  postalCode?: string;
  provinceName?: string;
}

interface WilayahSuggestionInputProps {
  label: string;
  value?: string;
  placeholder?: string;
  required?: boolean;
  type?: 'provinsi' | 'kabupaten' | 'kecamatan' | 'kelurahan';
  /**
   * Filter konteks hirarki:
   * untuk 'kecamatan' butuh parent 'kabupaten'
   * untuk 'kelurahan' butuh parent 'kabupaten' & 'kecamatan'
   */
  kabupaten?: string;
  kecamatan?: string;
  provinsiId?: string;
  onInput: (val: string) => void;
  onSelectOption?: (item: WilayahOption) => void;
  class?: string;
}

export function WilayahSuggestionInput(props: WilayahSuggestionInputProps) {
  const [isOpen, setIsOpen] = createSignal(false);
  const [options, setOptions] = createSignal<WilayahOption[]>([]);
  const [loading, setLoading] = createSignal(false);
  const [highlightIndex, setHighlightIndex] = createSignal(0);
  let containerRef: HTMLDivElement | undefined;
  let inputRef: HTMLInputElement | undefined;
  let debounceTimer: ReturnType<typeof setTimeout> | undefined;

  const fetchSuggestions = async (keyword: string) => {
    setLoading(true);
    try {
      const mode = props.type || 'kabupaten';

      if (mode === 'provinsi') {
        const res = await admisiController.getWilayahProvinces();
        const kw = keyword.trim().toUpperCase();
        const filtered = (res.data || [])
          .filter((p) => !kw || p.name.includes(kw))
          .map((p) => ({
            label: p.name,
            value: p.name,
          }));
        setOptions(filtered.slice(0, 30));
      } else if (mode === 'kabupaten') {
        const res = await admisiController.getWilayahRegencies(keyword, props.provinsiId);
        const mapped = (res.data || []).map((r) => ({
          label: r.name,
          value: r.name,
          sublabel: r.provinceName,
          provinceName: r.provinceName,
        }));
        setOptions(mapped.slice(0, 30));
      } else if (mode === 'kecamatan') {
        const kab = props.kabupaten || '';
        const res = await admisiController.getWilayahDistricts(kab);
        const kw = keyword.trim().toUpperCase();
        const filtered = (res.data || [])
          .filter((d) => !kw || d.name.includes(kw))
          .map((d) => ({
            label: d.name,
            value: d.name,
            sublabel: kab ? `Kab/Kota: ${kab}` : undefined,
          }));
        setOptions(filtered.slice(0, 30));
      } else if (mode === 'kelurahan') {
        const kab = props.kabupaten || '';
        const kec = props.kecamatan || '';
        const res = await admisiController.getWilayahVillages(kab, kec);
        const kw = keyword.trim().toUpperCase();
        const filtered = (res.data || [])
          .filter((v) => !kw || v.name.includes(kw))
          .map((v) => ({
            label: v.name,
            value: v.name,
            sublabel: v.postalCode ? `Kode Pos: ${v.postalCode}` : undefined,
            postalCode: v.postalCode,
          }));
        setOptions(filtered.slice(0, 30));
      }
    } catch {
      setOptions([]);
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e: InputEvent & { currentTarget: HTMLInputElement }) => {
    const val = e.currentTarget.value;
    props.onInput(val);
    setIsOpen(true);
    setHighlightIndex(0);

    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      fetchSuggestions(val);
    }, 250);
  };

  const handleFocus = () => {
    setIsOpen(true);
    fetchSuggestions(props.value || '');
  };

  const handleSelect = (item: WilayahOption) => {
    props.onInput(item.value);
    props.onSelectOption?.(item);
    setIsOpen(false);
  };

  const handleClickOutside = (e: MouseEvent) => {
    if (containerRef && !containerRef.contains(e.target as Node)) {
      setIsOpen(false);
    }
  };

  onMount(() => {
    document.addEventListener('click', handleClickOutside);
    onCleanup(() => {
      document.removeEventListener('click', handleClickOutside);
      clearTimeout(debounceTimer);
    });
  });

  const handleKeyDown = (e: KeyboardEvent) => {
    const opts = options();
    if (!isOpen()) {
      if (e.key === 'ArrowDown' || e.key === 'Enter') {
        e.preventDefault();
        setIsOpen(true);
        fetchSuggestions(props.value || '');
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev < opts.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightIndex((prev) => (prev > 0 ? prev - 1 : opts.length - 1));
    } else if (e.key === 'Enter') {
      if (opts[highlightIndex()]) {
        e.preventDefault();
        handleSelect(opts[highlightIndex()]);
      }
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} class={`relative ${props.class || ''}`}>
      <label class="text-xs font-semibold text-secondary-600 dark:text-secondary-400 block mb-1.5 uppercase tracking-wider">
        {props.label}
        {props.required && <span class="text-red-500 ml-0.5">*</span>}
      </label>

      <div class="relative">
        <input
          ref={inputRef}
          type="text"
          value={props.value || ''}
          placeholder={props.placeholder || 'Ketik untuk mencari...'}
          required={props.required}
          onInput={handleInputChange}
          onFocus={handleFocus}
          onKeyDown={handleKeyDown}
          class="w-full px-3.5 py-2.5 border border-secondary-300 dark:border-secondary-600 rounded-xl bg-white dark:bg-secondary-800 text-sm text-secondary-900 dark:text-white placeholder-secondary-400 focus:outline-none focus:ring-2 focus:ring-action focus:border-transparent transition-all pr-8"
        />

        <Show when={loading()}>
          <div class="absolute right-2.5 top-1/2 -translate-y-1/2">
            <div class="w-4 h-4 border-2 border-action border-t-transparent rounded-full animate-spin"></div>
          </div>
        </Show>
      </div>

      <Show when={isOpen() && (options().length > 0 || loading())}>
        <div class="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto bg-white dark:bg-secondary-800 border border-secondary-200 dark:border-secondary-700 rounded-xl shadow-lg py-1.5 text-sm">
          <Show when={loading() && options().length === 0}>
            <div class="px-3.5 py-2 text-xs text-secondary-400">Memuat data wilayah resmi...</div>
          </Show>

          <For each={options()}>
            {(item, idx) => (
              <button
                type="button"
                onClick={() => handleSelect(item)}
                class={`w-full text-left px-3.5 py-2 flex flex-col transition-colors ${
                  highlightIndex() === idx()
                    ? 'bg-action-50 dark:bg-action/20 text-action-dark dark:text-action-ondark'
                    : 'hover:bg-secondary-50 dark:hover:bg-secondary-700/50 text-secondary-800 dark:text-secondary-200'
                }`}
              >
                <span class="font-medium">{item.label}</span>
                <Show when={item.sublabel}>
                  <span class="text-2xs text-secondary-500 dark:text-secondary-400 mt-0.5">{item.sublabel}</span>
                </Show>
              </button>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

