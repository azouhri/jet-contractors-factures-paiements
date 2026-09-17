'use client';
import { appLocale } from '@/lib/utils';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import axios from 'axios';

// Custom components
import PieChartCard from '@/components/dashboard/PieChartCard';
import BarChartCard from '@/components/dashboard/BarChartCard';
import LineChartCard from '@/components/dashboard/LineChartCard';
import StatCard from '@/components/dashboard/StatCard';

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
  metrics: {
    outstandingAmount: number;
    monthlyInvoiced: number;
    monthlyPaid: number;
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

export default function OverviewInsights() {
  const { t } = useTranslation('insights');
  const [loading, setLoading] = useState(true);

  // Initialize with empty data structure
  const [data, setData] = useState<InsightsData>({
    invoiceStatusData: [],
    paymentStatusData: [],
    advanceStatusData: [],
    currencyDistributionData: [],
    dueCurrencyDistribution: [],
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
  }, [t]);

  // Extract currencies from currencyDistributionData for separate display
  const currencyOutstandingAmounts = data.currencyDistributionData.map(
    (item) => {
      const [currencyCode] = item.name.split(' - ');
      return {
        currencyCode,
        value: item.value,
      };
    }
  );

  // Create a combined dataset for all currencies from all three sources
  const createCurrencyTable = () => {
    const allCurrencies = new Set<string>();

    // Extract all unique currency codes
    data.currencyDistributionData.forEach((item) => {
      const [currencyCode] = item.name.split(' - ');
      allCurrencies.add(currencyCode);
    });

    data.dueCurrencyDistribution.forEach((item) => {
      const [currencyCode] = item.name.split(' - ');
      allCurrencies.add(currencyCode);
    });

    overdueData.overdueCurrencyDistribution.forEach((item) => {
      const [currencyCode] = item.name.split(' - ');
      allCurrencies.add(currencyCode);
    });

    // Create the combined table data
    return Array.from(allCurrencies).map((currency) => {
      // Find the outstanding amount for this currency
      const outstandingItem = data.currencyDistributionData.find((item) => {
        const [currencyCode] = item.name.split(' - ');
        return currencyCode === currency;
      });

      // Find the due amount for this currency
      const dueItem = data.dueCurrencyDistribution.find((item) => {
        const [currencyCode] = item.name.split(' - ');
        return currencyCode === currency;
      });

      // Find the overdue amount for this currency
      const overdueItem = overdueData.overdueCurrencyDistribution.find(
        (item) => {
          const [currencyCode] = item.name.split(' - ');
          return currencyCode === currency;
        }
      );

      return {
        currency,
        outstandingAmount: outstandingItem ? outstandingItem.value : 0,
        dueAmount: dueItem ? dueItem.value : 0,
        overdueAmount: overdueItem ? overdueItem.value : 0,
      };
    });
  };

  const currencyTableData = createCurrencyTable();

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
                value={`${
                  data.metrics.outstandingAmount
                    ? data.metrics.outstandingAmount.toLocaleString(appLocale())
                    : '0'
                } XOF`}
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
                value={`${(
                  overdueData.totalOverdueAmount || 0
                ).toLocaleString(appLocale())} XOF`}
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
                value={`${(data.totalDueAmount || 0).toLocaleString(appLocale())} XOF`}
                description="Montant total des factures à échéance converti en XOF"
                icon={<AlertCircle className="h-4 w-4" />}
                isLoading={loading}
                className="w-full"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Combined Currency Table Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl font-bold">
            Répartition par Devise
          </CardTitle>
          <p className="text-sm text-muted-foreground">
            Montants par devise sans conversion au XOF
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
                </tr>
              </thead>
              <tbody>
                {currencyTableData.map((row, index) => (
                  <tr
                    key={index}
                    className={index % 2 === 0 ? 'bg-card' : 'bg-muted/30'}>
                    <td className="border p-2 font-medium">{row.currency}</td>
                    <td className="border p-2 text-right">
                      {row.outstandingAmount.toLocaleString(appLocale())}
                    </td>
                    <td className="border p-2 text-right">
                      {row.dueAmount.toLocaleString(appLocale())}
                    </td>
                    <td className="border p-2 text-right text-danger">
                      {row.overdueAmount.toLocaleString(appLocale())}
                    </td>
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
        />
        <LineChartCard
          title={t('cards.monthly_invoices.title')}
          description={t('cards.monthly_invoices.description')}
          data={data.monthlyInvoiceData || []}
          xAxisKey="month"
          dataKeys={[
            { key: 'amount', name: t('charts.amount_millions'), yAxisId: 'right' },
            { key: 'count', name: 'Nombre', yAxisId: 'left' },
          ]}
          isLoading={loading}
          height={350}
          config={chartConfig}
          className="w-full md:col-span-2 lg:col-span-1"
          valueFormatter={(value, dataKey) => {
            if (dataKey === 'amount') {
              return `${(value / 1000000).toFixed(1)}M`;
            }
            return value.toString();
          }}
          showTwoYAxis={true}
        />
        <BarChartCard
          title={t('cards.top_suppliers.title')}
          description={t('cards.top_suppliers.description')}
          data={data.topSuppliersData || []}
          xAxisKey="supplier"
          dataKeys={[{ key: 'amount', name: t('charts.amount') }]}
          isLoading={loading}
          height={350}
          config={chartConfig}
          className="w-full"
        />
      </div>
    </div>
  );
}
