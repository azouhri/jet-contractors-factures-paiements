'use client';

import { useState, useEffect } from 'react';
import { format, differenceInDays } from 'date-fns';
import { useTranslation } from 'react-i18next';

// API
import {
  invoicesApi,
  paymentsApi,
  statusHistoryApi,
  StatusHistoryEntry,
} from '../../../../../lib/invoicingApi';

// Add utility import
import { formatAmount } from '../../../../../lib/utils';
import { API_BASE } from '@/lib/config';

// Add advances API import
const API_URL = API_BASE;

// Helper function to fetch from API
const fetchApi = async (endpoint: string, options: RequestInit = {}) => {
  const response = await fetch(`${API_URL}/api${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    credentials: 'include',
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`API Error: ${errorText}`);
    throw new Error('Failed to fetch advances');
  }

  return response.json();
};

const advancesApi = {
  getAll: async (filters?: Record<string, any>): Promise<any[]> => {
    let queryString = '';
    if (filters) {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== 'all') {
          params.append(key, String(value));
        }
      });
      queryString = params.toString();
      if (queryString) {
        queryString = `?${queryString}`;
      }
    }
    return fetchApi(`/invoicing/advances/${queryString}`);
  },
};

// UI Components
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { toast } from 'sonner';

import { dateFnsLocale } from '@/lib/utils';
// Type definitions for lifecycle data
interface InvoiceLifecycle {
  id: string;
  invoiceNumber: string;
  supplierName: string;
  fromDraftToValidated: number | null;
  fromValidatedToApproved: number | null;
  fromApprovedToFullyPaid: number | null;
  totalLifecycle: number | null;
  status: string;
  amount: number;
  createdAt: string;
  currency?: string;
  isTakeover?: boolean;
}

interface PaymentLifecycle {
  id: string;
  batchNumber: string;
  supplierName: string;
  fromPendingToValidated: number | null;
  fromValidatedToSent: number | null;
  fromSentToPaid: number | null;
  totalLifecycle: number | null;
  status: string;
  amount: number;
  createdAt: string;
  currency?: string;
}

// Add interface for advance lifecycle
interface AdvanceLifecycle {
  id: string;
  reference: string;
  supplierName: string;
  fromDraftToValidated: number | null;
  fromValidatedToApproved: number | null;
  fromApprovedToPosted: number | null;
  totalLifecycle: number | null;
  status: string;
  amount: number;
  createdAt: string;
  currency?: string;
}

/** Date that places a document in a year: invoice date, payment date, else creation date. */
const documentYear = (doc: any): string =>
  String(doc.invoice_date || doc.payment_date || doc.created_at || '').slice(0, 4);

export default function LifecycleInsights({ year = 'all' }: { year?: string }) {
  const { t } = useTranslation('lifecycle');
  const [activeTab, setActiveTab] = useState('invoices');
  const [invoiceLifecycles, setInvoiceLifecycles] = useState<
    InvoiceLifecycle[]
  >([]);
  const [paymentLifecycles, setPaymentLifecycles] = useState<
    PaymentLifecycle[]
  >([]);
  // Add state for advance lifecycles
  const [advanceLifecycles, setAdvanceLifecycles] = useState<
    AdvanceLifecycle[]
  >([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [statusHistoryData, setStatusHistoryData] = useState<
    Record<string, StatusHistoryEntry[]>
  >({});

  // Helper function to translate status with fallback options
  const translateStatus = (
    status: string,
    type: 'invoice' | 'payment' | 'advance'
  ): string => {
    // First try specific type translation
    const typeKey = `status.${type}.${status}`;
    const typeTranslation = t(typeKey);
    if (typeTranslation !== typeKey) return typeTranslation;

    // Then try common status translation
    const commonKey = `common_status.${status}`;
    const commonTranslation = t(commonKey);
    if (commonTranslation !== commonKey) return commonTranslation;

    // Map specific status values seen in the screenshot
    const statusMap: Record<string, string> = {
      validated: 'Validé',
      payment_posted: 'Paiement Comptabilisé',
      paid_full: 'Payé Intégralement',
      draft: 'Brouillon',
      approved: 'Approuvé',
      posted: 'Comptabilisé',
    };

    if (statusMap[status]) return statusMap[status];

    // Fall back to original status
    return status;
  };

  // First, fetch all documents and their status history in one batch
  useEffect(() => {
    const fetchAllDocuments = async () => {
      setLoading(true);
      try {
        // Get all documents
        const [allInvoices, allPayments, allAdvances] = await Promise.all([
          invoicesApi.getAll(),
          paymentsApi.getAll(),
          advancesApi.getAll(),
        ]);
        const inYear = (doc: any) => year === 'all' || documentYear(doc) === year;
        const invoices = allInvoices.filter(inYear);
        const payments = allPayments.filter(inYear);
        const advances = allAdvances.filter(inYear);

        // Prepare object IDs for bulk status history request
        const objectIds = [
          ...invoices.map((invoice) => ({
            type: 'invoice' as const,
            id: invoice.id,
          })),
          ...payments.map((payment) => ({
            type: 'payment' as const,
            id: payment.id,
          })),
          ...advances.map((advance) => ({
            type: 'advance' as const,
            id: advance.id,
          })),
        ];

        // Get all status history data in one request
        const historyData = await statusHistoryApi.getBulkHistory(objectIds);
        setStatusHistoryData(historyData);

        // Now process the data for each document type
        processInvoiceData(invoices, historyData);
        processPaymentData(payments, historyData);
        processAdvanceData(advances, historyData);
      } catch (error) {
        toast.error(t('errors.data_fetch'));
        console.error('Error loading document data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchAllDocuments();
  }, [t, year]);

  // Process invoice data using the bulk history data
  const processInvoiceData = (
    invoices: any[],
    historyData: Record<string, StatusHistoryEntry[]>
  ) => {
    const lifecycleData = invoices.map((invoice) => {
      const createdAt = new Date(invoice.created_at);
      const draftDate = createdAt;
      let validatedDate = null;
      let approvedDate = null;
      let fullyPaidDate = null;

      // Use the history data from the bulk request
      const history = historyData[`invoice:${invoice.id}`] || [];

      if (history.length > 0) {
        for (const entry of history) {
          // Draft to validated transition
          if (
            entry.from_status === 'draft' &&
            entry.to_status === 'validated'
          ) {
            validatedDate = new Date(entry.changed_at);
          }
          // Validated to approved transition
          else if (
            entry.from_status === 'validated' &&
            entry.to_status === 'approved'
          ) {
            approvedDate = new Date(entry.changed_at);
          }
          // Final payment transition
          else if (
            (entry.from_status === 'paid_partial' &&
              entry.to_status === 'paid_full') ||
            (entry.from_status === 'approved' &&
              entry.to_status === 'paid_full') ||
            (entry.from_status === 'liability_posted' &&
              entry.to_status === 'paid_full')
          ) {
            fullyPaidDate = new Date(entry.changed_at);
          }
        }
      }

      // Calculate days between stages
      const fromDraftToValidated = validatedDate
        ? differenceInDays(validatedDate, draftDate)
        : null;
      const fromValidatedToApproved =
        approvedDate && validatedDate
          ? differenceInDays(approvedDate, validatedDate)
          : null;
      const fromApprovedToFullyPaid =
        fullyPaidDate && approvedDate
          ? differenceInDays(fullyPaidDate, approvedDate)
          : null;
      const totalLifecycle = fullyPaidDate
        ? differenceInDays(fullyPaidDate, draftDate)
        : null;

      // Translate status with fallback to the original status if no translation exists
      const statusKey = `status.invoice.${invoice.status}`;
      const translatedStatus = t(statusKey);
      // If the translation key doesn't exist, t() will return the key itself
      const status =
        translatedStatus === statusKey ? invoice.status : translatedStatus;

      return {
        id: invoice.id,
        invoiceNumber: invoice.invoice_number,
        supplierName: invoice.supplier_name || invoice.code_tiers,
        isTakeover: Boolean(invoice.is_takeover),
        fromDraftToValidated,
        fromValidatedToApproved,
        fromApprovedToFullyPaid,
        totalLifecycle,
        status: translateStatus(status, 'invoice'),
        amount: invoice.total_ttc,
        // the invoice date (imported invoices were all created on the import day)
        createdAt: format(new Date(invoice.invoice_date || invoice.created_at), 'PPP', { locale: dateFnsLocale() }),
        currency: (invoice as any).currency_details?.code || (invoice as any).currency || 'XOF',
      };
    });

    setInvoiceLifecycles(lifecycleData);
  };

  // Process payment data using the bulk history data
  const processPaymentData = (
    payments: any[],
    historyData: Record<string, StatusHistoryEntry[]>
  ) => {
    const lifecycleData = payments.map((payment) => {
      const createdAt = new Date(payment.created_at);
      const pendingDate = createdAt;
      let validatedDate = null;
      let sentDate = null;
      let paidDate = null;

      // Use the history data from the bulk request
      const history = historyData[`payment:${payment.id}`] || [];

      if (history.length > 0) {
        for (const entry of history) {
          // Pending to validated transition
          if (
            entry.from_status === 'pending' &&
            entry.to_status === 'validated'
          ) {
            validatedDate = new Date(entry.changed_at);
          }
          // Validated to sent transition
          else if (
            entry.from_status === 'validated' &&
            entry.to_status === 'sent'
          ) {
            sentDate = new Date(entry.changed_at);
          }
          // Sent to paid transition
          else if (
            (entry.from_status === 'sent' && entry.to_status === 'paid') ||
            (entry.from_status === 'processing' && entry.to_status === 'paid')
          ) {
            paidDate = new Date(entry.changed_at);
          }
        }
      }

      // Calculate days between stages
      const fromPendingToValidated = validatedDate
        ? differenceInDays(validatedDate, pendingDate)
        : null;
      const fromValidatedToSent =
        sentDate && validatedDate
          ? differenceInDays(sentDate, validatedDate)
          : null;
      const fromSentToPaid =
        paidDate && sentDate ? differenceInDays(paidDate, sentDate) : null;
      const totalLifecycle = paidDate
        ? differenceInDays(paidDate, pendingDate)
        : null;

      // Translate status with fallback to the original status if no translation exists
      const statusKey = `status.payment.${payment.status}`;
      const translatedStatus = t(statusKey);
      // If the translation key doesn't exist, t() will return the key itself
      const status =
        translatedStatus === statusKey ? payment.status : translatedStatus;

      return {
        id: payment.id,
        batchNumber:
          payment.batch_number || `Batch-${payment.id.substring(0, 6)}`,
        supplierName:
          (payment as any).supplier?.legal_name || payment.code_tiers,
        fromPendingToValidated,
        fromValidatedToSent,
        fromSentToPaid,
        totalLifecycle,
        status: translateStatus(status, 'payment'),
        amount: payment.total_amount,
        createdAt: format(new Date(payment.payment_date || payment.created_at), 'PPP', { locale: dateFnsLocale() }),
        currency: (payment as any).currency_details?.code || (payment as any).currency || 'XOF',
      };
    });

    setPaymentLifecycles(lifecycleData);
  };

  // Process advance data using the bulk history data
  const processAdvanceData = (
    advances: any[],
    historyData: Record<string, StatusHistoryEntry[]>
  ) => {
    const lifecycleData = advances.map((advance) => {
      const createdAt = new Date(advance.created_at);
      const draftDate = createdAt;
      let validatedDate = null;
      let approvedDate = null;
      let postedDate = null;

      // Use the history data from the bulk request
      const history = historyData[`advance:${advance.id}`] || [];

      if (history.length > 0) {
        for (const entry of history) {
          // Draft to validated transition
          if (
            entry.from_status === 'draft' &&
            entry.to_status === 'validated'
          ) {
            validatedDate = new Date(entry.changed_at);
          }
          // Validated to approved transition
          else if (
            entry.from_status === 'validated' &&
            entry.to_status === 'approved'
          ) {
            approvedDate = new Date(entry.changed_at);
          }
          // Approved to posted transition
          else if (
            entry.from_status === 'approved' &&
            entry.to_status === 'posted'
          ) {
            postedDate = new Date(entry.changed_at);
          }
        }
      }

      // Calculate days between stages
      const fromDraftToValidated = validatedDate
        ? differenceInDays(validatedDate, draftDate)
        : null;
      const fromValidatedToApproved =
        approvedDate && validatedDate
          ? differenceInDays(approvedDate, validatedDate)
          : null;
      const fromApprovedToPosted =
        postedDate && approvedDate
          ? differenceInDays(postedDate, approvedDate)
          : null;
      const totalLifecycle = postedDate
        ? differenceInDays(postedDate, draftDate)
        : null;

      // Translate status with fallback to the original status if no translation exists
      const statusKey = `status.advance.${advance.status}`;
      const translatedStatus = t(statusKey);
      // If the translation key doesn't exist, t() will return the key itself
      const status =
        translatedStatus === statusKey ? advance.status : translatedStatus;

      return {
        id: advance.id,
        reference: advance.reference,
        supplierName:
          (advance as any).supplier_details?.legal_name || advance.code_tiers,
        fromDraftToValidated,
        fromValidatedToApproved,
        fromApprovedToPosted,
        totalLifecycle,
        status: translateStatus(status, 'advance'),
        amount: advance.amount,
        createdAt: format(new Date(advance.created_at), 'PPP', { locale: dateFnsLocale() }),
        currency: (advance as any).currency_details?.code || (advance as any).currency || 'XOF',
      };
    });

    setAdvanceLifecycles(lifecycleData);
  };

  // Calculate statistics
  const invoiceStats = {
    averageDraftToValidated: calculateAverage(
      invoiceLifecycles.map((i) => i.fromDraftToValidated)
    ),
    averageValidatedToApproved: calculateAverage(
      invoiceLifecycles.map((i) => i.fromValidatedToApproved)
    ),
    averageApprovedToFullyPaid: calculateAverage(
      invoiceLifecycles.map((i) => i.fromApprovedToFullyPaid)
    ),
    averageTotalLifecycle: calculateAverage(
      invoiceLifecycles.map((i) => i.totalLifecycle)
    ),
  };

  const paymentStats = {
    averagePendingToValidated: calculateAverage(
      paymentLifecycles.map((i) => i.fromPendingToValidated)
    ),
    averageValidatedToSent: calculateAverage(
      paymentLifecycles.map((i) => i.fromValidatedToSent)
    ),
    averageSentToPaid: calculateAverage(
      paymentLifecycles.map((i) => i.fromSentToPaid)
    ),
    averageTotalLifecycle: calculateAverage(
      paymentLifecycles.map((i) => i.totalLifecycle)
    ),
  };

  // Add advance statistics
  const advanceStats = {
    averageDraftToValidated: calculateAverage(
      advanceLifecycles.map((i) => i.fromDraftToValidated)
    ),
    averageValidatedToApproved: calculateAverage(
      advanceLifecycles.map((i) => i.fromValidatedToApproved)
    ),
    averageApprovedToPosted: calculateAverage(
      advanceLifecycles.map((i) => i.fromApprovedToPosted)
    ),
    averageTotalLifecycle: calculateAverage(
      advanceLifecycles.map((i) => i.totalLifecycle)
    ),
  };

  const withDays = (value: number | string) =>
    typeof value === 'number' ? `${value} ${t('table.days')}` : value;

  // Utility function to calculate average from an array of numbers that may include null values
  function calculateAverage(numbers: (number | null)[]): number | string {
    const validNumbers = numbers.filter((num): num is number => num !== null);
    if (validNumbers.length === 0) return '—';
    return Math.round(
      validNumbers.reduce((sum, num) => sum + num, 0) / validNumbers.length
    );
  }

  return (
    <div className="space-y-4">
      <Tabs
        defaultValue="invoices"
        value={activeTab}
        onValueChange={setActiveTab}
        className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="invoices">{t('tabs.invoices')}</TabsTrigger>
          <TabsTrigger value="payments">{t('tabs.payments')}</TabsTrigger>
          <TabsTrigger value="advances">{t('tabs.advances')}</TabsTrigger>
        </TabsList>

        <TabsContent
          value="invoices"
          className="mt-6 space-y-4">
          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('invoice_stages.draft_to_validated.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(invoiceStats.averageDraftToValidated)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('invoice_stages.draft_to_validated.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('invoice_stages.validated_to_approved.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(invoiceStats.averageValidatedToApproved)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('invoice_stages.validated_to_approved.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('invoice_stages.approved_to_paid.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(invoiceStats.averageApprovedToFullyPaid)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('invoice_stages.approved_to_paid.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('invoice_stages.total_lifecycle.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(invoiceStats.averageTotalLifecycle)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('invoice_stages.total_lifecycle.description')}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.invoice.number')}</TableHead>
                  <TableHead>{t('table.invoice.supplier')}</TableHead>
                  <TableHead>{t('table.invoice.amount')}</TableHead>
                  <TableHead>{t('table.invoice.status')}</TableHead>
                  <TableHead>{t('table.invoice.draft_to_validated')}</TableHead>
                  <TableHead>
                    {t('table.invoice.validated_to_approved')}
                  </TableHead>
                  <TableHead>{t('table.invoice.approved_to_paid')}</TableHead>
                  <TableHead>{t('table.invoice.total_lifecycle')}</TableHead>
                  <TableHead>{t('table.invoice.created')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center py-4">
                      {t('table.loading')}
                    </TableCell>
                  </TableRow>
                ) : invoiceLifecycles.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center py-4">
                      {t('table.no_invoice_data')}
                    </TableCell>
                  </TableRow>
                ) : (
                  invoiceLifecycles.map((invoice) => (
                    <TableRow key={invoice.id}>
                      <TableCell className="font-medium">
                        {invoice.invoiceNumber}
                      </TableCell>
                      <TableCell>{invoice.supplierName}</TableCell>
                      <TableCell>
                        {formatAmount(invoice.amount, { currency: invoice.currency || 'XOF' })}
                      </TableCell>
                      <TableCell>
                        <div>{invoice.status}</div>
                        {invoice.isTakeover && (
                          <div className="text-xs text-muted-foreground">{t('table.invoice.takeover')}</div>
                        )}
                      </TableCell>
                      <TableCell>
                        {invoice.fromDraftToValidated !== null
                          ? `${invoice.fromDraftToValidated} ${t('table.days')}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {invoice.fromValidatedToApproved !== null
                          ? `${invoice.fromValidatedToApproved} ${t(
                              'table.days'
                            )}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {invoice.fromApprovedToFullyPaid !== null
                          ? `${invoice.fromApprovedToFullyPaid} ${t(
                              'table.days'
                            )}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {invoice.totalLifecycle !== null
                          ? `${invoice.totalLifecycle} ${t('table.days')}`
                          : '-'}
                      </TableCell>
                      <TableCell>{invoice.createdAt}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent
          value="payments"
          className="mt-6 space-y-4">
          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('payment_stages.pending_to_validated.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(paymentStats.averagePendingToValidated)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('payment_stages.pending_to_validated.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('payment_stages.validated_to_sent.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(paymentStats.averageValidatedToSent)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('payment_stages.validated_to_sent.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('payment_stages.sent_to_paid.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(paymentStats.averageSentToPaid)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('payment_stages.sent_to_paid.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('payment_stages.total_lifecycle.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(paymentStats.averageTotalLifecycle)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('payment_stages.total_lifecycle.description')}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.payment.batch')}</TableHead>
                  <TableHead>{t('table.payment.supplier')}</TableHead>
                  <TableHead>{t('table.payment.amount')}</TableHead>
                  <TableHead>{t('table.payment.status')}</TableHead>
                  <TableHead>
                    {t('table.payment.pending_to_validated')}
                  </TableHead>
                  <TableHead>{t('table.payment.validated_to_sent')}</TableHead>
                  <TableHead>{t('table.payment.sent_to_paid')}</TableHead>
                  <TableHead>{t('table.payment.total_lifecycle')}</TableHead>
                  <TableHead>{t('table.payment.created')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center py-4">
                      {t('table.loading')}
                    </TableCell>
                  </TableRow>
                ) : paymentLifecycles.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center py-4">
                      {t('table.no_payment_data')}
                    </TableCell>
                  </TableRow>
                ) : (
                  paymentLifecycles.map((payment) => (
                    <TableRow key={payment.id}>
                      <TableCell className="font-medium">
                        {payment.batchNumber}
                      </TableCell>
                      <TableCell>{payment.supplierName}</TableCell>
                      <TableCell>
                        {formatAmount(payment.amount, { currency: payment.currency || 'XOF' })}
                      </TableCell>
                      <TableCell>{payment.status}</TableCell>
                      <TableCell>
                        {payment.fromPendingToValidated !== null
                          ? `${payment.fromPendingToValidated} ${t(
                              'table.days'
                            )}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {payment.fromValidatedToSent !== null
                          ? `${payment.fromValidatedToSent} ${t('table.days')}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {payment.fromSentToPaid !== null
                          ? `${payment.fromSentToPaid} ${t('table.days')}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {payment.totalLifecycle !== null
                          ? `${payment.totalLifecycle} ${t('table.days')}`
                          : '-'}
                      </TableCell>
                      <TableCell>{payment.createdAt}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent
          value="advances"
          className="mt-6 space-y-4">
          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('advance_stages.draft_to_validated.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(advanceStats.averageDraftToValidated)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('advance_stages.draft_to_validated.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('advance_stages.validated_to_approved.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(advanceStats.averageValidatedToApproved)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('advance_stages.validated_to_approved.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('advance_stages.approved_to_posted.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(advanceStats.averageApprovedToPosted)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('advance_stages.approved_to_posted.description')}
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {t('advance_stages.total_lifecycle.title')}
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {withDays(advanceStats.averageTotalLifecycle)}
                </div>
                <p className="text-xs text-muted-foreground">
                  {t('advance_stages.total_lifecycle.description')}
                </p>
              </CardContent>
            </Card>
          </div>

          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('table.advance.reference')}</TableHead>
                  <TableHead>{t('table.advance.supplier')}</TableHead>
                  <TableHead>{t('table.advance.amount')}</TableHead>
                  <TableHead>{t('table.advance.status')}</TableHead>
                  <TableHead>{t('table.advance.draft_to_validated')}</TableHead>
                  <TableHead>
                    {t('table.advance.validated_to_approved')}
                  </TableHead>
                  <TableHead>{t('table.advance.approved_to_posted')}</TableHead>
                  <TableHead>{t('table.advance.total_lifecycle')}</TableHead>
                  <TableHead>{t('table.advance.created')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center py-4">
                      {t('table.loading')}
                    </TableCell>
                  </TableRow>
                ) : advanceLifecycles.length === 0 ? (
                  <TableRow>
                    <TableCell
                      colSpan={9}
                      className="text-center py-4">
                      {t('table.no_advance_data')}
                    </TableCell>
                  </TableRow>
                ) : (
                  advanceLifecycles.map((advance) => (
                    <TableRow key={advance.id}>
                      <TableCell className="font-medium">
                        {advance.reference}
                      </TableCell>
                      <TableCell>{advance.supplierName}</TableCell>
                      <TableCell>
                        {formatAmount(advance.amount, { currency: advance.currency || 'XOF' })}
                      </TableCell>
                      <TableCell>{advance.status}</TableCell>
                      <TableCell>
                        {advance.fromDraftToValidated !== null
                          ? `${advance.fromDraftToValidated} ${t('table.days')}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {advance.fromValidatedToApproved !== null
                          ? `${advance.fromValidatedToApproved} ${t(
                              'table.days'
                            )}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {advance.fromApprovedToPosted !== null
                          ? `${advance.fromApprovedToPosted} ${t('table.days')}`
                          : '-'}
                      </TableCell>
                      <TableCell>
                        {advance.totalLifecycle !== null
                          ? `${advance.totalLifecycle} ${t('table.days')}`
                          : '-'}
                      </TableCell>
                      <TableCell>{advance.createdAt}</TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
