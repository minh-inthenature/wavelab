import { useMemo } from 'react';
import type { Data, Layout } from 'plotly.js';
import { PlotlyChart } from './PlotlyChart';

interface SystemResponsePlotProps {
  freqNormalized: number[];
  magLinear: number[];
  magDb: number[];
  phaseRad: number[];
  magnitudeScale: 'linear' | 'db';
  showGrid?: boolean;
}

export function SystemResponsePlot({
  freqNormalized,
  magLinear,
  magDb,
  phaseRad,
  magnitudeScale,
  showGrid = true,
}: SystemResponsePlotProps) {
  const magValues = magnitudeScale === 'linear' ? magLinear : magDb;

  const magData = useMemo<Data[]>(
    () => [
      {
        type: 'scatter',
        mode: 'lines',
        name: magnitudeScale === 'linear' ? '|H(e^{jω})|' : '|H(e^{jω})| (dB)',
        x: freqNormalized,
        y: magValues,
        fill: magnitudeScale === 'linear' ? 'tozeroy' : undefined,
        fillcolor: 'rgba(245, 158, 11, 0.10)',
        line: { color: '#F59E0B', width: 2 },
        hovertemplate:
          magnitudeScale === 'linear'
            ? 'ω/π = %{x:.3f}<br>|H| = %{y:.4f}<extra></extra>'
            : 'ω/π = %{x:.3f}<br>|H| = %{y:.2f} dB<extra></extra>',
      },
    ],
    [freqNormalized, magValues, magnitudeScale],
  );

  const magLayout = useMemo<Partial<Layout>>(
    () => ({
      title: {
        text:
          magnitudeScale === 'linear'
            ? 'Frequency Response Magnitude |H(e^{jω})|'
            : 'Frequency Response Magnitude (dB)',
        font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
        x: 0.01,
        xanchor: 'left',
      },
      xaxis: {
        title: { text: 'Normalized Frequency (×π rad/sample)' },
        range: [0, 1],
        showgrid: showGrid,
      },
      yaxis: {
        title: { text: magnitudeScale === 'linear' ? '|H|' : 'Gain (dB)' },
        showgrid: showGrid,
        rangemode: magnitudeScale === 'linear' ? 'tozero' : 'normal',
      },
    }),
    [magnitudeScale, showGrid],
  );

  const phaseData = useMemo<Data[]>(
    () => [
      {
        type: 'scatter',
        mode: 'lines',
        name: '∠H(e^{jω}) (rad)',
        x: freqNormalized,
        y: phaseRad,
        line: { color: '#A1A1AA', width: 1.8 },
        hovertemplate: 'ω/π = %{x:.3f}<br>Phase = %{y:.3f} rad<extra></extra>',
      },
    ],
    [freqNormalized, phaseRad],
  );

  const phaseLayout = useMemo<Partial<Layout>>(
    () => ({
      title: {
        text: 'Unwrapped Phase Response ∠H(e^{jω})',
        font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
        x: 0.01,
        xanchor: 'left',
      },
      xaxis: {
        title: { text: 'Normalized Frequency (×π rad/sample)' },
        range: [0, 1],
        showgrid: showGrid,
      },
      yaxis: {
        title: { text: 'Phase (rad)' },
        showgrid: showGrid,
      },
    }),
    [showGrid],
  );

  return (
    <div className="space-y-4">
      <PlotlyChart data={magData} layout={magLayout} height={240} />
      <PlotlyChart data={phaseData} layout={phaseLayout} height={200} />
    </div>
  );
}
