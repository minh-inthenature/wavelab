import { useMemo } from 'react';
import type { Data, Layout } from 'plotly.js';
import type { DominantPeak } from '../../types/api';
import { PlotlyChart } from './PlotlyChart';

interface FrequencySpectrumProps {
  frequenciesHz: number[];
  magnitudeLinear: number[];
  magnitudeDb: number[];
  phaseRad: number[];
  phaseDeg: number[];
  dominantPeaks: DominantPeak[];
  magnitudeScale: 'linear' | 'db';
  phaseUnit: 'rad' | 'deg';
  showGrid?: boolean;
}

export function FrequencySpectrum({
  frequenciesHz,
  magnitudeLinear,
  magnitudeDb,
  phaseRad,
  phaseDeg,
  dominantPeaks,
  magnitudeScale,
  phaseUnit,
  showGrid = true,
}: FrequencySpectrumProps) {
  const magValues = magnitudeScale === 'linear' ? magnitudeLinear : magnitudeDb;
  const phaseValues = phaseUnit === 'rad' ? phaseRad : phaseDeg;

  const magData = useMemo<Data[]>(() => {
    const traces: Data[] = [
      {
        type: 'scatter',
        mode: 'lines',
        name: magnitudeScale === 'linear' ? '|X(f)| Magnitude' : '|X(f)| (dB)',
        x: frequenciesHz,
        y: magValues,
        fill: magnitudeScale === 'linear' ? 'tozeroy' : undefined,
        fillcolor: 'rgba(245, 158, 11, 0.10)',
        line: {
          color: '#F59E0B',
          width: 1.8,
        },
        hovertemplate:
          magnitudeScale === 'linear'
            ? 'f = %{x:.2f} Hz<br>|X(f)| = %{y:.4f}<extra></extra>'
            : 'f = %{x:.2f} Hz<br>Mag = %{y:.2f} dB<extra></extra>',
      },
    ];

    if (dominantPeaks.length > 0) {
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: 'Dominant Peaks',
        x: dominantPeaks.map((p) => p.frequency_hz),
        y: dominantPeaks.map((p) =>
          magnitudeScale === 'linear' ? p.magnitude_linear : p.magnitude_db,
        ),
        marker: {
          color: '#10B981',
          size: 9,
          symbol: 'diamond',
          line: { color: '#09090B', width: 1 },
        },
        hovertemplate:
          magnitudeScale === 'linear'
            ? 'Peak f = %{x:.2f} Hz<br>|X(f)| = %{y:.4f}<extra></extra>'
            : 'Peak f = %{x:.2f} Hz<br>Mag = %{y:.2f} dB<extra></extra>',
      });
    }

    return traces;
  }, [frequenciesHz, magValues, dominantPeaks, magnitudeScale]);

  const magLayout = useMemo<Partial<Layout>>(
    () => ({
      title: {
        text:
          magnitudeScale === 'linear'
            ? 'Single-Sided Magnitude Spectrum |X(f)|'
            : 'Single-Sided Magnitude Spectrum (dB)',
        font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
        x: 0.01,
        xanchor: 'left',
      },
      xaxis: {
        title: { text: 'Frequency f (Hz)' },
        showgrid: showGrid,
      },
      yaxis: {
        title: { text: magnitudeScale === 'linear' ? 'Magnitude' : 'Magnitude (dB)' },
        showgrid: showGrid,
        rangemode: magnitudeScale === 'linear' ? 'tozero' : 'normal',
      },
      hovermode: 'closest',
    }),
    [magnitudeScale, showGrid],
  );

  const phaseData = useMemo<Data[]>(
    () => [
      {
        type: 'scatter',
        mode: 'lines+markers',
        name: phaseUnit === 'rad' ? '∠X(f) (rad)' : '∠X(f) (deg)',
        x: frequenciesHz,
        y: phaseValues,
        line: {
          color: '#A1A1AA',
          width: 1.2,
        },
        marker: {
          color: '#A1A1AA',
          size: frequenciesHz.length > 250 ? 3 : 5,
        },
        hovertemplate:
          phaseUnit === 'rad'
            ? 'f = %{x:.2f} Hz<br>∠X(f) = %{y:.4f} rad<extra></extra>'
            : 'f = %{x:.2f} Hz<br>∠X(f) = %{y:.2f}°<extra></extra>',
      },
    ],
    [frequenciesHz, phaseValues, phaseUnit],
  );

  const phaseLayout = useMemo<Partial<Layout>>(
    () => ({
      title: {
        text: `Phase Spectrum ∠X(f) (${phaseUnit === 'rad' ? 'radians' : 'degrees'})`,
        font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
        x: 0.01,
        xanchor: 'left',
      },
      xaxis: {
        title: { text: 'Frequency f (Hz)' },
        showgrid: showGrid,
      },
      yaxis: {
        title: { text: phaseUnit === 'rad' ? 'Phase (rad)' : 'Phase (deg)' },
        showgrid: showGrid,
        range: phaseUnit === 'rad' ? [-3.3, 3.3] : [-190, 190],
      },
      hovermode: 'closest',
    }),
    [phaseUnit, showGrid],
  );

  return (
    <div className="space-y-4">
      <PlotlyChart data={magData} layout={magLayout} height={310} />
      <PlotlyChart data={phaseData} layout={phaseLayout} height={240} />
    </div>
  );
}
