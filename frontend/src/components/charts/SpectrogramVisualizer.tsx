import { memo, useMemo } from 'react';
import type { Data, Layout } from 'plotly.js';
import { PlotlyChart } from './PlotlyChart';

interface SpectrogramVisualizerProps {
  title: string;
  frequenciesHz: number[];
  framesDb: number[][];
  height?: number;
  showGrid?: boolean;
}

const WAVELAB_SPECTROGRAM_COLORSCALE: Array<[number, string]> = [
  [0.0, '#09090B'],
  [0.25, '#18181B'],
  [0.5, '#451A03'],
  [0.72, '#B45309'],
  [0.88, '#F59E0B'],
  [1.0, '#FEF3C7'],
];

export const SpectrogramVisualizer = memo(function SpectrogramVisualizer({
  title,
  frequenciesHz,
  framesDb,
  height = 250,
  showGrid = true,
}: SpectrogramVisualizerProps) {
  const data = useMemo<Data[]>(() => {
    const nFreq = frequenciesHz.length;
    const nTime = framesDb.length;
    const xIndices = Array.from({ length: nTime }, (_, idx) => idx - nTime + 1);

    const zMatrix: number[][] = Array.from({ length: nFreq }, (_, fIdx) =>
      Array.from({ length: nTime }, (_, tIdx) => framesDb[tIdx]?.[fIdx] ?? -80),
    );

    return [
      {
        type: 'heatmap',
        x: xIndices,
        y: frequenciesHz,
        z: zMatrix,
        zmin: -80,
        zmax: 0,
        zsmooth: 'best',
        colorscale: WAVELAB_SPECTROGRAM_COLORSCALE,
        colorbar: {
          thickness: 10,
          len: 0.9,
          tickfont: { family: 'JetBrains Mono, monospace', size: 10, color: '#71717A' },
          ticksuffix: ' dB',
        },
        hovertemplate: 'Frame %{x}<br>f = %{y:.0f} Hz<br>Level = %{z:.1f} dB<extra></extra>',
      },
    ];
  }, [frequenciesHz, framesDb]);

  const layout = useMemo<Partial<Layout>>(
    () => ({
      title: {
        text: title,
        font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
        x: 0.01,
        xanchor: 'left',
      },
      xaxis: {
        title: { text: 'Recent Frames' },
        showgrid: false,
      },
      yaxis: {
        title: { text: 'Frequency (Hz)' },
        showgrid: showGrid,
      },
      margin: { l: 56, r: 64, t: 36, b: 42 },
    }),
    [title, showGrid],
  );

  return <PlotlyChart data={data} layout={layout} height={height} />;
});
