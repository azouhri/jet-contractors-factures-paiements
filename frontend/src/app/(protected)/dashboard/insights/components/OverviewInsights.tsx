'use client';
import { appLocale, localNumber } from '@/lib/utils';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';

// Custom components
import PieChartCard from '@/components/dashboard/PieChartCard';
import BarChartCard from '@/components/dashboard/BarChartCard';
import LineChartCard from '@/components/dashboard/LineChartCard';
import StatCard from '@/components/dashboard/StatCard';
import { SEMANTIC, compactNumber, fullNumber, money } from '@/components/dashboard/chart-theme';

// UI Components
import { FileText, AlertCircle, Info } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { API_BASE } from '@/lib/config';

// Define types for the data
interface InsightsData {
  invoiceStatusData: { name: string; value: number }[];
  paymentStatusData: { name: string; value: number }[];
  advanceStatusData: { name: string; value: number }[];
  currencyDistributionData: { name: string; value: number }[];
  dueCurrencyDistribution: { name: string; value: number }[];
  monthlyInvoiceData: { month: string; count: number; amount: number }[];
  topSuppliersData: { supplier: string; amount: number }[];
  currencyTable: {
    currency: string;
    name: string;
    outstanding: number;
    due: number;
    overdue: number;
    unknown: number;
    outstandingXof: number;
  }[];
  metrics: {
    outstandingAmount: number;
    outstandingCount?: number;
    overdueAmount?: number;
    unknownAgeAmount?: number;
    unknownAgeCount?: number;
    draftCount?: number;
    draftAmount?: number;
    monthlyInvoiced: number;
    monthlyPaid: number;
    monthlyPaidBatches?: number;
    monthlyPaidManual?: number;
    monthlyPaidHypersoft?: number;
    advanceUtilization: number;
    totalAdvanceIssued: number;
    remainingAdvances: number;
    overdueInvoicePercent: number;
  };
  totalDueAmount: number;
  totalOverdueAmount: number;
  overdueCurrencyDistribution: { name: string; value: number }[];
}

// Define type for overdue data
interface OverdueData {
  totalOverdueAmount: number;
  overdueCurrencyDistribution: { name: string; value: number }[];
}

export default function OverviewInsights({ year = 'all' }: { year?: string }) {
  const { t } = useTranslation('insights');
  const [loading, setLoading] = useState(true);

  // Initialize with empty data structure
  const [data, setData] = useState<InsightsData>({
    invoiceStatusData: [],
    paymentStatusData: [],
    advanceStatusData: [],
    currencyDistributionData: [],
    dueCurrencyDistribution: [],
    currencyTable: [],
    monthlyInvoiceData: [],
    topSuppliersData: [],
    metrics: {
      outstandingAmount: 0,
      monthlyInvoiced: 0,
      monthlyPaid: 0,
      advanceUtilization: 0,
      totalAdvanceIssued: 0,
      remainingAdvances: 0,
      overdueInvoicePercent: 0,
    },
    totalDueAmount: 0,
    totalOverdueAmount: 0,
    overdueCurrencyDistribution: [],
  });

  // Add state for overdue amounts
  const [overdueData, setOverdueData] = useState<OverdueData>({
    totalOverdueAmount: 0,
    overdueCurrencyDistribution: [],
  });

  // Chart configuration with smaller text
  const chartConfig = {
    fontSize: 11,
    legendFontSize: 12,
    labelLength: 10,
  };

  // Load real data from the API
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        const response = await axios.get(
          `${API_BASE}/api/invoicing/dashboard/insights/`,
          {
            withCredentials: true,
            params: { year },
          }
        );

        // Map backend status names to translated names
        const mappedData = {
          ...response.data,
          invoiceStatusData: response.data.invoiceStatusData.map(
            (item: any) => ({
              name: t(`statuses.invoice.${item.name}`),
              value: item.value,
            })
          ),
          paymentStatusData: response.data.paymentStatusData.map(
            (item: any) => ({
              name: t(`statuses.payment.${item.name}`),
              value: item.value,
            })
          ),
          advanceStatusData: response.data.advanceStatusData.map(
            (item: any) => ({
              name: t(`statuses.advance.${item.name}`),
              value: item.value,
            })
          ),
        };

        console.log('Raw API response:', response.data);
        console.log('Due amount data:', {
          totalDueAmount: response.data.totalDueAmount,
          dueCurrencyDistribution: response.data.dueCurrencyDistribution,
        });

        setData(mappedData);

        // Fetch overdue amounts from the new endpoint
        const overdueResponse = await axios.get(
          `${API_BASE}/api/invoicing/dashboard/overdue-amounts/`,
          {
            withCredentials: true,
            params: { year },
          }
        );

        console.log('Overdue amount data:', overdueResponse.data);
        setOverdueData(overdueResponse.data);
      } catch (error) {
        console.error('Error fetching dashboard data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [t, year]);

  const currencyTableData = data.currencyTable || [];
  const fcfa = (value?: number) =>
    `${localNumber(Math.round(value || 0))} XOF`;
  const native = (value: number) =>
    localNumber(value, { maximumFractionDigits: 2 });
  const m = data.metrics;

  return (
    <div className="space-y-6">
      {/* Top Row with 3 Main Total Cards */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-3">
        {/* Total Outstanding Amount Card */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-lg font-bold">
              Total des Montants à Payer (XOF)
            </CardTitle>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8">
                  <Info className="h-4 w-4" />
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>
                    {t('dashboard.metrics_explanation') ||
                      'How This Metric Is Calculated'}
                  </DialogTitle>
                  <DialogDescription>
                    {t('metrics.total_outstanding_desc')}
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  <div className="border rounded-lg p-4">
                    <h3 className="font-semibold text-lg mb-2">
                      {t('metrics.total_outstanding')}
                    </h3>
                    <p className="text-sm text-muted-foreground mb-2">
                      {t('metrics.total_outstanding_desc')}
                    </p>
                    <div className="bg-muted p-2 rounded-md">
                      <p className="text-sm font-medium">
                        {t('metrics.calculation_method') ||
                          'Calculation Method'}
                        :
                      </p>
                      <p className="text-xs">
                        {t('total_outstanding.formula') ||
                          "Sum of remaining_amount for all invoices with statuses: draft, validated, approved, liability_posted, paid_partial, converted to XOF using each invoice's exchange rate"}
                      </p>
                    </div>
                  </div>

                  <div className="border rounded-lg p-4">
                    <h3 className="font-semibold text-lg mb-2">
                      {t('metrics.currency_breakdown')}
                    </h3>
                    <p className="text-sm text-muted-foreground mb-2">
                      {t('currency_breakdown.description') ||
                        'Breakdown of outstanding amounts by currency, showing native amounts without conversion to XOF'}
                    </p>
                    <div className="bg-muted p-2 rounded-md">
                      <p className="text-sm font-medium">
                        {t('metrics.calculation_method') ||
                          'Calculation Method'}
                        :
                      </p>
                      <p className="text-xs">
                        {t('currency_breakdown.formula') ||
                          'Sum of remaining_amount grouped by currency for all invoices with statuses: draft, validated, approved, liability_posted, paid_partial'}
                      </p>
                      <p className="text-xs mt-1 text-muted-foreground">
                        {t('currency_breakdown.note') ||
                          'Note: These are native currency values without conversion to XOF'}
                      </p>
                    </div>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </CardHeader>
          <CardContent>
            <div className="flex justify-center">
              <StatCard
                title={t('metrics.total_outstanding')}
                value={fcfa(m.outstandingAmount)}
                description={t('metrics.total_outstanding_desc')}
                icon={<FileText className="h-4 w-4" />}
                isLoading={loading}
                className="w-full"
              />
            </div>
          </CardContent>
        </Card>

        {/* Overdue Invoices Card */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-lg font-bold">
              Montants Échus (XOF)
            </CardTitle>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8">
                  <Info className="h-4 w-4" />
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>
                    Comment les Montants Échus Sont Calculés
                  </DialogTitle>
                  <DialogDescription>
                    Montants des factures qui ont dépassé leur date d'échéance
                    selon les conditions de paiement du fournisseur.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  <div className="border rounded-lg p-4">
                    <h3 className="font-semibold text-lg mb-2">
                      Calcul des Montants Échus
                    </h3>
                    <p className="text-sm text-muted-foreground mb-2">
                      Les factures sont considérées échues lorsque la date
                      d'échéance est dépassée:
                    </p>
                    <div className="bg-muted p-2 rounded-md">
                      <p className="text-sm font-medium">Méthode de Calcul:</p>
                      <ul className="text-xs list-disc pl-4 mt-1">
                        <li>
                          Si le fournisseur utilise "Fin de Mois" (EOM): date
                          d'échéance = dernier jour du mois de facturation +
                          jours de délai de paiement
                        </li>
                        <li>
                          Sinon: date d'échéance = date de facture + jours de
                          délai de paiement
                        </li>
                      </ul>
                      <p className="text-xs mt-2">
                        Les factures affichées ici ont une date d'échéance qui
                        est déjà dépassée. Une facture avec statut de brouillon
                        à validé, approuvé, comptabilisé ou partiellement payé
                        est incluse.
                      </p>
                    </div>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </CardHeader>
          <CardContent>
            <div className="flex justify-center">
              <StatCard
                title="Total des Montants Échus"
                value={fcfa(overdueData.totalOverdueAmount)}
                description="Montant total des factures échues converti en XOF"
                icon={<AlertCircle className="h-4 w-4" />}
                isLoading={loading}
                className="w-full"
                variant="danger"
              />
            </div>
          </CardContent>
        </Card>

        {/* Due Invoices Card */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-lg font-bold">
              Montants à Échéance (XOF)
            </CardTitle>
            <Dialog>
              <DialogTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8">
                  <Info className="h-4 w-4" />
                </Button>
              </DialogTrigger>
              <DialogContent className="max-w-3xl max-h-[80vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>
                    Comment les Montants à Échéance Sont Calculés
                  </DialogTitle>
                  <DialogDescription>
                    Montants des factures qui sont à échéance selon les
                    conditions de paiement du fournisseur.
                  </DialogDescription>
                </DialogHeader>
                <div className="space-y-4 mt-4">
                  <div className="border rounded-lg p-4">
                    <h3 className="font-semibold text-lg mb-2">
                      Calcul de la Date d'Échéance
                    </h3>
                    <p className="text-sm text-muted-foreground mb-2">
                      Les factures sont considérées à échéance en fonction des
                      conditions de paiement:
                    </p>
                    <div className="bg-muted p-2 rounded-md">
                      <p className="text-sm font-medium">Méthode de Calcul:</p>
                      <ul className="text-xs list-disc pl-4 mt-1">
                        <li>
                          Si le fournisseur utilise "Fin de Mois" (EOM): date
                          d'échéance = dernier jour du mois de facturation +
                          jours de délai de paiement
                        </li>
                        <li>
                          Sinon: date d'échéance = date de facture + jours de
                          délai de paiement
                        </li>
                      </ul>
                      <p className="text-xs mt-2">
                        Les factures affichées ici ont une date d'échéance qui
                        tombe soit aujourd'hui soit dans le futur. Une facture
                        avec statut de brouillon à validé, approuvé,
                        comptabilisé ou partiellement payé est incluse.
                      </p>
                    </div>
                  </div>
                </div>
              </DialogContent>
            </Dialog>
          </CardHeader>
          <CardContent>
            <div className="flex justify-center">
              <StatCard
                title="Total des Montants à Échéance"
                value={fcfa(data.totalDueAmount)}
                description="Montant total des factures à échéance converti en XOF"
                icon={<AlertCircle className="h-4 w-4" />}
                isLoading={loading}
                className="w-full"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Second row: drafts, unknown age, paid and invoiced this month */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title={t('overview.drafts')}
          value={fcfa(m.draftAmount)}
          description={t('overview.drafts_desc', { count: m.draftCount || 0 })}
          icon={<FileText className="h-4 w-4" />}
          isLoading={loading}
        />
        <StatCard
          title={t('overview.unknown_age')}
          value={fcfa(m.unknownAgeAmount)}
          description={t('overview.unknown_age_desc', { count: m.unknownAgeCount || 0 })}
          icon={<AlertCircle className="h-4 w-4" />}
          isLoading={loading}
        />
        <StatCard
          title={t('overview.paid_month')}
          value={fcfa(m.monthlyPaid)}
          description={t('overview.paid_month_desc', {
            batches: fcfa(m.monthlyPaidBatches),
            manual: fcfa(m.monthlyPaidManual),
            hypersoft: fcfa(m.monthlyPaidHypersoft),
          })}
          icon={<FileText className="h-4 w-4" />}
          isLoading={loading}
        />
        <StatCard
          title={t('overview.invoiced_month')}
          value={fcfa(m.monthlyInvoiced)}
          description={t('overview.invoiced_month_desc')}
          icon={<FileText className="h-4 w-4" />}
          isLoading={loading}
        />
      </div>

      {/* Combined Currency Table Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-bold">
            Répartition par Devise
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            {t('overview.currency_table_desc')}
          </p>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-muted text-sm">
                  <th className="border p-2 text-left">Devise</th>
                  <th className="border p-2 text-right">Montants à Payer</th>
                  <th className="border p-2 text-right">Montants à Échéance</th>
                  <th className="border p-2 text-right">Montants Échus</th>
                  <th className="border p-2 text-right">{t('overview.unknown_age')}</th>
                </tr>
              </thead>
              <tbody>
                {currencyTableData.map((row, index) => (
                  <tr
                    key={row.currency}
                    className={index % 2 === 0 ? 'bg-card' : 'bg-muted/30'}>
                    <td className="border p-2 font-medium">{row.currency}</td>
                    <td className="border p-2 text-right">{native(row.outstanding)}</td>
                    <td className="border p-2 text-right">{native(row.due)}</td>
                    <td className="border p-2 text-right text-destructive">{native(row.overdue)}</td>
                    <td className="border p-2 text-right">{native(row.unknown)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Charts - Row 1 */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <PieChartCard
          title={t('cards.invoice_status.title')}
          description={t('cards.invoice_status.description')}
          data={data.invoiceStatusData || []}
          isLoading={loading}
          config={chartConfig}
        />
        <PieChartCard
          title={t('cards.payment_status.title')}
          description={t('cards.payment_status.description')}
          data={data.paymentStatusData || []}
          isLoading={loading}
          config={chartConfig}
        />
        <PieChartCard
          title={t('cards.advance_status.title')}
          description={t('cards.advance_status.description')}
          data={data.advanceStatusData || []}
          isLoading={loading}
          config={chartConfig}
        />
      </div>

      {/* Charts - Row 2 (Additional Insights) */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <PieChartCard
          title={t('cards.currency_distribution.title')}
          description={t('cards.currency_distribution.description')}
          data={data.currencyDistributionData || []}
          isLoading={loading}
          config={chartConfig}
          className="w-full"
          valueFormatter={money}
        />
        <LineChartCard
          title={t('cards.monthly_invoices.title')}
          description={t('cards.monthly_invoices.description')}
          data={data.monthlyInvoiceData || []}
          xAxisKey="month"
          dataKeys={[
            { key: 'amount', name: t('charts.amount_xof'), yAxisId: 'left', chartType: 'bar' },
            { key: 'count', name: t('charts.count'), yAxisId: 'right', color: SEMANTIC.success },
          ]}
          isLoading={loading}
          height={350}
          className="w-full md:col-span-2"
          valueFormatter={(value, dataKey) => (dataKey === 'amount' ? money(value) : fullNumber(value))}
          leftAxisFormatter={compactNumber}
          rightAxisFormatter={fullNumber}
          showTwoYAxis={true}
        />
        <BarChartCard
          title={t('cards.top_suppliers.title')}
          description={t('cards.top_suppliers.description')}
          data={data.topSuppliersData || []}
          xAxisKey="supplier"
          dataKeys={[{ key: 'amount', name: t('charts.amount') }]}
          isLoading={loading}
          height={320}
          horizontal
          valueFormatter={money}
          className="w-full md:col-span-2 lg:col-span-3"
        />
      </div>
    </div>
  );
}
