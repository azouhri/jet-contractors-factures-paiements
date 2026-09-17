'use client';
import { useState, useEffect, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import axios from 'axios';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  LabelList,
} from 'recharts';

// Custom components
import BarChartCard from '@/components/dashboard/BarChartCard';
import StatCard from '@/components/dashboard/StatCard';
import { SEMANTIC, axisTick, compactNumber, gridProps, legendProps, money, tooltipProps } from '@/components/dashboard/chart-theme';

// UI Components
import {
  Info,
  Search,
  X,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Clock,
} from 'lucide-react';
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { API_BASE } from '@/lib/config';

import { formatDate, appLocale, localNumber } from '@/lib/utils';
// Types
interface InvoiceAgingBucket {
  bucket: string;
  amount: number;
}

interface MonthlyInvoiceTrend {
  month: string;
  count: number;
  amount: number;
}

interface OutstandingInvoice {
  id: string;
  invoice_number: string;
  supplier: {
    code: string;
    legal_name: string;
  };
  remaining_amount: number;
  invoice_date: string;
  due_date: string;
  currency: string;
  days_outstanding: number;
  days_overdue: number;
  is_overdue: boolean;
  payment_terms: number;
  payment_terms_eom: boolean;
}

// Extended interface for due invoices with additional information
interface DueInvoice {
  id: string;
  invoice_number: string;
  supplier: {
    code: string;
    legal_name: string;
  };
  currency: string;
  fx_rate: number;
  invoice_date: string;
  payment_term_days: number;
  payment_term_eom: boolean;
  amount: number;
  remaining_amount: number;
  aging: number;
  due_date: string;
  status: string;
}

interface SupplierExposure {
  supplier: string;
  amount: number;
}

interface GLDistribution {
  gl_account: string;
  amount: number;
}

interface InvoiceStatusData {
  status: string;
  status_display?: string;
  count: number;
  amount: number;
}

interface InvoiceInsightsData {
  agingBuckets: InvoiceAgingBucket[];
  monthlyTrends: MonthlyInvoiceTrend[];
  topOutstandingInvoices: OutstandingInvoice[];
  allOutstandingInvoices: OutstandingInvoice[];
  supplierExposure: SupplierExposure[];
  glDistribution: GLDistribution[];
  invoiceStatusData: InvoiceStatusData[];
  dueInvoiceStatusData: InvoiceStatusData[];
  metrics: {
    averageDaysOverdue: number;
    percentOverdue: number;
  };
}

// Helper function to map status to translated text
const mapStatusToTranslation = (status: string, t: any) => {
  // Always try to get the translation from the translation file
  const translationKey = `statuses.invoice.${status}`;
  return t(translationKey);
};

export default function InvoicesInsights({ year = 'all' }: { year?: string }) {
  const { t } = useTranslation('invoice-insights');
  const [loading, setLoading] = useState(true);
  const [allOutstandingInvoicesLoading, setAllOutstandingInvoicesLoading] =
    useState(true);
  const [allOutstandingInvoices, setAllOutstandingInvoices] = useState<
    OutstandingInvoice[]
  >([]);
  const [sortField, setSortField] = useState<string>('days_outstanding');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [supplierSearchTerm, setSupplierSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Initialize with empty data structure
  const [data, setData] = useState<InvoiceInsightsData>({
    agingBuckets: [],
    monthlyTrends: [],
    topOutstandingInvoices: [],
    allOutstandingInvoices: [],
    supplierExposure: [],
    glDistribution: [],
    invoiceStatusData: [],
    dueInvoiceStatusData: [],
    metrics: {
      averageDaysOverdue: 0,
      percentOverdue: 0,
    },
  });

  // Load real data from the API
  useEffect(() => {
    const fetchInsights = async () => {
      try {
        setLoading(true);
        console.log('🔍 INVOICE INSIGHTS: Fetching data from API...');
        const response = await axios.get(
          `${API_BASE}/api/invoicing/dashboard/invoice-insights/`,
          {
            withCredentials: true,
            params: { year },
          }
        );

        console.log(
          '🔍 INVOICE INSIGHTS: API Response received:',
          response.data
        );

        // Check API data structure
        if (response.data.invoiceStatusData) {
          console.log(
            '🔍 INVOICE INSIGHTS: Total invoice amounts by status:',
            response.data.invoiceStatusData.map((item: InvoiceStatusData) => ({
              status: item.status,
              amount: item.amount,
              count: item.count,
            }))
          );
        } else {
          console.warn(
            '⚠️ INVOICE INSIGHTS: Missing invoiceStatusData in API response!'
          );
        }

        // Check due data structure
        if (response.data.dueInvoiceStatusData) {
          console.log(
            '🔍 INVOICE INSIGHTS: Due invoice amounts by status:',
            response.data.dueInvoiceStatusData.map(
              (item: InvoiceStatusData) => ({
                status: item.status,
                amount: item.amount,
                count: item.count,
              })
            )
          );
        } else {
          console.warn(
            '⚠️ INVOICE INSIGHTS: Missing dueInvoiceStatusData in API response!'
          );
        }

        setData(response.data);
        // Also set the allOutstandingInvoices data
        setAllOutstandingInvoices(response.data.allOutstandingInvoices || []);
        setAllOutstandingInvoicesLoading(false);
      } catch (error) {
        console.error(
          '❌ INVOICE INSIGHTS: Failed to fetch invoice insights data:',
          error
        );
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
    labelLength: 15,
  };

  const formatCurrency = (value: number) => {
    return localNumber(value, {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
  };

  // Properly display data as it comes from the backend without any artificial manipulation
  const combinedStatusData = useMemo(() => {
    if (!data.invoiceStatusData?.length) {
      console.warn(
        '⚠️ INVOICE INSIGHTS: No invoiceStatusData available for chart'
      );
      return [];
    }

    console.log('🔍 INVOICE INSIGHTS: Building chart data from backend data');
    console.log(
      '🔍 INVOICE INSIGHTS: Invoice Status Data:',
      JSON.stringify(data.invoiceStatusData)
    );
    console.log(
      '🔍 INVOICE INSIGHTS: Due Invoice Status Data:',
      JSON.stringify(data.dueInvoiceStatusData)
    );

    // Create a map of due amounts by status
    const dueAmountMap: Record<string, number> = {};

    // Only use due data if available
    if (data.dueInvoiceStatusData && data.dueInvoiceStatusData.length > 0) {
      data.dueInvoiceStatusData.forEach((item: InvoiceStatusData) => {
        dueAmountMap[item.status] = item.amount;
        console.log(
          `🔍 INVOICE INSIGHTS: Due Amount for ${item.status}: ${item.amount}`
        );
      });
    } else {
      console.warn('⚠️ INVOICE INSIGHTS: No dueInvoiceStatusData available!');
    }

    // Define the order of statuses in the workflow
    const statusOrder = [
      'draft',
      'validated',
      'approved',
      'liability_posted',
      'paid_partial',
      'paid_full',
      'payment_posted',
    ];

    // Create combined data for each status - show exactly what comes from backend
    const result = data.invoiceStatusData
      .map((item: InvoiceStatusData) => {
        const status = item.status;
        const totalAmount = item.amount || 0;
        const dueAmount = dueAmountMap[status] || 0;

        // Calculate the non-due amount as total minus due - no manipulation
        const remainingAmount = Math.max(0, totalAmount - dueAmount);

        console.log(
          `🔍 INVOICE INSIGHTS: Status: ${status}, Total: ${totalAmount}, Due: ${dueAmount}, Remaining: ${remainingAmount}`
        );

        // IMPORTANT: Always use t() to translate the status
        const translatedStatus = t(`statuses.invoice.${status}`);

        return {
          status: translatedStatus,
          originalStatus: status,
          dueAmount: dueAmount,
          remainingAmount: remainingAmount,
          totalAmount: totalAmount,
          sortIndex: statusOrder.indexOf(status),
        };
      })
      // Filter to show meaningful financial data:
      // 1. Include all active invoices (draft, validated, approved, liability_posted)
      // 2. Include partially paid invoices (paid_partial) as they still have amounts to be paid
      // 3. Exclude fully paid invoices (paid_full, payment_posted) as they are financially complete
      .filter(
        (item) =>
          item.originalStatus !== 'paid_full' &&
          item.originalStatus !== 'payment_posted'
      )
      // Sort by workflow order
      .sort((a, b) => a.sortIndex - b.sortIndex);

    console.log(
      '🔍 INVOICE INSIGHTS: Final chart data:',
      JSON.stringify(result)
    );
    return result;
  }, [data.invoiceStatusData, data.dueInvoiceStatusData, t]);

  // Use the same approach for count data - display exactly what comes from backend
  const combinedStatusCountData = useMemo(() => {
    if (!data.invoiceStatusData.length) {
      return [];
    }

    // Create maps of counts by status
    const statusCountMap: Record<string, number> = {};
    const dueCountMap: Record<string, number> = {};

    data.invoiceStatusData.forEach((item: InvoiceStatusData) => {
      statusCountMap[item.status] = item.count || 0;
    });

    // Only use due data if available
    if (data.dueInvoiceStatusData && data.dueInvoiceStatusData.length > 0) {
      data.dueInvoiceStatusData.forEach((item: InvoiceStatusData) => {
        dueCountMap[item.status] = item.count || 0;
      });
    }

    // Define the order of statuses in the workflow
    const statusOrder = [
      'draft',
      'validated',
      'approved',
      'liability_posted',
      'paid_partial',
      'paid_full',
      'payment_posted',
    ];

    // Create combined data for each status - show exactly what comes from backend
    return (
      Object.keys(statusCountMap)
        .map((status) => {
          const totalCount = statusCountMap[status] || 0;
          const dueCount = dueCountMap[status] || 0;

          // Calculate non-due count as total minus due - no manipulation
          const nonDueCount = Math.max(0, totalCount - dueCount);

          console.log(
            `Status Count: ${status}, Total: ${totalCount}, Due: ${dueCount}, Non-Due: ${nonDueCount}`
          );

          // IMPORTANT: Always use t() to translate the status
          const translatedStatus = t(`statuses.invoice.${status}`);

          return {
            status: translatedStatus,
            originalStatus: status,
            dueCount: dueCount,
            nonDueCount: nonDueCount,
            totalCount: totalCount,
            sortIndex: statusOrder.indexOf(status),
          };
        })
        // Apply the same filtering as for amounts
        .filter(
          (item) =>
            item.originalStatus !== 'paid_full' &&
            item.originalStatus !== 'payment_posted'
        )
        // Sort by workflow order
        .sort((a, b) => a.sortIndex - b.sortIndex)
    );
  }, [data.invoiceStatusData, data.dueInvoiceStatusData, t]);

  // Define a handler for sorting the table
  const handleSort = (field: string) => {
    // If clicking the same field, toggle direction
    if (field === sortField) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      // If clicking a new field, set it as the sort field and default to ascending
      setSortField(field);
      setSortDirection('asc');
    }
  };

  // Filter and sort outstanding invoices
  const filteredAndSortedDueInvoices = useMemo(() => {
    // Use allOutstandingInvoices data from the API instead of the top 5
    // First filter by supplier search term
    const filtered = allOutstandingInvoices.filter(
      (invoice) =>
        !supplierSearchTerm ||
        invoice.supplier.legal_name
          .toLowerCase()
          .includes(supplierSearchTerm.toLowerCase()) ||
        invoice.supplier.code
          .toLowerCase()
          .includes(supplierSearchTerm.toLowerCase())
    );

    // Then sort
    return [...filtered].sort((a, b) => {
      // Handle different sort fields
      if (sortField === 'invoice_number') {
        return sortDirection === 'asc'
          ? a.invoice_number.localeCompare(b.invoice_number)
          : b.invoice_number.localeCompare(a.invoice_number);
      }

      if (sortField === 'supplier') {
        return sortDirection === 'asc'
          ? a.supplier.legal_name.localeCompare(b.supplier.legal_name)
          : b.supplier.legal_name.localeCompare(a.supplier.legal_name);
      }

      if (sortField === 'currency') {
        return sortDirection === 'asc'
          ? a.currency.localeCompare(b.currency)
          : b.currency.localeCompare(a.currency);
      }

      if (sortField === 'invoice_date') {
        const dateA = new Date(a.invoice_date);
        const dateB = new Date(b.invoice_date);
        return sortDirection === 'asc'
          ? dateA.getTime() - dateB.getTime()
          : dateB.getTime() - dateA.getTime();
      }

      if (sortField === 'due_date') {
        const dateA = new Date(a.due_date);
        const dateB = new Date(b.due_date);
        return sortDirection === 'asc'
          ? dateA.getTime() - dateB.getTime()
          : dateB.getTime() - dateA.getTime();
      }

      if (sortField === 'remaining_amount') {
        return sortDirection === 'asc'
          ? a.remaining_amount - b.remaining_amount
          : b.remaining_amount - a.remaining_amount;
      }

      if (sortField === 'days_outstanding') {
        return sortDirection === 'asc'
          ? a.days_outstanding - b.days_outstanding
          : b.days_outstanding - a.days_outstanding;
      }

      if (sortField === 'days_overdue') {
        return sortDirection === 'asc'
          ? a.days_overdue - b.days_overdue
          : b.days_overdue - a.days_overdue;
      }

      // Default case
      return 0;
    });
  }, [allOutstandingInvoices, supplierSearchTerm, sortField, sortDirection]);

  // Calculate paginated data
  const paginatedInvoices = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return filteredAndSortedDueInvoices.slice(startIndex, endIndex);
  }, [filteredAndSortedDueInvoices, currentPage, itemsPerPage]);

  // Calculate total pages for pagination
  const totalPages = Math.max(
    1,
    Math.ceil(filteredAndSortedDueInvoices.length / itemsPerPage)
  );

  // Navigate to next/previous page
  const goToNextPage = () => {
    if (currentPage < totalPages) {
      setCurrentPage(currentPage + 1);
    }
  };

  const goToPreviousPage = () => {
    if (currentPage > 1) {
      setCurrentPage(currentPage - 1);
    }
  };

  return (
    <div className="space-y-6">
      {/* Invoice Statistics Cards */}
      <div className="grid gap-4 grid-cols-2 md:grid-cols-4">
        {/* Total Invoices */}
        <StatCard
          title={t('cards.invoice_stats.total')}
          value={data.invoiceStatusData.reduce(
            (sum, item) => sum + item.count,
            0
          )}
          description={t('cards.invoice_stats.total_desc')}
          icon={<AlertCircle className="h-4 w-4 text-blue-500" />}
          isLoading={loading}
        />

        {/* Paid Invoices */}
        <StatCard
          title={t('cards.invoice_stats.paid')}
          value={data.invoiceStatusData
            .filter(
              (item) =>
                item.status === 'paid_full' || item.status === 'payment_posted'
            )
            .reduce((sum, item) => sum + item.count, 0)}
          description={t('cards.invoice_stats.paid_desc')}
          icon={<AlertCircle className="h-4 w-4 text-green-500" />}
          isLoading={loading}
        />

        {/* Liability Posted Invoices */}
        <StatCard
          title={t('cards.invoice_stats.comptabilised')}
          value={data.invoiceStatusData
            .filter(
              (item) =>
                item.status === 'liability_posted' ||
                item.status === 'paid_partial' ||
                item.status === 'paid_full' ||
                item.status === 'payment_posted'
            )
            .reduce((sum, item) => sum + item.count, 0)}
          description={t('cards.invoice_stats.comptabilised_desc')}
          icon={<AlertCircle className="h-4 w-4 text-yellow-500" />}
          isLoading={loading}
        />

        {/* Outstanding Invoices (Draft to Partially Paid) */}
        <StatCard
          title={t('cards.invoice_stats.outstanding')}
          value={data.invoiceStatusData
            .filter(
              (item) =>
                item.status === 'validated' ||
                item.status === 'approved' ||
                item.status === 'liability_posted' ||
                item.status === 'paid_partial'
            )
            .reduce((sum, item) => sum + item.count, 0)}
          description={t('cards.invoice_stats.outstanding_desc')}
          icon={<Clock className="h-4 w-4 text-orange-500" />}
          isLoading={loading}
        />
      </div>

      {/* Aging of the amount owed (XOF), by days past the due date */}
      <BarChartCard
        title={t('cards.aging.title')}
        description={t('cards.aging.description')}
        data={(data.agingBuckets || []).map((bucket) => ({
          label: t(`cards.aging.buckets.${bucket.bucket}`, { defaultValue: bucket.bucket }),
          amount: bucket.amount,
        }))}
        xAxisKey="label"
        dataKeys={[{ key: 'amount', name: t('cards.aging.amount') }]}
        isLoading={loading}
        height={280}
        showLegend={false}
        valueFormatter={money}
      />

      {/* Invoice Status & Count Distribution Charts Row */}
      <div className="grid gap-4 md:grid-cols-2">
        {/* Invoice Status Distribution with Stacked Chart (Amounts) */}
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle className="text-lg">
                  {t('cards.invoice_status.title')}
                </CardTitle>
                <CardDescription>
                  {t('cards.invoice_status.description')}
                </CardDescription>
              </div>

              {/* Information Dialog */}
              <Dialog>
                <DialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 self-start">
                    <Info className="h-4 w-4" />
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>
                      {t('dashboard.metrics_explanation')}
                    </DialogTitle>
                    <DialogDescription>
                      {t('cards.invoice_status.explanation')}
                    </DialogDescription>
                  </DialogHeader>

                  <div className="space-y-4 mt-4">
                    <div className="border rounded-lg p-4">
                      <h3 className="font-semibold text-lg mb-2">
                        {t('common.due_amount')}
                      </h3>
                      <p className="text-sm text-muted-foreground mb-2">
                        {t('cards.invoice_status.due_amount_desc')}
                      </p>
                      <div className="bg-muted p-2 rounded-md">
                        <p className="text-sm font-medium">
                          {t('metrics.calculation_method')}
                        </p>
                        <p className="text-xs">
                          {t('cards.invoice_status.due_amount_formula')}
                        </p>
                      </div>
                    </div>

                    <div className="border rounded-lg p-4">
                      <h3 className="font-semibold text-lg mb-2">
                        {t('common.remaining_amount')}
                      </h3>
                      <p className="text-sm text-muted-foreground mb-2">
                        {t('cards.invoice_status.remaining_amount_desc')}
                      </p>
                      <div className="bg-muted p-2 rounded-md">
                        <p className="text-sm font-medium">
                          {t('metrics.calculation_method')}
                        </p>
                        <p className="text-xs">
                          {t('cards.invoice_status.remaining_amount_formula')}
                        </p>
                      </div>
                    </div>

                    <div className="border rounded-lg p-4">
                      <h3 className="font-semibold text-lg mb-2">
                        {t('cards.invoice_status.due_date_calculation')}
                      </h3>
                      <div className="bg-muted p-2 rounded-md">
                        <p className="text-sm font-medium">
                          {t('metrics.calculation_method')}
                        </p>
                        <ul className="text-xs list-disc pl-4 mt-1">
                          <li>{t('cards.invoice_status.due_date_eom')}</li>
                          <li>{t('cards.invoice_status.due_date_standard')}</li>
                        </ul>
                      </div>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="w-full h-[350px]" />
            ) : (
              <div className="w-full h-[350px]">
                <ResponsiveContainer
                  width="100%"
                  height="100%">
                  <BarChart
                    data={combinedStatusData}
                    margin={{
                      top: 40,
                      right: 30,
                      left: 10,
                      bottom: 20,
                    }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis
                      dataKey="status"
                      tick={axisTick}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--border)' }}
                    />
                    <YAxis
                      tickFormatter={(value) => formatCurrency(value)}
                      tick={{ fontSize: 11 }}
                      hide={true}
                    />
                    <Tooltip
                      formatter={(value, name) => {
                        const numValue = value as number;
                        let label = name;

                        if (name === 'dueAmount') {
                          label = t('common.due_amount');
                        } else if (name === 'remainingAmount') {
                          label = t('common.remaining_amount');
                        }

                        return [money(numValue), label];
                      }}
                      labelFormatter={(label) => label}
                      {...tooltipProps}
                    />
                    <Legend
                      formatter={(value) => {
                        if (value === 'dueAmount') {
                          return t('common.due_amount');
                        } else if (value === 'remainingAmount') {
                          return t('common.remaining_amount');
                        }
                        return value;
                      }}
                      {...legendProps}
                      layout="horizontal"
                      verticalAlign="top"
                      align="center"
                    />
                    <Bar
                      dataKey="dueAmount"
                      stackId="a"
                      fill={SEMANTIC.danger}
                      name="dueAmount">
                      <LabelList
                        dataKey="dueAmount"
                        position="center"
                        formatter={(value: any) =>
                          value > 0 ? compactNumber(value as number) : ''
                        }
                        style={{
                          fontSize: '10px',
                          fill: '#ffffff',
                          fontWeight: 'bold',
                        }}
                        fill="#ffffff"
                      />
                    </Bar>
                    <Bar
                      dataKey="remainingAmount"
                      stackId="a"
                      fill={SEMANTIC.success}
                      name="remainingAmount">
                      <LabelList
                        dataKey="remainingAmount"
                        position="center"
                        formatter={(value: any) =>
                          value > 0 ? compactNumber(value as number) : ''
                        }
                        style={{
                          fontSize: '10px',
                          fill: '#ffffff',
                          fontWeight: 'bold',
                        }}
                        fill="#ffffff"
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Invoice Count Distribution with Stacked Chart */}
        <Card>
          <CardHeader>
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <CardTitle className="text-lg">
                  {t('cards.invoice_count.title')}
                </CardTitle>
                <CardDescription>
                  {t('cards.invoice_count.description')}
                </CardDescription>
              </div>

              {/* Information Dialog */}
              <Dialog>
                <DialogTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 self-start">
                    <Info className="h-4 w-4" />
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>
                      {t('dashboard.metrics_explanation')}
                    </DialogTitle>
                    <DialogDescription>
                      {t('cards.invoice_count.explanation')}
                    </DialogDescription>
                  </DialogHeader>

                  <div className="space-y-4 mt-4">
                    <div className="border rounded-lg p-4">
                      <h3 className="font-semibold text-lg mb-2">
                        {t('common.due_count')}
                      </h3>
                      <p className="text-sm text-muted-foreground mb-2">
                        {t('cards.invoice_count.due_count_desc')}
                      </p>
                      <div className="bg-muted p-2 rounded-md">
                        <p className="text-sm font-medium">
                          {t('metrics.calculation_method')}
                        </p>
                        <p className="text-xs">
                          {t('cards.invoice_count.due_count_formula')}
                        </p>
                      </div>
                    </div>

                    <div className="border rounded-lg p-4">
                      <h3 className="font-semibold text-lg mb-2">
                        {t('common.non_due_count')}
                      </h3>
                      <p className="text-sm text-muted-foreground mb-2">
                        {t('cards.invoice_count.non_due_count_desc')}
                      </p>
                      <div className="bg-muted p-2 rounded-md">
                        <p className="text-sm font-medium">
                          {t('metrics.calculation_method')}
                        </p>
                        <p className="text-xs">
                          {t('cards.invoice_count.non_due_count_formula')}
                        </p>
                      </div>
                    </div>
                  </div>
                </DialogContent>
              </Dialog>
            </div>
          </CardHeader>
          <CardContent>
            {loading ? (
              <Skeleton className="w-full h-[350px]" />
            ) : (
              <div className="w-full h-[350px]">
                <ResponsiveContainer
                  width="100%"
                  height="100%">
                  <BarChart
                    data={combinedStatusCountData}
                    margin={{
                      top: 40,
                      right: 30,
                      left: 10,
                      bottom: 20,
                    }}>
                    <CartesianGrid {...gridProps} />
                    <XAxis
                      dataKey="status"
                      tick={axisTick}
                      tickLine={false}
                      axisLine={{ stroke: 'var(--border)' }}
                    />
                    <YAxis
                      tick={{ fontSize: 11 }}
                      hide={true}
                    />
                    <Tooltip
                      formatter={(value, name) => {
                        const numValue = value as number;
                        let label = name;

                        if (name === 'dueCount') {
                          label = t('common.due_count');
                        } else if (name === 'nonDueCount') {
                          label = t('common.non_due_count');
                        }

                        return [numValue, label];
                      }}
                      labelFormatter={(label) => label}
                      {...tooltipProps}
                    />
                    <Legend
                      formatter={(value) => {
                        if (value === 'dueCount') {
                          return t('common.due_count');
                        } else if (value === 'nonDueCount') {
                          return t('common.non_due_count');
                        }
                        return value;
                      }}
                      {...legendProps}
                      layout="horizontal"
                      verticalAlign="top"
                      align="center"
                    />
                    <Bar
                      dataKey="dueCount"
                      stackId="a"
                      fill={SEMANTIC.danger}
                      name="dueCount">
                      <LabelList
                        dataKey="dueCount"
                        position="center"
                        style={{
                          fontSize: '10px',
                          fill: '#ffffff',
                          fontWeight: 'bold',
                        }}
                        fill="#ffffff"
                        formatter={(value: any) => (value > 0 ? value : '')}
                      />
                    </Bar>
                    <Bar
                      dataKey="nonDueCount"
                      stackId="a"
                      fill={SEMANTIC.success}
                      name="nonDueCount">
                      <LabelList
                        dataKey="nonDueCount"
                        position="center"
                        style={{
                          fontSize: '10px',
                          fill: '#ffffff',
                          fontWeight: 'bold',
                        }}
                        fill="#ffffff"
                        formatter={(value: any) => (value > 0 ? value : '')}
                      />
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Due Invoices Detailed Table */}
      <Card className="mt-6">
        <CardHeader>
          <div className="flex flex-col md:flex-row justify-between items-start gap-4">
            <div>
              <CardTitle className="text-lg">
                {t('cards.outstanding_invoices.title')}
              </CardTitle>
              <CardDescription>
                {t('cards.outstanding_invoices.description')}
              </CardDescription>
            </div>

            {/* Search input for supplier */}
            <div className="relative w-full md:w-64">
              <Input
                placeholder={t('search.supplier_placeholder')}
                value={supplierSearchTerm}
                onChange={(e) => setSupplierSearchTerm(e.target.value)}
                className="pl-8"
              />
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              {supplierSearchTerm && (
                <X
                  className="absolute right-2.5 top-2.5 h-4 w-4 text-muted-foreground cursor-pointer"
                  onClick={() => setSupplierSearchTerm('')}
                />
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent>
          {filteredAndSortedDueInvoices.length > 0 ? (
            <>
              <div className="border rounded-md overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/50">
                      <TableHead
                        className="cursor-pointer hover:bg-muted/80"
                        onClick={() => handleSort('invoice_number')}>
                        {t('table.invoice_number')}
                        {sortField === 'invoice_number' && (
                          <span className="ml-1">
                            {sortDirection === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </TableHead>

                      <TableHead
                        className="cursor-pointer hover:bg-muted/80"
                        onClick={() => handleSort('supplier')}>
                        {t('table.supplier')}
                        {sortField === 'supplier' && (
                          <span className="ml-1">
                            {sortDirection === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </TableHead>

                      <TableHead
                        className="cursor-pointer hover:bg-muted/80"
                        onClick={() => handleSort('currency')}>
                        {t('table.currency')}
                        {sortField === 'currency' && (
                          <span className="ml-1">
                            {sortDirection === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </TableHead>

                      <TableHead
                        className="cursor-pointer hover:bg-muted/80"
                        onClick={() => handleSort('invoice_date')}>
                        {t('table.invoice_date')}
                        {sortField === 'invoice_date' && (
                          <span className="ml-1">
                            {sortDirection === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </TableHead>

                      <TableHead
                        className="cursor-pointer hover:bg-muted/80"
                        onClick={() => handleSort('due_date')}>
                        {t('table.due_date')}
                        {sortField === 'due_date' && (
                          <span className="ml-1">
                            {sortDirection === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </TableHead>

                      <TableHead
                        className="cursor-pointer hover:bg-muted/80 text-right"
                        onClick={() => handleSort('remaining_amount')}>
                        {t('table.remaining')}
                        {sortField === 'remaining_amount' && (
                          <span className="ml-1">
                            {sortDirection === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </TableHead>

                      <TableHead
                        className="cursor-pointer hover:bg-muted/80"
                        onClick={() => handleSort('days_outstanding')}>
                        {t('table.days')}
                        {sortField === 'days_outstanding' && (
                          <span className="ml-1">
                            {sortDirection === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </TableHead>

                      <TableHead
                        className="cursor-pointer hover:bg-muted/80"
                        onClick={() => handleSort('days_overdue')}>
                        {t('table.days_overdue')}
                        {sortField === 'days_overdue' && (
                          <span className="ml-1">
                            {sortDirection === 'asc' ? '▲' : '▼'}
                          </span>
                        )}
                      </TableHead>
                    </TableRow>
                  </TableHeader>

                  <TableBody>
                    {paginatedInvoices.map((invoice) => (
                      <TableRow
                        key={invoice.id}
                        className={`hover:bg-muted/30 ${
                          invoice.is_overdue ? 'bg-destructive/5' : ''
                        }`}>
                        <TableCell className="font-medium">
                          {invoice.invoice_number}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-col">
                            <span className="font-medium">
                              {invoice.supplier.legal_name}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {invoice.supplier.code}
                            </span>
                          </div>
                        </TableCell>
                        <TableCell>{invoice.currency}</TableCell>
                        <TableCell>
                          {formatDate(invoice.invoice_date)}
                        </TableCell>
                        <TableCell>
                          {formatDate(invoice.due_date)}
                        </TableCell>
                        <TableCell className="text-right">
                          {formatCurrency(invoice.remaining_amount)}
                        </TableCell>
                        <TableCell className="text-right">
                          {invoice.days_outstanding}
                        </TableCell>
                        <TableCell className="text-right">
                          <span className={invoice.is_overdue ? 'font-semibold text-destructive' : ''}>
                            {invoice.is_overdue ? invoice.days_overdue : '-'}
                          </span>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>

              {/* Pagination controls */}
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  {t('pagination.showing', {
                    from: (currentPage - 1) * itemsPerPage + 1,
                    to: Math.min(
                      currentPage * itemsPerPage,
                      filteredAndSortedDueInvoices.length
                    ),
                    total: filteredAndSortedDueInvoices.length,
                  })}
                </div>

                <div className="flex items-center space-x-2">
                  <div className="flex items-center space-x-2">
                    <Select
                      value={String(itemsPerPage)}
                      onValueChange={(value) => {
                        setItemsPerPage(Number(value));
                        setCurrentPage(1); // Reset to first page when changing items per page
                      }}>
                      <SelectTrigger className="h-8 w-[80px]">
                        <SelectValue placeholder={itemsPerPage} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="5">5</SelectItem>
                        <SelectItem value="10">10</SelectItem>
                        <SelectItem value="20">20</SelectItem>
                        <SelectItem value="50">50</SelectItem>
                      </SelectContent>
                    </Select>
                    <span className="text-sm text-muted-foreground">
                      {t('pagination.per_page')}
                    </span>
                  </div>

                  <div className="flex items-center space-x-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={goToPreviousPage}
                      disabled={currentPage === 1}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <div className="text-sm">
                      {t('pagination.page_of', {
                        page: currentPage,
                        total: totalPages,
                      })}
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={goToNextPage}
                      disabled={currentPage === totalPages}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="text-center py-10 text-muted-foreground">
              {supplierSearchTerm
                ? t('no_matching_outstanding_invoices')
                : t('no_outstanding_invoices')}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Optional: GL Distribution */}
      <div className="grid md:grid-cols-1">
        <BarChartCard
          title={t('cards.gl_distribution.title')}
          description={t('cards.gl_distribution.description')}
          data={data.glDistribution}
          xAxisKey="gl_account"
          dataKeys={[{ key: 'amount', name: t('common.amount') }]}
          isLoading={loading}
          height={400}
          valueFormatter={money}
          horizontal
          config={{ labelLength: 40 }}
        />
      </div>
    </div>
  );
}
