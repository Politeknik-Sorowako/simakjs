import { ArcElement, Chart, Legend, PieController, Title, Tooltip } from 'chart.js';
import { createEffect, onCleanup } from 'solid-js';

Chart.register(PieController, ArcElement, Title, Tooltip, Legend);

interface PieChartProps {
  labels: string[];
  data: number[];
  backgroundColors?: string[];
  title?: string;
  height?: number;
  donut?: boolean;
  /** Dipanggil saat potongan grafik atau legenda diklik (index = indeks segmen). */
  onSliceClick?: (index: number) => void;
  /** Indeks segmen aktif yang ditonjolkan (pop-out); segmen lain diredupkan. */
  selectedIndex?: number | null;
}

export const PIE_CHART_COLORS = [
  '#6366f1',
  '#06b6d4',
  '#22c55e',
  '#f43f5e',
  '#eab308',
  '#f97316',
  '#a855f7',
  '#ec4899',
  '#14b8a6',
  '#3b82f6',
  '#84cc16',
  '#ef4444',
];

function applyColorOpacity(color: string, alpha: number): string {
  const match = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) return color;
  const hex = match[1];
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function PieChart(props: PieChartProps) {
  let canvasRef: HTMLCanvasElement | undefined;
  let chart: Chart | undefined;

  createEffect(() => {
    if (!canvasRef) return;
    const ctx = canvasRef.getContext('2d');
    if (!ctx) return;

    chart?.destroy();

    const isDark = document.documentElement.classList.contains('dark');
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const activeIdx = typeof props.selectedIndex === 'number' && props.selectedIndex >= 0 ? props.selectedIndex : null;
    const basePalette = props.backgroundColors || PIE_CHART_COLORS;
    const resolvedColors = props.data.map((_, i) => {
      const base = basePalette[i % basePalette.length];
      return activeIdx === null || activeIdx === i ? base : applyColorOpacity(base, 0.28);
    });
    const resolvedOffsets = props.data.map((_, i) => (activeIdx === i ? 14 : 0));
    const resolvedBorders = props.data.map((_, i) => (activeIdx === i ? 3 : 2));

    chart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: props.labels,
        datasets: [
          {
            data: props.data,
            backgroundColor: resolvedColors,
            offset: resolvedOffsets,
            borderWidth: resolvedBorders,
            borderColor: isDark ? '#1e293b' : '#ffffff',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: props.donut === false ? 0 : '55%',
        layout: {
          padding: activeIdx !== null ? 8 : 0,
        },
        plugins: {
          legend: {
            position: 'bottom',
            labels: { color: textColor, font: { size: 11 }, padding: 12 },
            onClick: props.onSliceClick
              ? (_e, legendItem) => {
                  if (typeof legendItem.index === 'number') {
                    props.onSliceClick?.(legendItem.index);
                  }
                }
              : undefined,
          },
          title: props.title
            ? { display: true, text: props.title, color: textColor, font: { size: 13, weight: 'bold' } }
            : undefined,
        },
        onClick: props.onSliceClick
          ? (_event, elements) => {
              if (elements.length === 0) return;
              props.onSliceClick?.(elements[0].index);
            }
          : undefined,
        onHover: (event, elements) => {
          const target = event.native?.target as HTMLCanvasElement | undefined;
          if (target) target.style.cursor = elements.length > 0 && props.onSliceClick ? 'pointer' : 'default';
        },
      },
    });

    // Observer for theme changes
    const observer = new MutationObserver(() => {
      if (!chart) return;
      const dark = document.documentElement.classList.contains('dark');
      chart.options.plugins!.legend!.labels!.color = dark ? '#94a3b8' : '#64748b';
      if (chart.options.plugins!.title) {
        (chart.options.plugins!.title as Record<string, unknown>).color = dark ? '#94a3b8' : '#64748b';
      }
      chart.update();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    onCleanup(() => {
      observer.disconnect();
      chart?.destroy();
      chart = undefined;
    });
  });

  return (
    <div style={{ height: `${props.height || 250}px` }}>
      <canvas ref={canvasRef!} />
    </div>
  );
}
