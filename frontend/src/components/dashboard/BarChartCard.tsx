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
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { Skeleton } from '@/components/ui/skeleton';
import { CHART_COLORS } from './PieChartCard';
import { appLocale } from '@/lib/utils';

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
  showLegend?: boolean;
  height?: number | string;
  xAxisLabel?: string;
  yAxisLabel?: string;
  valueFormatter?: (value: number) => string;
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
  showLegend = true,
  height = 300,
  xAxisLabel,
  yAxisLabel,
  valueFormatter = (value: number) => value.toLocaleString(appLocale()),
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
              <BarChart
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
                  label={
                    yAxisLabel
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
                <Tooltip
                  formatter={(value: number) => [valueFormatter(value), '']}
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
                  <Bar
                    key={dataKey.key}
                    dataKey={dataKey.key}
                    name={dataKey.name}
                    fill={
                      dataKey.color || CHART_COLORS[index % CHART_COLORS.length]
                    }
                    stackId={stacked ? 'stack' : undefined}
                  />
                ))}
              </BarChart>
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

export default BarChartCard;
