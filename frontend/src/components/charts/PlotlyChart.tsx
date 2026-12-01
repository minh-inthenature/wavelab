import { useEffect, useRef } from 'react';
import Plotly from 'plotly.js-dist-min';
import type { Config, Data, Layout } from 'plotly.js';
import { BASE_PLOTLY_CONFIG, BASE_PLOTLY_LAYOUT } from './plotlyTheme';

const PlotlyLib =
  (Plotly as unknown as { default?: typeof Plotly }).default ?? Plotly;

interface PlotlyChartProps {
  data: Data[];
  layout?: Partial<Layout>;
  config?: Partial<Config>;
  className?: string;
  height?: number;
}

export function PlotlyChart({
  data,
  layout,
  config,
  className = '',
  height = 320,
}: PlotlyChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mergedLayout: Partial<Layout> = {
      ...BASE_PLOTLY_LAYOUT,
      ...layout,
      xaxis: {
        ...BASE_PLOTLY_LAYOUT.xaxis,
        ...layout?.xaxis,
      },
      yaxis: {
        ...BASE_PLOTLY_LAYOUT.yaxis,
        ...layout?.yaxis,
      },
      height,
    };

    const mergedConfig: Partial<Config> = {
      ...BASE_PLOTLY_CONFIG,
      ...config,
    };

    void PlotlyLib.react(el, data, mergedLayout, mergedConfig);
  }, [data, layout, config, height]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let disposed = false;
    const observer = new ResizeObserver(() => {
      if (
        disposed ||
        !el.isConnected ||
        el.clientWidth === 0 ||
        el.clientHeight === 0
      ) {
        return;
      }
      Promise.resolve(PlotlyLib.Plots.resize(el)).catch(() => {
        // Ignore transient resize errors if element detaches mid-frame
      });
    });
    observer.observe(el);

    return () => {
      disposed = true;
      observer.disconnect();
      PlotlyLib.purge(el);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className={`w-full overflow-hidden rounded-md border border-[#1F1F24] bg-[#0E0E11] ${className}`}
    />
  );
}
