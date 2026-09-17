'use client';

import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { format, subMonths } from 'date-fns';

// Custom components
import LineChartCard from '@/components/dashboard/LineChartCard';
import StatCard from '@/components/dashboard/StatCard';

// UI Components
import { CreditCard, FileText, Clock } from 'lucide-react';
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

import { dateFnsLocale, appLocale } from '@/lib/utils';
// Types
interface MonthlyPaymentTrend {
  month: string;
  count: number;
  amount: number;
}

interface TopPayment {
  id: string;
  supplier: {
    code: string;
    legal_name: string;
  };
  amount: number;
  payment_date: string;
  payment_method: string;
  reference: string;
  currency: string;
}

export default function PaymentsInsights() {
  const { t } = useTranslation('payment-insights');
  const [loading, setLoading] = useState(true);

  // Mock data
  const [data, setData] = useState({
    monthlyTrends: [] as MonthlyPaymentTrend[],
    topPayments: [] as TopPayment[],
    metrics: {
      totalPaidMonth: 0,
      totalInvoicedMonth: 0,
      avgPaymentTime: 0,
    },
  });

  // Load mock data
  useEffect(() => {
    // This would be an API call in production
    setTimeout(() => {
      // Generate last 12 months
      const monthlyData = Array.from({ length: 12 }).map((_, index) => {
        const date = subMonths(new Date(), 11 - index);
        const monthLabel = format(date, 'MMM yyyy', { locale: dateFnsLocale() });
        return {
          month: monthLabel,
          count: Math.floor(Math.random() * 25) + 15,
          amount: Math.floor(Math.random() * 22000000) + 8000000,
        };
      });

      setData({
        monthlyTrends: monthlyData,
        topPayments: [
          {
            id: 'pay-001',
            supplier: {
              code: 'SUP0001',
              legal_name: 'Benin Office Supplies SARL',
            },
            amount: 4500000,
            payment_date: '2024-04-15',
            payment_method: 'Bank Transfer',
            reference: 'PAY-2024-00125',
            currency: 'XOF',
          },
          {
            id: 'pay-002',
            supplier: {
              code: 'SUP0002',
              legal_name: 'Tech Hardware Imports Ltd',
            },
            amount: 3800000,
            payment_date: '2024-04-10',
            payment_method: 'Bank Transfer',
            reference: 'PAY-2024-00118',
            currency: 'XOF',
          },
          {
            id: 'pay-003',
            supplier: {
              code: 'SUP0003',
              legal_name: 'Global Logistics Services Inc.',
            },
            amount: 3200000,
            payment_date: '2024-04-05',
            payment_method: 'Check',
            reference: 'PAY-2024-00112',
            currency: 'USD',
          },
          {
            id: 'pay-004',
            supplier: {
              code: 'SUP0004',
              legal_name: 'West African Telecom Solutions',
            },
            amount: 2900000,
            payment_date: '2024-04-18',
            payment_method: 'Bank Transfer',
            reference: 'PAY-2024-00132',
            currency: 'XOF',
          },
          {
            id: 'pay-005',
            supplier: {
              code: 'SUP0005',
              legal_name: 'Corporate Training Partners Ltd',
            },
            amount: 2200000,
            payment_date: '2024-04-22',
            payment_method: 'Bank Transfer',
            reference: 'PAY-2024-00138',
            currency: 'EUR',
          },
        ],
        metrics: {
          totalPaidMonth: 22500000,
          totalInvoicedMonth: 28700000,
          avgPaymentTime: 7.5,
        },
      });

      setLoading(false);
    }, 1000);
  }, []);

  // Chart configuration with smaller text
  const chartConfig = {
    fontSize: 11,
    legendFontSize: 12,
    labelLength: 15,
  };

  const formatCurrency = (value: number) => {
    return value.toLocaleString(appLocale(), {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
  };

  return (
    <div className="space-y-6">
      {/* Top KPIs */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <StatCard
          title={t('metrics.total_paid_month')}
          value={formatCurrency(data.metrics.totalPaidMonth)}
          description={t('metrics.total_paid_month_desc')}
          icon={<CreditCard className="h-4 w-4" />}
          isLoading={loading}
        />
        <StatCard
          title={t('metrics.total_invoiced_month')}
          value={formatCurrency(data.metrics.totalInvoicedMonth)}
          description={t('metrics.total_invoiced_month_desc')}
          icon={<FileText className="h-4 w-4" />}
          isLoading={loading}
        />
        <StatCard
          title={t('metrics.avg_payment_time')}
          value={`${data.metrics.avgPaymentTime} ${t('common.days')}`}
          description={t('metrics.avg_payment_time_desc')}
          icon={<Clock className="h-4 w-4" />}
          isLoading={loading}
        />
      </div>

      {/* Middle: Monthly Payment Trends */}
      <div className="grid gap-4">
        <LineChartCard
          title={t('cards.monthly_payment_trends.title')}
          description={t('cards.monthly_payment_trends.description')}
          data={data.monthlyTrends}
          xAxisKey="month"
          dataKeys={[
            { key: 'amount', name: t('common.amount') },
            { key: 'count', name: t('common.count') },
          ]}
          isLoading={loading}
          height={350}
          valueFormatter={formatCurrency}
          config={chartConfig}
        />
      </div>

      {/* Bottom: Top Payments Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {t('cards.top_payments.title')}
          </CardTitle>
          <CardDescription>
            {t('cards.top_payments.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <Skeleton className="w-full h-[300px]" />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.supplier')}</TableHead>
                  <TableHead className="text-right">
                    {t('table.amount')}
                  </TableHead>
                  <TableHead>{t('table.payment_date')}</TableHead>
                  <TableHead>{t('table.payment_method')}</TableHead>
                  <TableHead>{t('table.reference')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.topPayments.map((payment) => (
                  <TableRow key={payment.id}>
                    <TableCell className="font-medium">
                      {payment.supplier.legal_name}
                    </TableCell>
                    <TableCell className="text-right">
                      {payment.currency} {formatCurrency(payment.amount)}
                    </TableCell>
                    <TableCell>
                      {format(new Date(payment.payment_date), 'dd MMM yyyy', { locale: dateFnsLocale() })}
                    </TableCell>
                    <TableCell>{payment.payment_method}</TableCell>
                    <TableCell>{payment.reference}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
