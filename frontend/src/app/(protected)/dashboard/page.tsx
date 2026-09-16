'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

// Custom hooks
import { useRole } from '../../../hooks/useRole';

// API
import {
  invoicesApi,
  paymentsApi,
  currenciesApi,
} from '../../../lib/invoicingApi';

// Components from insights
import OverviewInsights from './insights/components/OverviewInsights';
import InvoicesInsights from './insights/components/InvoicesInsights';
import LifecycleInsights from './insights/components/LifecycleInsights';

// UI Components
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus, RefreshCw, ArrowUpRight } from 'lucide-react';

// Dashboard stat card component
function StatCard({
  title,
  value,
  description,
  icon,
  trend,
  linkTo,
  linkText,
}: {
  title: string;
  value: string | number;
  description?: string;
  icon: React.ReactNode;
  trend?: { value: number; label: string; positive?: boolean };
  linkTo?: string;
  linkText?: string;
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <div className="h-4 w-4 text-muted-foreground">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="text-2xl font-bold">{value}</div>
        <p className="text-xs text-muted-foreground">
          {description}
          {trend && (
            <span
              className={
                trend.positive ? 'text-green-600 ml-2' : 'text-red-600 ml-2'
              }>
              {trend.positive ? '↑' : '↓'} {trend.value}% {trend.label}
            </span>
          )}
        </p>
      </CardContent>
      {linkTo && (
        <CardFooter className="p-2">
          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            asChild>
            <Link href={linkTo}>
              {linkText || 'View'} <ArrowUpRight className="h-4 w-4 ml-2" />
            </Link>
          </Button>
        </CardFooter>
      )}
    </Card>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  const { t } = useTranslation('common');
  const {
    isAssistant,
    isAccountant,
    isManager,
    isTreasury,
    isAdmin,
    canValidateInvoice,
    canApproveInvoice,
    canCreatePayment,
    canPostInvoice,
  } = useRole();

  const [stats, setStats] = useState({
    draftInvoices: 0,
    validatedInvoices: 0,
    approvedInvoices: 0,
    paidInvoices: 0,
    postedInvoices: 0,
    draftPayments: 0,
    pendingPayments: 0,
    totalInvoiceAmount: 0,
    totalApprovedAmount: 0,
    pendingApprovalAmount: 0,
    currencies: 0,
  });

  const [loading, setLoading] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState('overview');

  // Fetch dashboard stats
  useEffect(() => {
    const fetchStats = async () => {
      setLoading(true);
      try {
        // In a real implementation, we would have dedicated API endpoints for dashboard stats
        // For now, we'll simulate by fetching data and calculating stats

        // Get invoices
        const invoices = await invoicesApi.getAll();

        // Get payments
        const payments = await paymentsApi.getAll();

        // Get currencies
        const currencies = await currenciesApi.getAll();

        // Calculate stats
        const draftInvoices = invoices.filter(
          (inv) => inv.status === 'draft'
        ).length;
        const validatedInvoices = invoices.filter(
          (inv) => inv.status === 'validated'
        ).length;
        const approvedInvoices = invoices.filter(
          (inv) => inv.status === 'approved'
        ).length;
        const paidInvoices = invoices.filter((inv) =>
          ['paid_partial', 'paid_full'].includes(inv.status)
        ).length;
        const postedInvoices = invoices.filter(
          (inv) => inv.status === 'posted'
        ).length;

        const draftPayments = payments.filter(
          (p) => p.status === 'draft'
        ).length;
        const pendingPayments = payments.filter((p) =>
          ['validated', 'approved'].includes(p.status)
        ).length;

        const totalInvoiceAmount = invoices.reduce(
          (sum, inv) => sum + inv.total_ttc,
          0
        );
        const totalApprovedAmount = invoices
          .filter((inv) =>
            ['approved', 'paid_partial', 'paid_full', 'posted'].includes(
              inv.status
            )
          )
          .reduce((sum, inv) => sum + inv.total_ttc, 0);

        const pendingApprovalAmount = invoices
          .filter((inv) => inv.status === 'validated')
          .reduce((sum, inv) => sum + inv.total_ttc, 0);

        setStats({
          draftInvoices,
          validatedInvoices,
          approvedInvoices,
          paidInvoices,
          postedInvoices,
          draftPayments,
          pendingPayments,
          totalInvoiceAmount,
          totalApprovedAmount,
          pendingApprovalAmount,
          currencies: currencies.length,
        });
      } catch (error) {
        toast.error(t('errors.dashboard_stats_load_failed'));
        console.error('Error loading dashboard stats:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, []);

  return (
    <div className="container mx-auto py-8">
      <div className="flex items-center justify-between mb-6">
        <div className="flex gap-2">
          {isAssistant && (
            <Button onClick={() => router.push('/invoices/new')}>
              <Plus className="h-4 w-4 mr-2" />
              {t('create')} {t('invoice')}
            </Button>
          )}
          {isTreasury && (
            <Button onClick={() => router.push('/payments/new')}>
              <Plus className="h-4 w-4 mr-2" />
              {t('create_payment_batch')}
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <RefreshCw className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          defaultValue="overview">
          <TabsList className="mb-6">
            <TabsTrigger value="overview">{t('dashboard')}</TabsTrigger>
            <TabsTrigger value="invoices">{t('invoices')}</TabsTrigger>
            {/*  <TabsTrigger value="payments">{t('payments')}</TabsTrigger>
            <TabsTrigger value="suppliers">{t('supplier')}s</TabsTrigger> */}
            <TabsTrigger value="lifecycle">{t('lifecycle')}</TabsTrigger>
          </TabsList>

          <TabsContent value="overview">
            <OverviewInsights />
          </TabsContent>

          <TabsContent value="invoices">
            <InvoicesInsights />
          </TabsContent>
          {/* 
          <TabsContent value="payments">
            <PaymentsInsights />
          </TabsContent>

          <TabsContent value="suppliers">
            <SuppliersInsights />
          </TabsContent> */}

          <TabsContent value="lifecycle">
            <LifecycleInsights />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
