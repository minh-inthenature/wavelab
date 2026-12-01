import type { Config, Layout } from 'plotly.js';

export const WAVELAB_PLOTLY_COLORWAY = [
  '#F59E0B',
  '#E4E4E7',
  '#10B981',
  '#A1A1AA',
  '#FB7185',
];

export const BASE_PLOTLY_LAYOUT: Partial<Layout> = {
  paper_bgcolor: '#0E0E11',
  plot_bgcolor: '#09090B',
  colorway: WAVELAB_PLOTLY_COLORWAY,
  font: {
    family: 'Geist, system-ui, sans-serif',
    color: '#F4F4F5',
    size: 12,
  },
  margin: { l: 56, r: 20, t: 36, b: 44 },
  xaxis: {
    gridcolor: '#1A1A20',
    zerolinecolor: '#2E2E36',
    linecolor: '#1F1F24',
    tickfont: { family: 'JetBrains Mono, monospace', size: 11, color: '#71717A' },
    title: { font: { family: 'Geist, system-ui, sans-serif', size: 11, color: '#A1A1AA' } },
  },
  yaxis: {
    gridcolor: '#1A1A20',
    zerolinecolor: '#2E2E36',
    linecolor: '#1F1F24',
    tickfont: { family: 'JetBrains Mono, monospace', size: 11, color: '#71717A' },
    title: { font: { family: 'Geist, system-ui, sans-serif', size: 11, color: '#A1A1AA' } },
  },
  legend: {
    orientation: 'h',
    y: 1.08,
    x: 0,
    font: { family: 'Geist, system-ui, sans-serif', size: 11, color: '#A1A1AA' },
    bgcolor: 'rgba(0,0,0,0)',
  },
  hoverlabel: {
    bgcolor: '#141418',
    bordercolor: '#2E2E36',
    font: { family: 'JetBrains Mono, monospace', size: 11, color: '#F4F4F5' },
  },
};

export const BASE_PLOTLY_CONFIG: Partial<Config> = {
  responsive: true,
  displaylogo: false,
  modeBarButtonsToRemove: ['lasso2d', 'select2d', 'autoScale2d'],
};
