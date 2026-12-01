import { useMemo } from 'react';
import type { Data, Layout } from 'plotly.js';
import type { ImpulseMarker } from '../../types/api';
import { PlotlyChart } from './PlotlyChart';

export interface ContinuousSeries {
  name: string;
  t: number[];
  y: number[];
  color?: string;
  dash?: 'solid' | 'dot' | 'dash';
  width?: number;
  opacity?: number;
}

export interface DiscreteSeries {
  name: string;
  t: number[];
  y: number[];
  color?: string;
  showStems?: boolean;
  markerSize?: number;
}

interface WaveformVisualizerProps {
  title?: string;
  continuousSeries?: ContinuousSeries[];
  discreteSeries?: DiscreteSeries[];
  impulseMarkers?: ImpulseMarker[];
  xLabel?: string;
  yLabel?: string;
  height?: number;
  showGrid?: boolean;
}

function buildStemCoords(t: number[], y: number[]): { sx: (number | null)[]; sy: (number | null)[] } {
  const sx: (number | null)[] = [];
  const sy: (number | null)[] = [];
  for (let i = 0; i < t.length; i += 1) {
    sx.push(t[i], t[i], null);
    sy.push(0, y[i], null);
  }
  return { sx, sy };
}

export function WaveformVisualizer({
  title,
  continuousSeries = [],
  discreteSeries = [],
  impulseMarkers = [],
  xLabel = 'Time t (s)',
  yLabel = 'Amplitude',
  height = 360,
  showGrid = true,
}: WaveformVisualizerProps) {
  const data = useMemo<Data[]>(() => {
    const traces: Data[] = [];

    for (const series of continuousSeries) {
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: series.name,
        x: series.t,
        y: series.y,
        opacity: series.opacity ?? 1,
        line: {
          color: series.color ?? '#F59E0B',
          width: series.width ?? 2,
          dash: series.dash ?? 'solid',
        },
        hovertemplate: `${series.name}<br>t = %{x:.4f} s<br>y = %{y:.4f}<extra></extra>`,
      });
    }

    for (const series of discreteSeries) {
      const color = series.color ?? '#E4E4E7';
      const drawStems = (series.showStems ?? true) && series.t.length <= 350;

      if (drawStems && series.t.length > 0) {
        const { sx, sy } = buildStemCoords(series.t, series.y);
        traces.push({
          type: 'scatter',
          mode: 'lines',
          name: `${series.name} stems`,
          x: sx as number[],
          y: sy as number[],
          showlegend: false,
          hoverinfo: 'skip',
          line: {
            color,
            width: 1.2,
          },
          opacity: 0.5,
        });
      }

      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: series.name,
        x: series.t,
        y: series.y,
        marker: {
          color,
          size: series.markerSize ?? (series.t.length > 250 ? 4 : 6),
          line: { color: '#09090B', width: 1 },
        },
        hovertemplate: `${series.name}<br>t[n] = %{x:.4f} s<br>x[n] = %{y:.4f}<extra></extra>`,
      });
    }

    if (impulseMarkers.length > 0) {
      const impX: (number | null)[] = [];
      const impY: (number | null)[] = [];
      for (const m of impulseMarkers) {
        impX.push(m.t, m.t, null);
        impY.push(0, m.amplitude, null);
      }
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: 'Impulse δ(t) stem',
        x: impX as number[],
        y: impY as number[],
        showlegend: false,
        hoverinfo: 'skip',
        line: { color: '#10B981', width: 2.2 },
      });
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: 'Theoretical Impulse δ(t)',
        x: impulseMarkers.map((m) => m.t),
        y: impulseMarkers.map((m) => m.amplitude),
        text: impulseMarkers.map((m) => m.label),
        marker: {
          color: '#10B981',
          size: 10,
          symbol: 'triangle-up',
        },
        hovertemplate: '%{text}<br>t = %{x:.4f} s<br>Weight = %{y:.4f}<extra></extra>',
      });
    }

    return traces;
  }, [continuousSeries, discreteSeries, impulseMarkers]);

  const layout = useMemo<Partial<Layout>>(
    () => ({
      title: title
        ? {
            text: title,
            font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
            x: 0.01,
            xanchor: 'left',
          }
        : undefined,
      xaxis: {
        title: { text: xLabel },
        showgrid: showGrid,
      },
      yaxis: {
        title: { text: yLabel },
        showgrid: showGrid,
      },
      hovermode: 'closest',
    }),
    [title, xLabel, yLabel, showGrid],
  );

  return <PlotlyChart data={data} layout={layout} height={height} />;
}
