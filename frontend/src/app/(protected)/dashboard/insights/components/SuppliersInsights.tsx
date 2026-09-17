'use client';
import { appLocale } from '@/lib/utils';

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import axios from 'axios';

// Custom components
import BarChartCard from '@/components/dashboard/BarChartCard';
import StatCard from '@/components/dashboard/StatCard';

// UI Components
import { Users, AlertCircle, CreditCard } from 'lucide-react';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { API_BASE } from '@/lib/config';

// Types
interface SupplierExposure {
  id: string;
  legal_name: string;
  amount: number;
  credit_limit: number | null;
  percentage_used: number | null;
}

interface SupplierCreditLimit {
  id: string;
  legal_name: string;
  credit_limit: number;
  current_exposure: number;
  percentage_used: number;
}

interface SupplierPaymentDelay {
  id: string;
  legal_name: string;
  avg_days_overdue: number;
}

interface SupplierInsightsData {
  hasCreditLimits?: boolean;
  topSuppliersByExposure: SupplierExposure[];
  suppliersExceedingCreditLimit: SupplierCreditLimit[];
  suppliersWithHighDelay: SupplierPaymentDelay[];
  metrics: {
    totalActiveSuppliers: number;
    totalOutstandingAmount: number;
    creditLimitUsagePercentage: number | null;
  };
}

export default function SuppliersInsights({ year = 'all' }: { year?: string }) {
  const { t } = useTranslation('supplier-insights');
  const [loading, setLoading] = useState(true);

  // Initialize with empty data structure
  const [data, setData] = useState<SupplierInsightsData>({
    topSuppliersByExposure: [],
    suppliersExceedingCreditLimit: [],
    suppliersWithHighDelay: [],
    metrics: {
      totalActiveSuppliers: 0,
      totalOutstandingAmount: 0,
      creditLimitUsagePercentage: 0,
    },
  });

  // Load real data from the API
  useEffect(() => {
    const fetchInsights = async () => {
      try {
        setLoading(true);
        const response = await axios.get(
          `${API_BASE}/api/invoicing/dashboard/supplier-insights/`,
          {
            withCredentials: true,
            params: { year },
          }
        );

        setData(response.data);
      } catch (error) {
        console.error('Failed to fetch supplier insights data:', error);
        toast.error(t('errors.fetch_failed'), {
          description: t('errors.fetch_description'),
        });
      } finally {
        setLoading(false);
      }
    };

    fetchInsights();
  }, [t, year]);

  // Chart configuration with smaller text
  const chartConfig = {
    fontSize: 11,
    legendFontSize: 12,
    labelLength: 16,
  };

  const formatCurrency = (value: number) => {
    return value.toLocaleString(appLocale(), {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
  };

  // Prepare data for bar chart
  const barChartData = data.topSuppliersByExposure.map((supplier) => ({
    supplier: supplier.legal_name,
    amount: supplier.amount,
    // Add property for color coding based on credit limit usage
    highRisk: supplier.percentage_used && supplier.percentage_used > 80,
  }));

  // No supplier has a credit limit: the credit sections would only show zeros
  const hasLimits = !!data.hasCreditLimits;

  return (
    <div className="space-y-6">
      {/* Top KPIs */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title={t('metrics.total_active_suppliers')}
          value={data.metrics.totalActiveSuppliers.toString()}
          description={t('metrics.total_active_suppliers_desc')}
          icon={<Users className="h-4 w-4" />}
          isLoading={loading}
        />
        <StatCard
          title={t('metrics.total_outstanding_amount')}
          value={formatCurrency(data.metrics.totalOutstandingAmount)}
          description={t('metrics.total_outstanding_amount_desc')}
          icon={<CreditCard className="h-4 w-4" />}
          isLoading={loading}
        />
        {hasLimits && (
          <StatCard
            title={t('metrics.credit_limit_usage')}
            value={`${(data.metrics.creditLimitUsagePercentage ?? 0).toFixed(1)}%`}
            description={t('metrics.credit_limit_usage_desc')}
            icon={<AlertCircle className="h-4 w-4" />}
            isLoading={loading}
            variant={
              (data.metrics.creditLimitUsagePercentage ?? 0) > 80 ? 'warning' : 'default'
            }
          />
        )}
      </div>

      {/* Middle: Exposure & Risk */}
      <div className={`grid gap-4 ${hasLimits ? 'md:grid-cols-2' : ''}`}>
        {/* Top 5 Suppliers by Exposure */}
        <BarChartCard
          title={t('cards.top_suppliers_exposure.title')}
          description={t('cards.top_suppliers_exposure.description')}
          data={barChartData}
          xAxisKey="supplier"
          dataKeys={[
            {
              key: 'amount',
              name: t('common.amount'),
              // Color bar based on risk level
              color: '#4f46e5',
            },
          ]}
          isLoading={loading}
          height={350}
          valueFormatter={formatCurrency}
          config={chartConfig}
        />

        {/* Suppliers Exceeding Credit Limit (only when limits are set) */}
        {hasLimits && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">
              {t('cards.credit_limit_exceeded.title')}
            </CardTitle>
            <CardDescription>
              {t('cards.credit_limit_exceeded.description')}
            </CardDescription>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="w-full h-[300px]" />
            ) : data.suppliersExceedingCreditLimit.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('table.supplier')}</TableHead>
                    <TableHead className="text-right">
                      {t('table.credit_limit')}
                    </TableHead>
                    <TableHead className="text-right">
                      {t('table.current_exposure')}
                    </TableHead>
                    <TableHead className="text-right">
                      {t('table.percentage_used')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.suppliersExceedingCreditLimit.map((supplier) => (
                    <TableRow key={supplier.id}>
                      <TableCell className="font-medium">
                        {supplier.legal_name}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(supplier.credit_limit)}
                      </TableCell>
                      <TableCell className="text-right">
                        {formatCurrency(supplier.current_exposure)}
                      </TableCell>
                      <TableCell className="text-right text-red-600 font-semibold">
                        {supplier.percentage_used.toFixed(1)}%
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <div className="flex items-center justify-center h-[300px]">
                <p className="text-muted-foreground">
                  {t('cards.credit_limit_exceeded.empty')}
                </p>
              </div>
            )}
          </CardContent>
        </Card>
        )}
      </div>

      {/* Bottom: Payment Terms Risk */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('cards.payment_delay.title')}
          </CardTitle>
          <CardDescription>
            {t('cards.payment_delay.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="w-full h-[300px]" />
          ) : data.suppliersWithHighDelay.length > 0 ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.supplier')}</TableHead>
                  <TableHead className="text-right">
                    {t('table.avg_days_overdue')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.suppliersWithHighDelay.map((supplier) => (
                  <TableRow key={supplier.id}>
                    <TableCell className="font-medium">
                      {supplier.legal_name}
                    </TableCell>
                    <TableCell className="text-right">
                      {supplier.avg_days_overdue.toFixed(1)} {t('common.days')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="flex items-center justify-center h-[300px]">
              <p className="text-muted-foreground">
                {t('cards.payment_delay.empty')}
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
