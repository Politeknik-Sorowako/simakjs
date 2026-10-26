import {
  CategoryScale,
  Chart,
  Filler,
  Legend,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Title,
  Tooltip,
} from 'chart.js';
import { createEffect, onCleanup } from 'solid-js';

Chart.register(LineController, LineElement, PointElement, CategoryScale, LinearScale, Title, Tooltip, Legend, Filler);

interface LineChartDataset {
  label: string;
  data: number[];
  borderColor?: string;
  backgroundColor?: string;
  fill?: boolean;
  borderDash?: number[];
  tension?: number;
  pointRadius?: number;
  pointHoverRadius?: number;
}

interface LineChartProps {
  labels: string[];
  datasets: LineChartDataset[];
  title?: string;
  height?: number;
  yLabel?: string;
  minY?: number;
  maxY?: number;
  stepSizeY?: number;
}

export function LineChart(props: LineChartProps) {
  let canvasRef: HTMLCanvasElement | undefined;
  let chart: Chart | undefined;

  createEffect(() => {
    if (!canvasRef) return;
    const ctx = canvasRef.getContext('2d');
    if (!ctx) return;

    chart?.destroy();

    const isDark = document.documentElement.classList.contains('dark');
    const textColor = isDark ? '#94a3b8' : '#64748b';
    const gridColor = isDark ? '#334155' : '#e2e8f0';

    chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: props.labels,
        datasets: props.datasets.map((ds) => ({
          label: ds.label,
          data: ds.data,
          borderColor: ds.borderColor || '#6366f1',
          backgroundColor: ds.backgroundColor || 'rgba(99, 102, 241, 0.1)',
          fill: ds.fill ?? false,
          borderDash: ds.borderDash,
          tension: ds.tension ?? 0.3,
          pointRadius: ds.pointRadius ?? 4,
          pointHoverRadius: ds.pointHoverRadius ?? 6,
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: {
          mode: 'index',
          intersect: false,
        },
        plugins: {
          legend: {
            display: props.datasets.length > 1,
            position: 'top',
            labels: {
              color: textColor,
              font: { size: 12, weight: 'bold' },
              usePointStyle: true,
              pointStyle: 'circle',
              boxWidth: 8,
              boxHeight: 8,
              padding: 14,
            },
          },
          title: props.title
            ? { display: true, text: props.title, color: textColor, font: { size: 13, weight: 'bold' } }
            : undefined,
          tooltip: {
            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)',
            titleColor: isDark ? '#f8fafc' : '#0f172a',
            bodyColor: isDark ? '#cbd5e1' : '#334155',
            borderColor: isDark ? '#334155' : '#e2e8f0',
            borderWidth: 1,
            padding: 10,
            boxPadding: 4,
            usePointStyle: true,
            callbacks: {
              label: (context) => {
                const label = context.dataset.label || '';
                const val = typeof context.parsed.y === 'number' ? context.parsed.y.toFixed(2) : context.parsed.y;
                return ` ${label}: ${val}`;
              },
            },
          },
        },
        scales: {
          x: {
            ticks: { color: textColor, font: { size: 11 } },
            grid: { color: gridColor },
          },
          y: {
            min: props.minY,
            max: props.maxY,
            ticks: {
              color: textColor,
              font: { size: 11 },
              stepSize: props.stepSizeY,
              callback: (val) => (typeof val === 'number' ? val.toFixed(1) : val),
            },
            grid: { color: gridColor },
            title: props.yLabel ? { display: true, text: props.yLabel, color: textColor } : undefined,
          },
        },
      },
    });

    const observer = new MutationObserver(() => {
      if (!chart) return;
      const dark = document.documentElement.classList.contains('dark');
      const tc = dark ? '#94a3b8' : '#64748b';
      const gc = dark ? '#334155' : '#e2e8f0';
      chart.options.scales!.x!.ticks!.color = tc;
      chart.options.scales!.y!.ticks!.color = tc;
      chart.options.plugins!.legend!.labels!.color = tc;
      if (chart.options.plugins!.title) {
        (chart.options.plugins!.title as Record<string, unknown>).color = tc;
      }
      chart.options.scales!.x!.grid!.color = gc;
      chart.options.scales!.y!.grid!.color = gc;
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
