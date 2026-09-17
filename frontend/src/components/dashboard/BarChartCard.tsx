'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { Skeleton } from '@/components/ui/skeleton';
import {
  axisLine,
  axisTick,
  categoryAxis,
  compactNumber,
  fullNumber,
  gridProps,
  labelWidth,
  legendProps,
  seriesColor,
  tooltipProps,
  truncate,
} from './chart-theme';

interface BarChartCardProps {
  title: string;
  description?: string;
  data: Array<Record<string, any>>;
  xAxisKey: string;
  dataKeys: Array<{
    key: string;
    name: string;
    color?: string;
  }>;
  isLoading?: boolean;
  stacked?: boolean;
  /** Legend; shown by default when there is more than one series. */
  showLegend?: boolean;
  /** Bars drawn horizontally, labels on the left (long names). */
  horizontal?: boolean;
  height?: number | string;
  xAxisLabel?: string;
  yAxisLabel?: string;
  /** Tooltip value (full number by default). */
  valueFormatter?: (value: number) => string;
  /** Axis value (1,2 Md / 350 M by default). */
  axisFormatter?: (value: number) => string;
  config?: {
    fontSize?: number;
    legendFontSize?: number;
    labelLength?: number;
  };
  className?: string;
}

const BarChartCard: React.FC<BarChartCardProps> = ({
  title,
  description,
  data,
  xAxisKey,
  dataKeys,
  isLoading = false,
  stacked = false,
  showLegend,
  horizontal = false,
  height = 300,
  valueFormatter = fullNumber,
  axisFormatter = compactNumber,
  config,
  className,
}) => {
  const { t } = useTranslation('common');
  const legend = showLegend ?? dataKeys.length > 1;
  const labelLength = config?.labelLength || (horizontal ? 32 : 14);
  const labels = data.map((row) => truncate(row[xAxisKey], labelLength));
  const chartHeight = horizontal && typeof height === 'number' ? Math.max(height, data.length * 38 + 40) : height;

  const header = (
    <CardHeader>
      <CardTitle className="text-lg">{title}</CardTitle>
      {description && <CardDescription>{description}</CardDescription>}
    </CardHeader>
  );

  if (isLoading) {
    return (
      <Card className={className}>
        {header}
        <CardContent>
          <Skeleton className="w-full" style={{ height }} />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      {header}
      <CardContent>
        {data.length > 0 ? (
          <div className="w-full" style={{ height: chartHeight }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={data}
                layout={horizontal ? 'vertical' : 'horizontal'}
                margin={{ top: 8, right: 24, left: 4, bottom: 4 }}
                barCategoryGap={horizontal ? '22%' : '28%'}>
                <CartesianGrid {...gridProps} vertical={horizontal} horizontal={!horizontal} />
                {horizontal
                  ? <XAxis key="x" type="number" tickFormatter={axisFormatter} tick={axisTick} axisLine={axisLine} tickLine={false} />
                  : <XAxis key="x" dataKey={xAxisKey} {...categoryAxis(data.length, labelLength)} />}
                {horizontal
                  ? <YAxis key="y" type="category" dataKey={xAxisKey} width={labelWidth(labels)} tick={axisTick} tickFormatter={(label) => truncate(label, labelLength)} axisLine={axisLine} tickLine={false} />
                  : <YAxis key="y" tickFormatter={axisFormatter} tick={axisTick} axisLine={false} tickLine={false} width={64} />}
                <Tooltip
                  {...tooltipProps}
                  formatter={(value: number, name: string) => [valueFormatter(value), name]}
                />
                {legend && <Legend verticalAlign="top" align="center" {...legendProps} />}
                {dataKeys.map((dataKey, index) => (
                  <Bar
                    key={dataKey.key}
                    dataKey={dataKey.key}
                    name={dataKey.name}
                    fill={dataKey.color || seriesColor(index)}
                    stackId={stacked ? 'stack' : undefined}
                    radius={stacked ? 0 : horizontal ? [0, 4, 4, 0] : [4, 4, 0, 0]}
                    maxBarSize={48}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex items-center justify-center" style={{ height }}>
            <p className="text-muted-foreground">{t('no_data_available')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default BarChartCard;
