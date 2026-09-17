'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Skeleton } from '@/components/ui/skeleton';
import {
  axisTick,
  categoryAxis,
  compactNumber,
  fullNumber,
  gridProps,
  legendProps,
  seriesColor,
  tooltipProps,
} from './chart-theme';

interface LineChartCardProps {
  title: string;
  description?: string;
  data: Array<Record<string, any>>;
  xAxisKey: string;
  dataKeys: Array<{
    key: string;
    name: string;
    color?: string;
    strokeWidth?: number;
    yAxisId?: string;
    /** Drawn as a line (default) or as bars. */
    chartType?: 'line' | 'bar';
    type?:
      | 'monotone'
      | 'linear'
      | 'step'
      | 'stepBefore'
      | 'stepAfter'
      | 'basis'
      | 'basisOpen'
      | 'basisClosed'
      | 'natural';
  }>;
  isLoading?: boolean;
  showLegend?: boolean;
  height?: number | string;
  xAxisLabel?: string;
  yAxisLabel?: string;
  /** Tooltip value, per series. */
  valueFormatter?: (value: number, dataKey?: string) => string;
  /** Axis values: left axis and right axis (1,2 Md / 350 M by default). */
  leftAxisFormatter?: (value: number) => string;
  rightAxisFormatter?: (value: number) => string;
  animate?: boolean;
  showTwoYAxis?: boolean;
  config?: {
    fontSize?: number;
    legendFontSize?: number;
    labelLength?: number;
  };
  className?: string;
}

/** Lines (and optional bars) over categories such as months; one or two value axes. */
const LineChartCard: React.FC<LineChartCardProps> = ({
  title,
  description,
  data,
  xAxisKey,
  dataKeys,
  isLoading = false,
  showLegend,
  height = 300,
  valueFormatter = (value: number) => fullNumber(value),
  leftAxisFormatter = compactNumber,
  rightAxisFormatter = compactNumber,
  animate = true,
  showTwoYAxis = false,
  config,
  className,
}) => {
  const { t } = useTranslation('common');
  const legend = showLegend ?? dataKeys.length > 1;
  const manyPoints = data.length > 24;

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
          <div className="w-full" style={{ height }}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={data} margin={{ top: 8, right: showTwoYAxis ? 4 : 16, left: 4, bottom: 4 }}>
                <CartesianGrid {...gridProps} />
                <XAxis dataKey={xAxisKey} {...categoryAxis(data.length, config?.labelLength || 14)} />
                <YAxis
                  yAxisId="left"
                  tickFormatter={leftAxisFormatter}
                  tick={axisTick}
                  axisLine={false}
                  tickLine={false}
                  width={64}
                />
                {showTwoYAxis && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tickFormatter={rightAxisFormatter}
                    tick={axisTick}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                    allowDecimals={false}
                  />
                )}
                <Tooltip
                  {...tooltipProps}
                  formatter={(value: number, name: string, item: any) => [valueFormatter(value, item?.dataKey), name]}
                />
                {legend && <Legend verticalAlign="top" align="center" {...legendProps} />}
                {dataKeys.map((dataKey, index) => {
                  const color = dataKey.color || seriesColor(index);
                  const axis = showTwoYAxis ? dataKey.yAxisId || 'left' : 'left';
                  return dataKey.chartType === 'bar' ? (
                    <Bar
                      key={dataKey.key}
                      dataKey={dataKey.key}
                      name={dataKey.name}
                      fill={color}
                      yAxisId={axis}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={40}
                      isAnimationActive={animate}
                    />
                  ) : (
                    <Line
                      key={dataKey.key}
                      type={dataKey.type || 'linear'}
                      dataKey={dataKey.key}
                      name={dataKey.name}
                      stroke={color}
                      strokeWidth={dataKey.strokeWidth || 2.5}
                      dot={manyPoints ? false : { r: 3, fill: color, strokeWidth: 0 }}
                      activeDot={{ r: 5 }}
                      isAnimationActive={animate}
                      yAxisId={axis}
                    />
                  );
                })}
              </ComposedChart>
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

export default LineChartCard;
