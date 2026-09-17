'use client';

import React from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { PieChart, Pie, Cell, Label, ResponsiveContainer, Legend, Tooltip } from 'recharts';
import { Skeleton } from '@/components/ui/skeleton';
import { PALETTE, compactNumber, fullNumber, legendProps, tooltipProps, truncate } from './chart-theme';
import { appLocale, localNumber } from '@/lib/utils';

/** Kept for existing imports: the brand palette. */
export const CHART_COLORS = PALETTE;

interface PieChartCardProps {
  title: string;
  description?: string;
  data: Array<{
    name: string;
    value: number;
    color?: string;
  }>;
  nameKey?: string;
  dataKey?: string;
  isLoading?: boolean;
  innerRadius?: number;
  outerRadius?: number;
  showLegend?: boolean;
  /** Value shown in the tooltip and in the centre (count by default). */
  valueFormatter?: (value: number) => string;
  /** Short value shown in the centre of the ring. */
  centerFormatter?: (value: number) => string;
  config?: {
    fontSize?: number;
    legendFontSize?: number;
    labelLength?: number;
  };
  className?: string;
}

/** Ring chart: share of each item, total in the centre. */
const PieChartCard: React.FC<PieChartCardProps> = ({
  title,
  description,
  data,
  dataKey = 'value',
  isLoading = false,
  innerRadius = 58,
  outerRadius = 84,
  showLegend = true,
  valueFormatter = fullNumber,
  centerFormatter = compactNumber,
  config,
  className,
}) => {
  const { t } = useTranslation('common');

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
          <div className="flex items-center justify-center w-full h-72">
            <Skeleton className="h-[170px] w-[170px] rounded-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  const chartData = data
    .filter((item) => item.value > 0)
    .map((item) => ({ ...item, displayName: truncate(item.name, config?.labelLength || 28) }));
  const total = chartData.reduce((sum, item) => sum + item.value, 0);
  const percent = (value: number) =>
    `${localNumber((value / (total || 1)) * 100, { maximumFractionDigits: 0 })} %`;

  return (
    <Card className={className}>
      {header}
      <CardContent>
        {chartData.length > 0 ? (
          <div className="w-full h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="50%"
                  innerRadius={innerRadius}
                  outerRadius={outerRadius}
                  paddingAngle={chartData.length > 1 ? 2 : 0}
                  dataKey={dataKey}
                  nameKey="displayName"
                  stroke="var(--card)"
                  strokeWidth={2}
                  labelLine={false}
                  label={({ percent: share, x, y, textAnchor }) =>
                    share >= 0.04 ? (
                      <text x={x} y={y} textAnchor={textAnchor} dominantBaseline="central"
                        fill="var(--muted-foreground)" fontSize={11}>
                        {`${Math.round(share * 100)} %`}
                      </text>
                    ) : null
                  }>
                  {chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color || PALETTE[index % PALETTE.length]} />
                  ))}
                  <Label
                    position="center"
                    content={({ viewBox }: any) => (
                      <text x={viewBox?.cx} y={viewBox?.cy} textAnchor="middle" dominantBaseline="central">
                        <tspan x={viewBox?.cx} dy="-0.4em" fontSize={20} fontWeight={700} fill="var(--foreground)">
                          {centerFormatter(total)}
                        </tspan>
                        <tspan x={viewBox?.cx} dy="1.5em" fontSize={11} fill="var(--muted-foreground)">
                          {t('total')}
                        </tspan>
                      </text>
                    )}
                  />
                </Pie>
                <Tooltip
                  {...tooltipProps}
                  formatter={(value: number, name: string) => [`${valueFormatter(value)} (${percent(value)})`, name]}
                />
                {showLegend && <Legend verticalAlign="bottom" align="center" {...legendProps} />}
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex items-center justify-center w-full h-72">
            <p className="text-muted-foreground">{t('no_data_available')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default PieChartCard;
