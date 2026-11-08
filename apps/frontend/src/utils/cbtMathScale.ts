import { createSignal } from 'solid-js';

const STORAGE_KEY = 'cbt_math_scale';
const DEFAULT_SCALE = 1.25;
const STYLE_TAG_ID = 'cbt-katex-dynamic-scale';

function getSavedScale(): number {
  if (typeof window === 'undefined') return DEFAULT_SCALE;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = Number.parseFloat(saved);
      if (!Number.isNaN(parsed) && parsed >= 0.8 && parsed <= 2.5) {
        return parsed;
      }
    }
  } catch (_) {}
  return DEFAULT_SCALE;
}

function applyStyleToDom(scale: number) {
  if (typeof document === 'undefined') return;

  // 1. Set CSS variable on :root
  document.documentElement.style.setProperty('--cbt-math-scale', String(scale));

  // 2. Inject or update direct <style id="cbt-katex-dynamic-scale"> in document <head>
  // This guarantees immediate, 100% reliable cascade override over katex.min.css
  let styleEl = document.getElementById(STYLE_TAG_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = STYLE_TAG_ID;
    document.head.appendChild(styleEl);
  }

  const baseInlineEm = (scale * 1.22).toFixed(3);
  const baseDisplayEm = (scale * 1.45).toFixed(3);

  styleEl.textContent = `
    .katex, 
    .markdown-viewer .katex, 
    .markdown-content .katex {
      font-size: ${baseInlineEm}em !important;
      text-rendering: auto !important;
      line-height: 1.25 !important;
    }
    .katex-display,
    .markdown-viewer .katex-display,
    .markdown-content .katex-display {
      margin: 0.75rem 0 !important;
      padding: 0.5rem 0 !important;
      overflow-x: auto !important;
      overflow-y: hidden !important;
    }
    .katex-display > .katex,
    .markdown-viewer .katex-display > .katex,
    .markdown-content .katex-display > .katex {
      font-size: ${baseDisplayEm}em !important;
      text-align: center !important;
      display: inline-block !important;
    }
  `;
}

const [mathScale, setMathScaleSignal] = createSignal<number>(getSavedScale());

export function setMathScale(scale: number) {
  const clamped = Math.min(Math.max(Math.round(scale * 100) / 100, 0.9), 2.2);
  setMathScaleSignal(clamped);
  applyStyleToDom(clamped);
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, String(clamped));
    } catch (_) {}
  }
}

export function cycleMathScale() {
  const current = mathScale();
  let next = 1.25;
  if (current < 1.15) next = 1.25;
  else if (current < 1.4) next = 1.5;
  else if (current < 1.65) next = 1.75;
  else if (current < 1.9) next = 2.0;
  else next = 1.0;
  setMathScale(next);
}

export function initMathScale() {
  const scale = getSavedScale();
  setMathScaleSignal(scale);
  applyStyleToDom(scale);
}

// Auto-run on module load if in browser environment
if (typeof document !== 'undefined') {
  initMathScale();
}

export { mathScale };
