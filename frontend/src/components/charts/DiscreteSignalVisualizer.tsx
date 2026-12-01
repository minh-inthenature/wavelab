import { useMemo } from 'react';
import type { Data, Layout } from 'plotly.js';
import { PlotlyChart } from './PlotlyChart';

interface DiscreteSignalVisualizerProps {
  title?: string;
  indices: number[];
  values: number[];
  name?: string;
  color?: string;
  highlightIndex?: number;
  highlightColor?: string;
  xLabel?: string;
  yLabel?: string;
  height?: number;
  showGrid?: boolean;
  yRange?: [number, number];
}

export function DiscreteSignalVisualizer({
  title,
  indices,
  values,
  name = 'x[n]',
  color = '#F59E0B',
  highlightIndex,
  highlightColor = '#10B981',
  xLabel = 'Sample index n',
  yLabel = 'Amplitude',
  height = 240,
  showGrid = true,
  yRange,
}: DiscreteSignalVisualizerProps) {
  const data = useMemo<Data[]>(() => {
    const traces: Data[] = [];
    const stemX: (number | null)[] = [];
    const stemY: (number | null)[] = [];

    for (let i = 0; i < indices.length; i += 1) {
      stemX.push(indices[i], indices[i], null);
      stemY.push(0, values[i], null);
    }

    if (indices.length > 0 && indices.length <= 350) {
      traces.push({
        type: 'scatter',
        mode: 'lines',
        name: `${name} stems`,
        x: stemX as number[],
        y: stemY as number[],
        showlegend: false,
        hoverinfo: 'skip',
        line: { color, width: 1.5 },
        opacity: 0.55,
      });
    }

    traces.push({
      type: 'scatter',
      mode: 'markers',
      name,
      x: indices,
      y: values,
      marker: {
        color: indices.map((idx) =>
          highlightIndex !== undefined && idx === highlightIndex
            ? highlightColor
            : color,
        ),
        size: indices.map((idx) =>
          highlightIndex !== undefined && idx === highlightIndex
            ? 10
            : indices.length > 80
              ? 5
              : 7,
        ),
        line: { color: '#09090B', width: 1 },
      },
      hovertemplate: `${name}<br>n = %{x}<br>value = %{y:.4f}<extra></extra>`,
    });

    return traces;
  }, [indices, values, name, color, highlightIndex, highlightColor]);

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
        range: yRange,
      },
      hovermode: 'closest',
    }),
    [title, xLabel, yLabel, showGrid, yRange],
  );

  return <PlotlyChart data={data} layout={layout} height={height} />;
}
