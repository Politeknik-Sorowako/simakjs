import { A } from '@solidjs/router';
import { createEffect, createResource, createSignal, type JSX, onCleanup, Show } from 'solid-js';
import { systemController } from '../../controllers/systemController';
import KopSurat, { KOPI_FALLBACK } from './KopSurat';

/** Fallback status halaman cetak: masih memuat atau data tidak ditemukan. */
export function PrintStatus(props: { loading: boolean; label: string }) {
  return (
    <div class="py-12 text-center text-sm text-secondary-500">
      {props.loading
        ? `Memuat ${props.label}...`
        : `Data ${props.label} tidak ditemukan. Periksa kembali tautan cetak.`}
    </div>
  );
}

export interface PrintShellProps {
  title: string;
  /** `true` setelah data dokumen siap — memicu cetak otomatis sekali. */
  ready: boolean;
  autoPrint?: boolean;
  pageSize?: 'A4' | 'A4-landscape';
  margin?: string;
  backHref?: string;
  children: JSX.Element;
}

/**
 * Kerangka standar seluruh halaman cetak mandiri:
 * toolbar `print:hidden`, kop surat global (`GET /settings/kop`), ukuran halaman
 * A4, dan auto-print sekali setelah data siap.
 */
export default function PrintShell(props: PrintShellProps) {
  const [kop] = createResource(() => systemController.getKop().catch(() => null));
  const [hasPrinted, setHasPrinted] = createSignal(false);

  createEffect(() => {
    if (!props.ready || kop.loading || props.autoPrint === false || hasPrinted()) return;
    setHasPrinted(true);
    const timer = setTimeout(() => window.print(), 300);
    onCleanup(() => clearTimeout(timer));
  });

  const pageCss = () =>
    `@page { size: ${props.pageSize === 'A4-landscape' ? 'A4 landscape' : 'A4 portrait'}; margin: ${
      props.margin ?? '14mm'
    }; }`;

  return (
    <div class="min-h-screen bg-white p-6 text-secondary-800 print:p-0">
      <style>{`
        ${pageCss()}
        @media print {
          body { background: #fff !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .print-shell-toolbar { display: none !important; }
          .print-page-break { break-before: page; page-break-before: always; }
        }
      `}</style>

      <div class="print-shell-toolbar mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-secondary-200 bg-white p-3 print:hidden">
        <div class="flex items-center gap-3">
          <Show when={props.backHref}>
            <A
              href={props.backHref ?? '/'}
              class="rounded-full border border-secondary-200 px-4 py-2 text-xs font-semibold text-secondary-600 hover:bg-secondary-50"
            >
              ← Kembali
            </A>
          </Show>
          <div>
            <div class="text-[10px] font-bold uppercase tracking-wider text-secondary-400">Halaman Cetak</div>
            <div class="text-sm font-bold text-secondary-900">{props.title}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          class="rounded-full bg-action px-5 py-2.5 text-sm font-bold text-white transition-all hover:bg-action-dark active:scale-95"
        >
          🖨️ Cetak Sekarang
        </button>
      </div>

      <div class="mx-auto max-w-5xl print:max-w-none">
        <KopSurat kop={kop() ?? KOPI_FALLBACK} />
        <div class="mt-4">{props.children}</div>
      </div>
    </div>
  );
}
