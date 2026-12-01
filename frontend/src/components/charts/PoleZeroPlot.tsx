import { useMemo } from 'react';
import type { Data, Layout, Shape } from 'plotly.js';
import type { ComplexPoint } from '../../types/api';
import { PlotlyChart } from './PlotlyChart';

interface PoleZeroPlotProps {
  plane: 's' | 'z';
  poles: ComplexPoint[];
  zeros: ComplexPoint[];
  rocAbscissa?: number | null;
  rocType?: string;
  rocInnerRadius?: number | null;
  height?: number;
  showGrid?: boolean;
}

function buildCircleCoords(radius: number, points = 128): { x: number[]; y: number[] } {
  const x: number[] = [];
  const y: number[] = [];
  for (let i = 0; i <= points; i += 1) {
    const theta = (2 * Math.PI * i) / points;
    x.push(radius * Math.cos(theta));
    y.push(radius * Math.sin(theta));
  }
  return { x, y };
}

export function PoleZeroPlot({
  plane,
  poles,
  zeros,
  rocAbscissa,
  rocType,
  rocInnerRadius,
  height = 330,
  showGrid = true,
}: PoleZeroPlotProps) {
  const bound = useMemo(() => {
    const coords = [
      ...poles.flatMap((p) => [Math.abs(p.re), Math.abs(p.im)]),
      ...zeros.flatMap((z) => [Math.abs(z.re), Math.abs(z.im)]),
      plane === 'z' ? 1.0 : 0.5,
      rocInnerRadius ?? 0,
      rocAbscissa !== null && rocAbscissa !== undefined ? Math.abs(rocAbscissa) : 0,
    ];
    const maxVal = Math.max(...coords, 1.0);
    return Number((maxVal * 1.35 + 0.3).toFixed(2));
  }, [poles, zeros, plane, rocInnerRadius, rocAbscissa]);

  const data = useMemo<Data[]>(() => {
    const traces: Data[] = [];

    if (plane === 'z') {
      const unit = buildCircleCoords(1.0);
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: 'Unit Circle |z| = 1',
        x: unit.x,
        y: unit.y,
        line: { color: '#71717A', width: 1.4, dash: 'dot' },
        hoverinfo: 'skip',
      });

      if (
        rocType === 'exterior' &&
        rocInnerRadius !== null &&
        rocInnerRadius !== undefined &&
        rocInnerRadius > 0
      ) {
        const rocCircle = buildCircleCoords(rocInnerRadius);
        traces.push({
          type: 'scatter',
          mode: 'lines',
          name: `ROC Boundary |z| = ${rocInnerRadius.toFixed(2)}`,
          x: rocCircle.x,
          y: rocCircle.y,
          line: { color: '#F59E0B', width: 1.4, dash: 'dash' },
          hoverinfo: 'skip',
        });
      }
    }

    if (zeros.length > 0) {
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: 'Zeros (○)',
        x: zeros.map((z) => z.re),
        y: zeros.map((z) => z.im),
        text: zeros.map(
          (z) =>
            `Zero: ${z.re.toFixed(3)} ${z.im >= 0 ? '+' : '-'} j${Math.abs(z.im).toFixed(3)} (mult ${z.multiplicity})`,
        ),
        marker: {
          color: '#10B981',
          symbol: 'circle-open',
          size: 11,
          line: { color: '#10B981', width: 2.2 },
        },
        hovertemplate: '%{text}<extra></extra>',
      });
    }

    if (poles.length > 0) {
      traces.push({
        type: 'scatter',
        mode: 'markers',
        name: 'Poles (×)',
        x: poles.map((p) => p.re),
        y: poles.map((p) => p.im),
        text: poles.map(
          (p) =>
            `Pole: ${p.re.toFixed(3)} ${p.im >= 0 ? '+' : '-'} j${Math.abs(p.im).toFixed(3)} (|p|=${p.magnitude.toFixed(3)}, mult ${p.multiplicity})`,
        ),
        marker: {
          color: '#F59E0B',
          symbol: 'x',
          size: 11,
          line: { color: '#F59E0B', width: 2 },
        },
        hovertemplate: '%{text}<extra></extra>',
      });
    }

    return traces;
  }, [plane, poles, zeros, rocType, rocInnerRadius]);

  const layout = useMemo<Partial<Layout>>(() => {
    const shapes: Partial<Shape>[] = [
      {
        type: 'line',
        x0: -bound,
        x1: bound,
        y0: 0,
        y1: 0,
        line: { color: '#2E2E36', width: 1 },
        layer: 'below',
      },
      {
        type: 'line',
        x0: 0,
        x1: 0,
        y0: -bound,
        y1: bound,
        line: { color: '#2E2E36', width: 1 },
        layer: 'below',
      },
    ];

    if (plane === 's' && rocAbscissa !== null && rocAbscissa !== undefined) {
      shapes.push({
        type: 'rect',
        x0: rocAbscissa,
        x1: bound,
        y0: -bound,
        y1: bound,
        fillcolor: 'rgba(245, 158, 11, 0.07)',
        line: { width: 0 },
        layer: 'below',
      });
      shapes.push({
        type: 'line',
        x0: rocAbscissa,
        x1: rocAbscissa,
        y0: -bound,
        y1: bound,
        line: { color: '#F59E0B', width: 1.4, dash: 'dash' },
      });
    }

    return {
      title: {
        text:
          plane === 's'
            ? 's-Plane Pole-Zero Map (σ + jω)'
            : 'z-Plane Pole-Zero Map & Unit Circle',
        font: { family: 'Geist, system-ui, sans-serif', size: 13, color: '#F4F4F5' },
        x: 0.01,
        xanchor: 'left',
      },
      xaxis: {
        title: { text: plane === 's' ? 'Real σ = Re(s)' : 'Re(z)' },
        range: [-bound, bound],
        showgrid: showGrid,
      },
      yaxis: {
        title: { text: plane === 's' ? 'Imaginary jω = Im(s)' : 'Im(z)' },
        range: [-bound, bound],
        scaleanchor: 'x',
        scaleratio: 1,
        showgrid: showGrid,
      },
      shapes,
      hovermode: 'closest',
    };
  }, [plane, bound, rocAbscissa, showGrid]);

  return <PlotlyChart data={data} layout={layout} height={height} />;
}
