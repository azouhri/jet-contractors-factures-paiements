'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { Skeleton } from '@/components/ui/skeleton';
import { CHART_COLORS } from './PieChartCard';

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
  valueFormatter?: (value: number, dataKey?: string) => string;
  animate?: boolean;
  showTwoYAxis?: boolean;
  config?: {
    fontSize?: number;
    legendFontSize?: number;
    labelLength?: number;
  };
  className?: string;
}

const LineChartCard: React.FC<LineChartCardProps> = ({
  title,
  description,
  data,
  xAxisKey,
  dataKeys,
  isLoading = false,
  showLegend = true,
  height = 300,
  xAxisLabel,
  yAxisLabel,
  valueFormatter = (value: number) => value.toLocaleString(),
  animate = true,
  showTwoYAxis = false,
  config,
  className,
}) => {
  const { t } = useTranslation('common');

  if (isLoading) {
    return (
      <Card className={className}>
        <CardHeader>
          <CardTitle className="text-lg">{title}</CardTitle>
          {description && <CardDescription>{description}</CardDescription>}
        </CardHeader>
        <CardContent>
          <div
            className="w-full"
            style={{ height }}>
            <Skeleton className="w-full h-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  // Apply label formatting with configured length limit if needed
  const formatLabel = (label: string) => {
    if (config?.labelLength && label.length > config.labelLength) {
      return `${label.substring(0, config.labelLength)}...`;
    }
    return label;
  };

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        {data.length > 0 ? (
          <div
            className="w-full"
            style={{ height }}>
            <ResponsiveContainer
              width="100%"
              height="100%">
              <LineChart
                data={data}
                margin={{ top: 10, right: 30, left: 20, bottom: 40 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  opacity={0.3}
                />
                <XAxis
                  dataKey={xAxisKey}
                  label={
                    xAxisLabel
                      ? {
                          value: xAxisLabel,
                          position: 'insideBottom',
                          offset: -10,
                          style: { fontSize: config?.fontSize || 12 },
                        }
                      : undefined
                  }
                  tick={{ fontSize: config?.fontSize || 12 }}
                  tickFormatter={formatLabel}
                />
                <YAxis
                  yAxisId="left"
                  label={
                    yAxisLabel && !showTwoYAxis
                      ? {
                          value: yAxisLabel,
                          angle: -90,
                          position: 'insideLeft',
                          style: { fontSize: config?.fontSize || 12 },
                        }
                      : undefined
                  }
                  tick={{ fontSize: config?.fontSize || 12 }}
                />
                {showTwoYAxis && (
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    tick={{ fontSize: config?.fontSize || 12 }}
                  />
                )}
                <Tooltip
                  formatter={(value: number, name: string, props: any) => {
                    const dataKey = props.dataKey;
                    return [
                      typeof valueFormatter === 'function'
                        ? valueFormatter(value, dataKey)
                        : value.toLocaleString(),
                      name,
                    ];
                  }}
                  contentStyle={{ fontSize: config?.fontSize || 12 }}
                  labelFormatter={formatLabel}
                />
                {showLegend && (
                  <Legend
                    layout="horizontal"
                    verticalAlign="top"
                    align="center"
                    wrapperStyle={{
                      fontSize: config?.legendFontSize || 12,
                      paddingBottom: '10px',
                    }}
                  />
                )}
                {dataKeys.map((dataKey, index) => (
                  <Line
                    key={dataKey.key}
                    type={dataKey.type || 'monotone'}
                    dataKey={dataKey.key}
                    name={dataKey.name}
                    stroke={
                      dataKey.color || CHART_COLORS[index % CHART_COLORS.length]
                    }
                    strokeWidth={dataKey.strokeWidth || 2}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                    isAnimationActive={animate}
                    yAxisId={dataKey.yAxisId || 'left'}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div
            className="flex items-center justify-center"
            style={{ height }}>
            <p className="text-muted-foreground">{t('no_data_available')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default LineChartCard;
