'use client';

import { useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Info } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import {
  PALETTE,
  axisLine,
  axisTick as axisStyle,
  categoryAxis,
  compactNumber,
  gridProps,
  labelWidth,
  legendProps,
  tooltipProps,
  truncate,
} from '@/components/dashboard/chart-theme';
import { API_BASE } from '@/lib/config';
import { appLocale, formatDate, formatDateTime, localNumber } from '@/lib/utils';

export interface AsOf {
  available: boolean;
  year?: number | null;
  allYears?: boolean;
  folder?: string;
  fiscalYear?: number;
  lastEntryDate?: string;
  importedAt?: string;
  hasOpeningEntries?: boolean;
}

/** Year filter value: "all" or a year ("2025"). */
export type YearFilter = string;
export const ALL_YEARS = 'all';

/** Query parameters of the year filter. */
export const yearParams = (year: YearFilter) => ({ year: year || ALL_YEARS });

/** Loads /api/invoicing/kpi/<section>/ for the selected year. */
export function useKpi<T>(section: string, year: YearFilter = ALL_YEARS) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true);
    axios
      .get(`${API_BASE}/api/invoicing/kpi/${section}/`, { withCredentials: true, params: yearParams(year) })
      .then((response) => active && setData(response.data))
      .catch(() => active && setFailed(true))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [section, year]);
  return { data, loading, failed };
}

export const fcfa = (value?: number | null) =>
  `${localNumber(Math.round(value || 0))} XOF`;

export const compact = compactNumber;

/** "2025-03" -> "mars 2025" (UI language). */
export const monthName = (key: string) => {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (!match) return key;
  return new Intl.DateTimeFormat(appLocale(), { month: 'short', year: 'numeric' }).format(
    new Date(Number(match[1]), Number(match[2]) - 1, 1)
  );
};

export const percent = (value?: number | null) =>
  value === null || value === undefined ? '—' : `${localNumber(value, { maximumFractionDigits: 1 })} %`;

/** "How is this calculated" button. */
export function KpiInfo({ text }: { text: string }) {
  const { t } = useTranslation('kpi');
  return (
    <Popover>
      <PopoverTrigger
        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label={t('common.how')}>
        <Info className="h-4 w-4" />
      </PopoverTrigger>
      <PopoverContent className="max-w-sm text-sm leading-relaxed">
        <p className="font-semibold mb-1">{t('common.how')}</p>
        <p className="text-muted-foreground">{text}</p>
      </PopoverContent>
    </Popover>
  );
}

/** "Données au ..." label, or a warning when no Hypersoft folder has been imported. */
export function DataAsOf({ asOf }: { asOf?: AsOf | null }) {
  const { t } = useTranslation('kpi');
  if (!asOf) return null;
  if (!asOf.available) {
    return (
      <Alert>
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>{t('common.no_data_title')}</AlertTitle>
        <AlertDescription>
          {asOf.year ? t('common.no_data_year', { year: asOf.year }) : t('common.no_data')}
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      {asOf.allYears && <span className="font-semibold">{t('common.all_years_note')}</span>}
      <span>
        {t('common.as_of', {
          date: formatDate(asOf.lastEntryDate),
          folder: asOf.folder,
          imported: formatDateTime(asOf.importedAt),
        })}
      </span>
      {asOf.hasOpeningEntries === false && (
        <span className="text-amber-600 dark:text-amber-400">{t('common.no_opening')}</span>
      )}
    </div>
  );
}

/** Card with a title, an explanation popover and optional description. */
export function KpiCard({
  title,
  info,
  description,
  children,
  className,
}: {
  title: string;
  info?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base font-bold">{title}</CardTitle>
          {info && <KpiInfo text={info} />}
        </div>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

/** Big figure with a label, for KPI rows. */
export function Figure({
  label,
  value,
  hint,
  info,
  tone = 'default',
}: {
  label: string;
  value: string;
  hint?: string;
  info?: string;
  tone?: 'default' | 'danger' | 'success' | 'warning';
}) {
  const color = {
    default: 'text-foreground',
    danger: 'text-destructive',
    success: 'text-success',
    warning: 'text-warning',
  }[tone];
  return (
    <Card>
      <CardContent className="pt-5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm text-muted-foreground">{label}</p>
          {info && <KpiInfo text={info} />}
        </div>
        <p className={`mt-1 text-2xl font-black tracking-tight ${color}`}>{value}</p>
        {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export function LoadingBlock() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}

export function LoadFailed() {
  const { t } = useTranslation('kpi');
  return (
    <Alert variant="destructive">
      <AlertTriangle className="h-4 w-4" />
      <AlertTitle>{t('common.load_failed')}</AlertTitle>
    </Alert>
  );
}

export function EmptyState({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>;
}

export const SERIES = PALETTE;

type Series = { key: string; name: string; color?: string };

/** Bar chart in XOF (compact axis, full amounts in the tooltip). */
export function KpiBars({
  data,
  xKey,
  series,
  height = 280,
  stacked = false,
  horizontal = false,
  onBarClick,
}: {
  data: Array<Record<string, unknown>>;
  xKey: string;
  series: Series[];
  height?: number;
  stacked?: boolean;
  horizontal?: boolean;
  onBarClick?: (row: Record<string, unknown>) => void;
}) {
  const labels = data.map((row) => truncate(row[xKey], 30));
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart
        data={data}
        layout={horizontal ? 'vertical' : 'horizontal'}
        margin={{ top: 4, left: 4, right: 20, bottom: 4 }}
        barCategoryGap={horizontal ? '22%' : '28%'}
        stackOffset={stacked ? 'sign' : undefined}>
        <CartesianGrid {...gridProps} vertical={horizontal} horizontal={!horizontal} />
        {horizontal
          ? <XAxis key="x" type="number" tickFormatter={compact} tick={axisStyle} axisLine={axisLine} tickLine={false} />
          : <XAxis key="x" dataKey={xKey} {...categoryAxis(data.length)} />}
        {horizontal
          ? <YAxis key="y" type="category" dataKey={xKey} width={labelWidth(labels)} tick={axisStyle} tickFormatter={(label) => truncate(label, 30)} axisLine={axisLine} tickLine={false} />
          : <YAxis key="y" tickFormatter={compact} tick={axisStyle} width={64} axisLine={false} tickLine={false} />}
        {stacked && <ReferenceLine {...(horizontal ? { x: 0 } : { y: 0 })} stroke="var(--muted-foreground)" />}
        <Tooltip {...tooltipProps} formatter={(value: number, name: string) => [fcfa(value), name]} />
        {series.length > 1 && <Legend verticalAlign="top" {...legendProps} />}
        {series.map((s, index) => (
          <Bar
            key={s.key}
            dataKey={s.key}
            name={s.name}
            fill={s.color || SERIES[index % SERIES.length]}
            stackId={stacked ? 'stack' : undefined}
            radius={stacked ? 0 : horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
            maxBarSize={48}
            cursor={onBarClick ? 'pointer' : undefined}
            onClick={onBarClick ? (entry: { payload?: Record<string, unknown> }) => entry.payload && onBarClick(entry.payload) : undefined}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Line chart; `format` formats the values (XOF by default). */
export function KpiLines({
  data,
  xKey,
  series,
  height = 280,
  format = fcfa,
  axisFormat = compact,
  zeroLine = false,
}: {
  data: Array<Record<string, unknown>>;
  xKey: string;
  series: Series[];
  height?: number;
  format?: (value: number) => string;
  axisFormat?: (value: number) => string;
  zeroLine?: boolean;
}) {
  const daily = data.length > 24;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 4, left: 4, right: 20, bottom: 4 }}>
        <CartesianGrid {...gridProps} />
        <XAxis
          dataKey={xKey}
          {...categoryAxis(data.length)}
          {...(daily ? { interval: 'preserveStartEnd' as const, minTickGap: 28, angle: 0, textAnchor: 'middle' as const, height: 30 } : {})}
        />
        <YAxis
          tickFormatter={axisFormat}
          tick={axisStyle}
          width={64}
          axisLine={false}
          tickLine={false}
          domain={zeroLine ? [(min: number) => Math.min(min, 0), (max: number) => Math.max(max, 0)] : ['auto', 'auto']}
        />
        {zeroLine && <ReferenceLine y={0} stroke="var(--destructive)" strokeDasharray="4 4" />}
        <Tooltip {...tooltipProps} formatter={(value: number, name: string) => [format(value), name]} />
        {series.length > 1 && <Legend verticalAlign="top" {...legendProps} />}
        {series.map((s, index) => {
          const color = s.color || SERIES[index % SERIES.length];
          return (
            <Line
              key={s.key}
              type="linear"
              dataKey={s.key}
              name={s.name}
              stroke={color}
              strokeWidth={2.5}
              dot={daily ? false : { r: 3, fill: color, strokeWidth: 0 }}
              activeDot={{ r: 5 }}
              connectNulls
            />
          );
        })}
      </LineChart>
    </ResponsiveContainer>
  );
}
