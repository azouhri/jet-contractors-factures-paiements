/**
 * One look for every dashboard chart (Recharts): brand palette from globals.css, readable axes
 * (1,2 Md / 350 M / 12 k), full amounts in tooltips, every month shown on month axes.
 */
import type { CSSProperties } from 'react';

import { appLocale, localNumber } from '@/lib/utils';

/** Series colours, in order: the first series of every chart has the same colour. */
export const PALETTE = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-5)',
  'var(--chart-6)',
  'var(--chart-7)',
  'var(--chart-8)',
  'var(--chart-4)',
];

/** Colours with a meaning (late, paid, warning, neutral). */
export const SEMANTIC = {
  danger: 'var(--destructive)',
  success: 'var(--success)',
  warning: 'var(--warning)',
  neutral: 'var(--chart-4)',
};

export const seriesColor = (index: number) => PALETTE[index % PALETTE.length];

export const axisTick = { fontSize: 11, fill: 'var(--muted-foreground)' };
export const axisLine = { stroke: 'var(--border)' };
export const gridProps = { strokeDasharray: '3 3', stroke: 'var(--border)', vertical: false };

export const tooltipProps = {
  contentStyle: {
    backgroundColor: 'var(--popover)',
    border: '1px solid var(--border)',
    borderRadius: 8,
    color: 'var(--popover-foreground)',
    fontSize: 12,
    boxShadow: '0 4px 12px rgb(0 0 0 / 0.15)',
  } as CSSProperties,
  labelStyle: { color: 'var(--popover-foreground)', fontWeight: 600, marginBottom: 4 } as CSSProperties,
  itemStyle: { color: 'var(--popover-foreground)', padding: 0 } as CSSProperties,
  cursor: { fill: 'var(--muted)', opacity: 0.5 },
};

export const legendProps = {
  iconType: 'circle' as const,
  iconSize: 9,
  wrapperStyle: { fontSize: 12, color: 'var(--muted-foreground)', paddingBottom: 8 } as CSSProperties,
};

const english = () => appLocale().startsWith('en');

/** Short number for axes and labels: 1,25 Md · 350 M · 12 k (English: 1.25 B · 350 M · 12 k). */
export function compactNumber(value?: number | null): string {
  const n = Number(value) || 0;
  const abs = Math.abs(n);
  const format = (v: number, digits: number) =>
    localNumber(v, { maximumFractionDigits: digits });
  if (abs >= 1e9) return `${format(n / 1e9, 2)} ${english() ? 'B' : 'Md'}`;
  if (abs >= 1e6) return `${format(n / 1e6, abs >= 1e8 ? 0 : 1)} M`;
  if (abs >= 1e3) return `${format(n / 1e3, abs >= 1e5 ? 0 : 1)} k`;
  return format(n, 0);
}

/** Whole number in the UI language (thousand separators). */
export const fullNumber = (value?: number | null) =>
  localNumber(Math.round(Number(value) || 0));

/** Full amount with currency, for tooltips and tables. */
export const money = (value?: number | null) => `${fullNumber(value)} XOF`;

export const truncate = (label: unknown, length = 18) => {
  const text = String(label ?? '');
  return text.length > length ? `${text.slice(0, length - 1)}…` : text;
};

/**
 * Category axis: every label shown when there are few, slanted when they are many,
 * so months are never skipped.
 */
export function categoryAxis(count: number, maxLabel = 14) {
  const slanted = count > 8;
  return {
    interval: count <= 24 ? 0 : ('preserveStartEnd' as const),
    angle: slanted ? -35 : 0,
    textAnchor: slanted ? ('end' as const) : ('middle' as const),
    height: slanted ? 56 : 30,
    tick: axisTick,
    tickFormatter: (label: unknown) => truncate(label, maxLabel),
    axisLine,
    tickLine: false,
  };
}

/** Width of the label column of a horizontal bar chart. */
export const labelWidth = (labels: unknown[], max = 220) =>
  Math.min(max, Math.max(80, ...labels.map((l) => String(l ?? '').length * 6.5 + 12)));
