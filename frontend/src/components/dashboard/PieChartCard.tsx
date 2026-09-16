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
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Legend,
  Tooltip,
  Sector,
} from 'recharts';
import { Skeleton } from '@/components/ui/skeleton';

// Define color palette for charts (Tailwind colors) - using more distinct colors
export const CHART_COLORS = [
  '#0ea5e9', // sky-500 (blue)
  '#f43f5e', // rose-500 (red)
  '#8b5cf6', // violet-500 (purple)
  '#22c55e', // green-500 (green)
  '#f97316', // orange-500 (orange)
  '#f59e0b', // amber-500 (amber)
  '#14b8a6', // teal-500 (teal)
  '#ec4899', // pink-500 (pink)
  '#6366f1', // indigo-500 (indigo)
  '#84cc16', // lime-500 (lime)
  '#ef4444', // red-500 (bright red)
  '#3b82f6', // blue-500 (bright blue)
  '#a855f7', // purple-500 (bright purple)
  '#10b981', // emerald-500 (emerald)
  '#d946ef', // fuchsia-500 (fuchsia)
  '#eab308', // yellow-500 (yellow)
];

// Custom rendering function for pie labels
const renderActiveShape = (props: any) => {
  const {
    cx,
    cy,
    midAngle,
    innerRadius,
    outerRadius,
    startAngle,
    endAngle,
    fill,
    percent,
    name,
  } = props;
  const sin = Math.sin((-midAngle * Math.PI) / 180);
  const cos = Math.cos((-midAngle * Math.PI) / 180);
  const sx = cx + (outerRadius + 10) * cos;
  const sy = cy + (outerRadius + 10) * sin;
  const textAnchor = cos >= 0 ? 'start' : 'end';

  return (
    <g>
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius}
        outerRadius={outerRadius}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
      />
      <text
        x={sx}
        y={sy}
        textAnchor={textAnchor}
        fill="#333333"
        fontSize={11}
        fontWeight="500">
        {`${(percent * 100).toFixed(0)}%`}
      </text>
    </g>
  );
};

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
  config?: {
    fontSize?: number;
    legendFontSize?: number;
    labelLength?: number;
  };
  className?: string;
}

const PieChartCard: React.FC<PieChartCardProps> = ({
  title,
  description,
  data,
  nameKey = 'name',
  dataKey = 'value',
  isLoading = false,
  innerRadius = 45,
  outerRadius = 70,
  showLegend = true,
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
          <div className="flex items-center justify-center w-full h-64">
            <Skeleton className="h-[200px] w-[200px] rounded-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  // Filter out zero values
  const filteredData = data.filter((item) => item.value > 0);

  // Prepare data with truncated names for the legend if needed
  const chartData = filteredData.map((item) => {
    let displayName = item.name;
    if (config?.labelLength && displayName.length > config.labelLength) {
      displayName = `${displayName.substring(0, config.labelLength)}...`;
    }
    return { ...item, displayName };
  });

  // Calculate total for percentage
  const total = chartData.reduce((sum, item) => sum + item.value, 0);

  // Custom renderer for the tooltip to show value and percentage
  const customTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      const percent = Math.round((data.value / total) * 100);

      return (
        <div className="bg-white p-2 border border-gray-200 shadow-sm text-xs font-medium">
          <p className="mb-1">{data.name}</p>
          <p>{`${data.value.toLocaleString()} (${percent}%)`}</p>
        </div>
      );
    }
    return null;
  };

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-lg">{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <CardContent>
        {chartData.length > 0 ? (
          <div className="w-full h-64">
            <ResponsiveContainer
              width="100%"
              height="100%">
              <PieChart margin={{ top: 5, right: 5, bottom: 5, left: 5 }}>
                <Pie
                  data={chartData}
                  cx="50%"
                  cy="45%"
                  innerRadius={innerRadius}
                  outerRadius={outerRadius}
                  paddingAngle={3}
                  dataKey={dataKey}
                  nameKey="displayName"
                  activeShape={renderActiveShape}
                  labelLine={false}
                  label={({ percent }) => `${(percent * 100).toFixed(0)}%`}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={
                        entry.color || CHART_COLORS[index % CHART_COLORS.length]
                      }
                    />
                  ))}
                </Pie>

                <Tooltip content={customTooltip} />

                {showLegend && (
                  <Legend
                    layout="horizontal"
                    verticalAlign="top"
                    align="center"
                    wrapperStyle={{
                      fontSize: config?.legendFontSize || 12,
                      paddingBottom: '15px',
                      width: '90%',
                      margin: '0 auto',
                    }}
                    iconSize={12}
                    iconType="circle"
                  />
                )}
              </PieChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="flex items-center justify-center w-full h-64">
            <p className="text-muted-foreground">{t('no_data_available')}</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
};

export default PieChartCard;
