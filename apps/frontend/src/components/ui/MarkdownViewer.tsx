import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import '../../utils/cbtMathScale';
import { marked } from 'marked';
import { createEffect, createMemo, createSignal, onCleanup, Show } from 'solid-js';
import { Portal } from 'solid-js/web';
import { getAbsoluteStorageUrl } from '../../utils/api';

export interface MarkdownViewerProps {
  content?: string | null;
  class?: string;
  imagePreset?: 'default' | 'question' | 'option';
  enableZoom?: boolean;
}

export function stripMarkdown(markdown?: string | null): string {
  if (!markdown) return '';
  return markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*[-*]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[^*])\*([^*]+)\*/g, '$1$2')
    .replace(/(^|[^_])_([^_]+)_/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\$\$[\s\S]*?\$\$/g, '[Persamaan]')
    .replace(/\\\[[\s\S]*?\\\]/g, '[Persamaan]')
    .replace(/\$([^\$\n]+)\$/g, '$1')
    .replace(/\\\(([^\n]+)\\\)/g, '$1')
    .replace(/\n+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function renderMarkdown(markdown: string): string {
  try {
    if (!markdown) return '';

    const mathPlaceholders: Record<string, string> = {};
    let idx = 0;

    // 1. Ekstrak code blocks agar tidak tertukar dengan simbol rumus
    const codePlaceholders: Record<string, string> = {};
    let processed = markdown.replace(/(```[\s\S]*?```|`[^`\n]+`)/g, (match) => {
      const codeKey = `%%%CODE_BLOCK_${idx++}%%%`;
      codePlaceholders[codeKey] = match;
      return codeKey;
    });

    // 2. Ekstrak display math ($$ ... $$ atau \[ ... \])
    processed = processed.replace(/\$\$([\s\S]+?)\$\$/g, (_, math) => {
      const key = `%%%KATEX_BLOCK_${idx++}%%%`;
      try {
        mathPlaceholders[key] = katex.renderToString(math.trim(), { displayMode: true, throwOnError: false });
      } catch {
        mathPlaceholders[key] = `$$${math}$$`;
      }
      return key;
    });
    processed = processed.replace(/\\\[([\s\S]+?)\\\]/g, (_, math) => {
      const key = `%%%KATEX_BLOCK_${idx++}%%%`;
      try {
        mathPlaceholders[key] = katex.renderToString(math.trim(), { displayMode: true, throwOnError: false });
      } catch {
        mathPlaceholders[key] = `\\[${math}\\]`;
      }
      return key;
    });

    // 3. Ekstrak inline math ($ ... $ atau \( ... \))
    processed = processed.replace(/(?<!\\)\$([^\$\n]+?)\$/g, (_, math) => {
      const key = `%%%KATEX_INLINE_${idx++}%%%`;
      try {
        mathPlaceholders[key] = katex.renderToString(math.trim(), { displayMode: false, throwOnError: false });
      } catch {
        mathPlaceholders[key] = `$${math}$`;
      }
      return key;
    });
    processed = processed.replace(/\\\(([^\n]+?)\\\)/g, (_, math) => {
      const key = `%%%KATEX_INLINE_${idx++}%%%`;
      try {
        mathPlaceholders[key] = katex.renderToString(math.trim(), { displayMode: false, throwOnError: false });
      } catch {
        mathPlaceholders[key] = `\\(${math}\\)`;
      }
      return key;
    });

    // 4. Kembalikan code blocks
    for (const [codeKey, codeContent] of Object.entries(codePlaceholders)) {
      processed = processed.replace(codeKey, codeContent);
    }

    // 5. Parse Markdown dengan Marked
    let parsed = marked.parse(processed, {
      async: false,
      gfm: true,
      breaks: true,
    }) as string;

    // 6. Masukkan kembali KaTeX HTML
    for (const [key, rendered] of Object.entries(mathPlaceholders)) {
      parsed = parsed.replace(key, rendered);
    }

    return DOMPurify.sanitize(parsed, {
      ADD_TAGS: ['semantics', 'annotation', 'annotation-xml'],
      ADD_ATTR: ['target', 'rel'],
    }).replace(
      /(src|href)="(\/storage\/[^"]+)"/g,
      (_match, attr: string, path: string) => `${attr}="${getAbsoluteStorageUrl(path)}"`,
    );
  } catch {
    return markdown;
  }
}

export function MarkdownViewer(props: MarkdownViewerProps) {
  const [zoomImage, setZoomImage] = createSignal<{ src: string; alt?: string } | null>(null);
  const [isInFullscreen, setIsInFullscreen] = createSignal(false);

  const renderedHtml = createMemo(() => {
    const raw = props.content || '';
    if (!raw.trim()) return '';
    return renderMarkdown(raw);
  });

  const isZoomEnabled = () => props.enableZoom !== false;

  const imagePresetClasses = createMemo(() => {
    const preset = props.imagePreset || 'default';
    if (preset === 'question') {
      return '[&_img]:max-w-[min(100%,560px)] [&_img]:w-auto [&_img]:h-auto [&_img]:max-h-[420px] [&_img]:object-contain';
    }
    if (preset === 'option') {
      return '[&_img]:max-w-[min(100%,340px)] [&_img]:w-auto [&_img]:h-auto [&_img]:max-h-[260px] [&_img]:object-contain';
    }
    return '[&_img]:max-w-full [&_img]:w-auto [&_img]:h-auto [&_img]:max-h-[360px] [&_img]:object-contain';
  });

  const zoomInteractiveClasses = createMemo(() => {
    return isZoomEnabled()
      ? '[&_img]:cursor-zoom-in [&_img]:transition-all hover:[&_img]:opacity-90 active:[&_img]:scale-[0.99]'
      : '';
  });

  const closeZoom = (e?: MouseEvent) => {
    e?.stopPropagation();
    setZoomImage(null);
  };

  const handleViewerClick = (e: MouseEvent) => {
    if (!isZoomEnabled()) return;
    const target = e.target as HTMLElement | null;
    if (target && target.tagName === 'IMG') {
      const img = target as HTMLImageElement;
      const src = img.currentSrc || img.src;
      if (src) {
        e.preventDefault();
        e.stopPropagation();
        setIsInFullscreen(typeof document !== 'undefined' && Boolean(document.fullscreenElement));
        setZoomImage({ src, alt: img.alt || 'Gambar Pratinjau' });
      }
    }
  };

  createEffect(() => {
    void props.content;
    void isZoomEnabled();
    setZoomImage(null);
  });

  createEffect(() => {
    if (!zoomImage()) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        setZoomImage(null);
      }
    };
    const handleFullscreenChange = () => {
      setIsInFullscreen(Boolean(document.fullscreenElement));
    };
    window.addEventListener('keydown', handleKeyDown, true);
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    onCleanup(() => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    });
  });

  return (
    <>
      <div
        class={`markdown-content markdown-viewer prose dark:prose-invert max-w-none text-secondary-800 dark:text-secondary-100 text-[15px] leading-relaxed break-words [&_img]:rounded-lg [&_img]:my-1.5 [&_img]:border [&_img]:border-secondary-200/60 dark:[&_img]:border-secondary-700/60 ${imagePresetClasses()} ${zoomInteractiveClasses()} ${props.class || ''}`}
        innerHTML={renderedHtml()}
        onClick={handleViewerClick}
      />

      <Show when={zoomImage()}>
        {(activeImg) => (
          <Portal>
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Pratinjau gambar diperbesar"
              class="fixed inset-0 z-[90] flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-fade-in print:hidden"
              onClick={closeZoom}
            >
              <div
                class="relative max-w-5xl max-h-[92vh] min-w-[200px] flex flex-col items-center justify-center"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  aria-label="Tutup pratinjau gambar"
                  class="self-end mb-2.5 flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-white/20 hover:bg-white/30 active:scale-95 text-white text-xs font-semibold backdrop-blur-md transition cursor-pointer"
                  onClick={closeZoom}
                >
                  <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                  <span>{isInFullscreen() ? 'Tutup' : 'Tutup (Esc)'}</span>
                </button>
                <img
                  src={activeImg().src}
                  alt={activeImg().alt || 'Gambar'}
                  class="max-w-full max-h-[78vh] w-auto h-auto object-contain rounded-xl shadow-2xl border border-white/20 bg-white"
                />
                <Show when={activeImg().alt && activeImg().alt !== 'Gambar' && activeImg().alt !== 'Gambar Pratinjau'}>
                  <p class="mt-2.5 text-center text-xs text-white/80 max-w-xl truncate">{activeImg().alt}</p>
                </Show>
              </div>
            </div>
          </Portal>
        )}
      </Show>
    </>
  );
}
