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
  let chart: Chart<'doughnut'> | undefined;
  let observer: MutationObserver | undefined;

  onCleanup(() => {
    observer?.disconnect();
    observer = undefined;
    chart?.destroy();
    chart = undefined;
  });

  createEffect(() => {
    if (!canvasRef) return;
    const ctx = canvasRef.getContext('2d');
    if (!ctx) return;

    const isDark = document.documentElement.classList.contains('dark');
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const borderColor = isDark ? '#1e293b' : '#ffffff';
    const activeIdx = typeof props.selectedIndex === 'number' && props.selectedIndex >= 0 ? props.selectedIndex : null;
    const basePalette = props.backgroundColors || PIE_CHART_COLORS;
    const resolvedColors = props.data.map((_, i) => {
      const base = basePalette[i % basePalette.length];
      return activeIdx === null || activeIdx === i ? base : applyColorOpacity(base, 0.28);
    });
    const resolvedOffsets = props.data.map((_, i) => (activeIdx === i ? 14 : 0));
    const resolvedBorders = props.data.map((_, i) => (activeIdx === i ? 3 : 2));
    const cutout = props.donut === false ? 0 : '55%';
    const padding = activeIdx !== null ? 8 : 0;
    const labels = [...props.labels];
    const values = [...props.data];
    const titleText = props.title;

    if (!chart) {
      chart = new Chart(ctx, {
        type: 'doughnut',
        data: {
          labels,
          datasets: [
            {
              data: values,
              backgroundColor: resolvedColors,
              offset: resolvedOffsets,
              borderWidth: resolvedBorders,
              borderColor,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          cutout,
          layout: { padding },
          plugins: {
            legend: {
              position: 'bottom',
              labels: { color: textColor, font: { size: 11 }, padding: 12 },
              onClick: (e, legendItem, legend) => {
                if (props.onSliceClick) {
                  if (typeof legendItem.index === 'number') {
                    props.onSliceClick(legendItem.index);
                  }
                  return;
                }
                Chart.overrides.doughnut.plugins.legend.onClick.call(legend, e, legendItem, legend);
              },
            },
            title: titleText
              ? { display: true, text: titleText, color: textColor, font: { size: 13, weight: 'bold' } }
              : undefined,
          },
          onClick: (_event, elements) => {
            if (!props.onSliceClick || elements.length === 0) return;
            props.onSliceClick(elements[0].index);
          },
          onHover: (event, elements) => {
            const target = event.native?.target as HTMLCanvasElement | undefined;
            if (target) target.style.cursor = elements.length > 0 && props.onSliceClick ? 'pointer' : 'default';
          },
        },
      });

      observer = new MutationObserver(() => {
        if (!chart) return;
        const dark = document.documentElement.classList.contains('dark');
        const nextText = dark ? '#94a3b8' : '#64748b';
        const nextBorder = dark ? '#1e293b' : '#ffffff';
        if (chart.options.plugins?.legend?.labels) {
          chart.options.plugins.legend.labels.color = nextText;
        }
        if (chart.options.plugins?.title) {
          (chart.options.plugins.title as Record<string, unknown>).color = nextText;
        }
        if (chart.data.datasets[0]) {
          chart.data.datasets[0].borderColor = nextBorder;
        }
        chart.update();
      });
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
      return;
    }

    chart.data.labels = labels;
    const ds = chart.data.datasets[0];
    if (ds) {
      ds.data = values;
      ds.backgroundColor = resolvedColors;
      ds.offset = resolvedOffsets;
      ds.borderWidth = resolvedBorders;
      ds.borderColor = borderColor;
    }
    chart.options.cutout = cutout;
    chart.options.layout = { padding };
    if (chart.options.plugins?.legend?.labels) {
      chart.options.plugins.legend.labels.color = textColor;
    }
    if (chart.options.plugins?.title) {
      if (titleText) {
        chart.options.plugins.title.display = true;
        chart.options.plugins.title.text = titleText;
        (chart.options.plugins.title as Record<string, unknown>).color = textColor;
      } else {
        chart.options.plugins.title.display = false;
      }
    }
    chart.update();
  });

  return (
    <div style={{ height: `${props.height || 250}px` }}>
      <canvas ref={canvasRef!} />
    </div>
  );
}
