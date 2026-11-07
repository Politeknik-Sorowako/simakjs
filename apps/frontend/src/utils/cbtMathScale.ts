import { createSignal } from 'solid-js';

const STORAGE_KEY = 'cbt_math_scale';
const DEFAULT_SCALE = 1.25;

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

const [mathScale, setMathScaleSignal] = createSignal<number>(getSavedScale());

export function setMathScale(scale: number) {
  const clamped = Math.min(Math.max(scale, 0.9), 2.2);
  setMathScaleSignal(clamped);
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--cbt-math-scale', String(clamped));
    try {
      localStorage.setItem(STORAGE_KEY, String(clamped));
    } catch (_) {}
  }
}

export function initMathScale() {
  if (typeof document !== 'undefined') {
    const scale = getSavedScale();
    document.documentElement.style.setProperty('--cbt-math-scale', String(scale));
    setMathScaleSignal(scale);
  }
}

export { mathScale };
