import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import '../../utils/cbtMathScale';
import { marked } from 'marked';
import { createMemo } from 'solid-js';

export interface MarkdownViewerProps {
  content?: string | null;
  class?: string;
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
    });
  } catch {
    return markdown;
  }
}

export function MarkdownViewer(props: MarkdownViewerProps) {
  const renderedHtml = createMemo(() => {
    const raw = props.content || '';
    if (!raw.trim()) return '';
    return renderMarkdown(raw);
  });

  return (
    <div
      class={`markdown-content markdown-viewer prose dark:prose-invert max-w-none text-secondary-800 dark:text-secondary-100 text-[15px] leading-relaxed break-words [&_img]:max-w-full [&_img]:h-auto [&_img]:max-h-[360px] [&_img]:rounded-lg [&_img]:my-1.5 [&_img]:object-contain [&_img]:border [&_img]:border-secondary-200/60 dark:[&_img]:border-secondary-700/60 ${props.class || ''}`}
      innerHTML={renderedHtml()}
    />
  );
}
