'use client';
import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';

// Custom hooks
import { useRole } from '@/hooks/useRole';

// Utilities
import { formatAmount, dateFnsLocale, formatDateTime } from '@/lib/utils';

// API
import { invoicesApi, Invoice } from '../../../../lib/invoicingApi';

// UI Components
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  ArrowLeft,
  CheckCircle,
  XCircle,
  FileOutput,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { InvoicePaymentData } from '@/components/invoices/InvoicePaymentModal';
import { InvoicePaymentModal } from '@/components/invoices/InvoicePaymentModal';

// Status badge component
function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation('invoices');
  let variant = 'default';
  const label = t(`statuses.${status}`) || status;

  switch (status) {
    case 'draft':
      variant = 'outline';
      break;
    case 'validated':
      variant = 'secondary';
      break;
    case 'approved':
      variant = 'default';
      break;
    case 'paid_partial':
    case 'paid_full':
      variant = 'success';
      break;
    case 'liability_posted':
    case 'payment_posted':
      variant = 'destructive';
      break;
  }

  return <Badge variant={variant as any}>{label}</Badge>;
}

// Format date function
const formatDate = (dateString: string) => {
  try {
    return format(new Date(dateString), 'PPP', { locale: dateFnsLocale() });
  } catch (error) {
    return dateString;
  }
};

export default function InvoiceDetailPage() {
  const { t } = useTranslation('invoices');

  // Use the useParams hook to get the params in a client component
  const params = useParams();
  const invoiceId = params.id as string;

  const router = useRouter();
  const {
    isAssistant,
    isAccountant,
    isManager,
    isTreasury,
    isAdmin,
    canValidateInvoice,
    canApproveInvoice,
    canPostInvoice,
  } = useRole();

  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState<boolean>(false);
  const [currentAction, setCurrentAction] = useState<string>('');
  const [paymentHistory, setPaymentHistory] = useState<any>(null);
  const [activeTab, setActiveTab] = useState<string>('details');

  // Open the payments tab directly when asked (?tab=payments, from the invoice list menu)
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('tab') === 'payments') {
      setActiveTab('payments');
    }
  }, []);
  const [paymentModalOpen, setPaymentModalOpen] = useState<boolean>(false);
  const [paymentLoading, setPaymentLoading] = useState<boolean>(false);
  const [paymentType, setPaymentType] = useState<'full' | 'partial'>('full');

  // Fetch invoice data
  useEffect(() => {
    const fetchInvoice = async () => {
      if (!invoiceId) return;

      setLoading(true);
      try {
        const data = await invoicesApi.getById(invoiceId);
        setInvoice(data);
      } catch (error) {
        toast.error(t('toast.invoice_detail_failed'));
        console.error('Error loading invoice:', error);
        router.push('/invoices');
      } finally {
        setLoading(false);
      }
    };

    fetchInvoice();
  }, [invoiceId, router, t]);

  // Calculate totals
  const calculateTotal = (lines: any[]) => {
    return lines.reduce((sum, line) => sum + line.amount_ht, 0);
  };

  const calculateTotalTax = (lines: any[]) => {
    return lines.reduce(
      (sum, line) => sum + (line.amount_ht * line.tva) / 100,
      0
    );
  };

  // Handle invoice actions
  const handleAction = (action: string) => {
    setCurrentAction(action);
    setConfirmDialogOpen(true);
  };

  const confirmAction = async () => {
    setActionLoading(true);
    setConfirmDialogOpen(false);

    try {
      if (!invoice) return;

      switch (currentAction) {
        case 'validate':
          await invoicesApi.validate(invoice.id);
          toast.success(t('toast.invoice_validated'));
          break;
        case 'approve':
          await invoicesApi.approve(invoice.id);
          toast.success(t('toast.invoice_approved'));
          break;
        case 'send_back':
          await invoicesApi.sendBack(invoice.id);
          toast.success(t('toast.invoice_sent_back'));
          break;
        case 'post':
          await invoicesApi.post(invoice.id);
          toast.success(t('toast.invoice_posted'));
          break;
        default:
          break;
      }

      // Refresh invoice data
      const updatedInvoice = await invoicesApi.getById(invoice.id);
      setInvoice(updatedInvoice);
    } catch (error) {
      toast.error(
        t('toast.action_failed', {
          action: t(`detail.sections.actions.${currentAction}`),
        })
      );
      console.error(`Error performing action ${currentAction}:`, error);
    } finally {
      setActionLoading(false);
      setCurrentAction('');
    }
  };

  // Get action button label and description
  const getActionLabel = (action: string) => {
    const actions: Record<string, { label: string; description: string }> = {
      validate: {
        label: t('detail.sections.actions.validate'),
        description: t('detail.confirm_dialog.validate.description'),
      },
      approve: {
        label: t('detail.sections.actions.approve'),
        description: t('detail.confirm_dialog.approve.description'),
      },
      send_back: {
        label: t('detail.sections.actions.send_back'),
        description: t('detail.confirm_dialog.send_back.description'),
      },
      post: {
        label: t('detail.sections.actions.post'),
        description: t('detail.confirm_dialog.post.description'),
      },
    };

    return actions[action] || { label: '', description: '' };
  };

  // Add this function to the component
  const fetchPaymentHistory = async () => {
    if (!invoice) return;

    try {
      const paymentHistory = await invoicesApi.getPaymentHistory(invoice.id);
      setPaymentHistory(paymentHistory);
    } catch (error) {
      console.error('Failed to fetch payment history:', error);
    }
  };

  // Add this useEffect hook to the component
  useEffect(() => {
    if (invoice && invoice.id && activeTab === 'payments') {
      fetchPaymentHistory();
    }
  }, [invoice, activeTab]);

  // Add payment handler
  const handlePayment = (type: 'full' | 'partial') => {
    setPaymentType(type);
    setPaymentModalOpen(true);
  };

  // Add submitPayment handler
  const submitPayment = async (data: InvoicePaymentData) => {
    if (!invoice) return;

    setPaymentLoading(true);
    try {
      // Validate that payment amount is not greater than remaining amount
      if (data.amount > invoice.remaining_amount) {
        toast.error(t('toast.payment_exceeds_remaining'));
        return;
      }

      // Determine if this is a full payment based on the amount being equal to remaining
      // Use a small epsilon for floating point comparison
      const isFullPayment =
        Math.abs(data.amount - invoice.remaining_amount) < 0.01;

      // Use the appropriate API method based on payment type
      if (isFullPayment || paymentType === 'full') {
        await invoicesApi.markPaidFull(invoice.id, data);
        toast.success(t('toast.payment_recorded_full'));
      } else {
        await invoicesApi.markPaidPartial(invoice.id, data);
        toast.success(t('toast.payment_recorded_partial'));
      }

      // Close modal and refresh invoice data
      setPaymentModalOpen(false);
      const updatedInvoice = await invoicesApi.getById(invoice.id);
      setInvoice(updatedInvoice);

      // Refresh payment history if on that tab
      if (activeTab === 'payments') {
        fetchPaymentHistory();
      }
    } catch (error) {
      toast.error(t('toast.payment_failed'));
      console.error('Error recording payment:', error);
    } finally {
      setPaymentLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="container mx-auto py-8">
        <div className="flex justify-center items-center h-64">
          <p>{t('detail.loading')}</p>
        </div>
      </div>
    );
  }

  if (!invoice) {
    return (
      <div className="container mx-auto py-8">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>{t('common.error')}</AlertTitle>
          <AlertDescription>{t('detail.not_found')}</AlertDescription>
        </Alert>
        <div className="mt-4">
          <Button onClick={() => router.push('/invoices')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            {t('detail.back')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8">
      <div className="flex justify-between items-start mb-6">
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => router.push('/invoices')}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
        </div>
        <StatusBadge status={invoice.status} />
      </div>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="mt-6">
        <TabsList>
          <TabsTrigger value="details">
            {t('detail.sections.details.title')}
          </TabsTrigger>
          <TabsTrigger value="payments">
            {t('detail.sections.payments.title')}
          </TabsTrigger>
        </TabsList>

        <TabsContent
          value="details"
          className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('detail.sections.details.title')}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-4">
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">
                    {t('detail.sections.details.invoice_number')}
                  </dt>
                  <dd className="text-lg font-semibold">
                    {invoice.invoice_number}
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">
                    {t('detail.sections.details.status')}
                  </dt>
                  <dd>
                    <StatusBadge status={invoice.status} />
                  </dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">
                    {t('detail.sections.details.invoice_date')}
                  </dt>
                  <dd>{formatDate(invoice.invoice_date)}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">
                    {t('list.supplier_code')}
                  </dt>
                  <dd>{invoice.code_tiers}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">
                    {t('detail.sections.details.created_by')}
                  </dt>
                  <dd>{invoice.created_by_name || 'Unknown'}</dd>
                </div>
                <div>
                  <dt className="text-sm font-medium text-muted-foreground">
                    {t('detail.sections.details.created_at')}
                  </dt>
                  <dd>{formatDateTime(invoice.created_at)}</dd>
                </div>
              </dl>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent
          value="payments"
          className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>{t('detail.sections.payments.title')}</CardTitle>
              <CardDescription>
                {t('detail.sections.payments.description')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {paymentHistory ? (
                <>
                  <div className="mb-4">
                    <h3 className="text-lg font-medium">
                      {t('new.summary_section.title')}
                    </h3>
                    <div className="grid grid-cols-2 gap-4 mt-2">
                      <div>
                        <p className="text-sm text-muted-foreground">
                          {t('payment_dialog.total_amount')}
                        </p>
                        <p className="font-medium">
                          {formatAmount(invoice?.total_ttc, {
                            currency: invoice?.currency,
                          })}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">
                          {t('detail.sections.amount.paid_amount')}
                        </p>
                        <p className="font-medium">
                          {formatAmount(paymentHistory.total_paid, {
                            currency: invoice?.currency,
                          })}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">
                          {t('payment_dialog.remaining_amount')}
                        </p>
                        <p className="font-medium">
                          {formatAmount(paymentHistory.remaining_amount, {
                            currency: invoice?.currency,
                          })}
                        </p>
                      </div>
                      <div>
                        <p className="text-sm text-muted-foreground">
                          {t('list.status')}
                        </p>
                        <StatusBadge status={invoice?.status} />
                      </div>
                    </div>
                  </div>

                  {paymentHistory.manual_payments.length > 0 && (
                    <div className="mb-6">
                      <h3 className="text-lg font-medium mb-2">
                        {t('detail.sections.payments.manual_title')}
                      </h3>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>
                              {t('detail.sections.payments.payment_date')}
                            </TableHead>
                            <TableHead>
                              {t('detail.sections.payments.amount')}
                            </TableHead>
                            <TableHead>
                              {t('detail.sections.payments.method')}
                            </TableHead>
                            <TableHead>
                              {t('detail.sections.payments.reference')}
                            </TableHead>
                            <TableHead>
                              {t('detail.sections.payments.recorded_by')}
                            </TableHead>
                            <TableHead>
                              {t('detail.sections.payments.notes')}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {paymentHistory.manual_payments.map(
                            (payment: any) => (
                              <TableRow key={payment.id}>
                                <TableCell>
                                  {formatDate(payment.payment_date)}
                                </TableCell>
                                <TableCell>
                                  {formatAmount(payment.amount, {
                                    currency: invoice?.currency,
                                  })}
                                </TableCell>
                                <TableCell>
                                  {payment.payment_method_display}
                                </TableCell>
                                <TableCell>
                                  {payment.reference_number || '-'}
                                </TableCell>
                                <TableCell>{payment.created_by_name}</TableCell>
                                <TableCell className="max-w-xs text-sm text-muted-foreground">
                                  {payment.notes || '-'}
                                </TableCell>
                              </TableRow>
                            )
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  )}

                  {paymentHistory.automatic_payments.length > 0 && (
                    <div>
                      <h3 className="text-lg font-medium mb-2">
                        {t('detail.sections.payments.batch_title')}
                      </h3>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>
                              {t('detail.sections.payments.batch_number')}
                            </TableHead>
                            <TableHead>
                              {t('detail.sections.payments.amount')}
                            </TableHead>
                            <TableHead>
                              {t('detail.sections.amount.fx_rate')}
                            </TableHead>
                            <TableHead>
                              {t('detail.sections.payments.payment_date')}
                            </TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {paymentHistory.automatic_payments.map(
                            (payment: any) => (
                              <TableRow key={payment.id}>
                                <TableCell>
                                  {payment.batch_number ||
                                    (payment.advance_number
                                      ? `${t('detail.sections.payments.advance')} ${payment.advance_number}`
                                      : '-')}
                                  {payment.batch_status &&
                                    payment.batch_status !== 'paid' &&
                                    payment.batch_status !== 'posted' && (
                                      <span className="ml-2 text-xs text-muted-foreground">
                                        ({t('detail.sections.payments.pending_batch')})
                                      </span>
                                    )}
                                </TableCell>
                                <TableCell>
                                  {formatAmount(payment.amount_applied, {
                                    currency: invoice?.currency,
                                  })}
                                </TableCell>
                                <TableCell>
                                  {formatAmount(payment.inv_fx_rate, {
                                    decimals: 4,
                                  })}
                                </TableCell>
                                <TableCell>
                                  {payment.payment_date
                                    ? formatDate(payment.payment_date)
                                    : '-'}
                                </TableCell>
                              </TableRow>
                            )
                          )}
                        </TableBody>
                      </Table>
                    </div>
                  )}

                  {paymentHistory.manual_payments.length === 0 &&
                    paymentHistory.automatic_payments.length === 0 && (
                      <div className="text-center py-8">
                        <p className="text-muted-foreground">
                          {t('detail.sections.payments.no_payments')}
                        </p>
                      </div>
                    )}
                </>
              ) : (
                <div className="flex justify-center py-8">
                  <p>{t('detail.loading')}</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <div className="grid md:grid-cols-2 gap-6 mt-6 mb-6">
        <Card>
          <CardHeader>
            <CardTitle>{t('detail.sections.amount.title')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.amount.currency')}
                </dt>
                <dd className="text-lg font-semibold">
                  {invoice.currency} ({invoice.currency_details?.name})
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.amount.fx_rate')}
                </dt>
                <dd>{formatAmount(invoice.fx_rate, { decimals: 4 })}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('list.total_ht')}
                </dt>
                <dd className="text-lg font-semibold">
                  {formatAmount(invoice.total_ht, {
                    currencySymbol: invoice.currency_details?.symbol,
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('list.total_ttc')}
                </dt>
                <dd className="text-lg font-semibold">
                  {formatAmount(invoice.total_ttc, {
                    currencySymbol: invoice.currency_details?.symbol,
                  })}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('list.remaining_amount')}
                </dt>
                <dd className="text-lg font-semibold">
                  {formatAmount(invoice.remaining_amount, {
                    currencySymbol: invoice.currency_details?.symbol,
                  })}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t('detail.sections.invoice_lines.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Line #</TableHead>
                <TableHead>Article Code</TableHead>
                <TableHead>
                  {t('detail.sections.invoice_lines.gl_account')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.invoice_lines.quantity')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.invoice_lines.unit_price')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.invoice_lines.vat_rate')} (%)
                </TableHead>
                <TableHead>{t('list.total_ht')}</TableHead>
                <TableHead>
                  {t('detail.sections.invoice_lines.vat_amount')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoice.lines.map((line) => (
                <TableRow key={line.id || line.line_no}>
                  <TableCell>{line.line_no}</TableCell>
                  <TableCell>{line.code_art}</TableCell>
                  <TableCell>{line.gl_account}</TableCell>
                  <TableCell>{line.qty}</TableCell>
                  <TableCell>
                    {formatAmount(line.unit_price, {
                      currencySymbol: invoice.currency_details?.symbol,
                    })}
                  </TableCell>
                  <TableCell>{line.tva}%</TableCell>
                  <TableCell>
                    {formatAmount(line.amount_ht, {
                      currencySymbol: invoice.currency_details?.symbol,
                    })}
                  </TableCell>
                  <TableCell>
                    {formatAmount((line.amount_ht * line.tva) / 100, {
                      currencySymbol: invoice.currency_details?.symbol,
                    })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableCaption>
              <div className="flex justify-end">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-right">
                  <dt className="font-medium">
                    {t('new.summary_section.subtotal')}:
                  </dt>
                  <dd>
                    {formatAmount(invoice.total_ht, {
                      currencySymbol: invoice.currency_details?.symbol,
                    })}
                  </dd>
                  <dt className="font-medium">
                    {t('new.summary_section.vat_amount')}:
                  </dt>
                  <dd>
                    {formatAmount(calculateTotalTax(invoice.lines), {
                      currencySymbol: invoice.currency_details?.symbol,
                    })}
                  </dd>
                  <dt className="font-medium text-lg">
                    {t('new.summary_section.total_amount')}:
                  </dt>
                  <dd className="font-bold text-lg">
                    {formatAmount(invoice.total_ttc, {
                      currencySymbol: invoice.currency_details?.symbol,
                    })}
                  </dd>
                </dl>
              </div>
            </TableCaption>
          </Table>
        </CardContent>
      </Card>

      {/* Action buttons based on invoice status and user role */}
      <Card>
        <CardHeader>
          <CardTitle>{t('detail.sections.actions.title')}</CardTitle>
          <CardDescription>
            {t('detail.sections.actions.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4">
            {/* Validate invoice - accountant can validate draft invoices */}
            {canValidateInvoice && invoice.status === 'draft' && (
              <Button
                variant="outline"
                onClick={() => handleAction('validate')}
                disabled={actionLoading}>
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.validate')}
              </Button>
            )}

            {/* Send back to draft - accountant can send validated invoices back to draft */}
            {canValidateInvoice && invoice.status === 'validated' && (
              <Button
                variant="outline"
                onClick={() => handleAction('send_back')}
                disabled={actionLoading}>
                <XCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.send_back')}
              </Button>
            )}

            {/* Approve invoice - manager can approve validated invoices */}
            {canApproveInvoice && invoice.status === 'validated' && (
              <Button
                variant="outline"
                onClick={() => handleAction('approve')}
                disabled={actionLoading}>
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.approve')}
              </Button>
            )}

            {/* Post invoice - accountant can post approved invoices */}
            {canPostInvoice && invoice.status === 'approved' && (
              <Button
                variant="outline"
                onClick={() => handleAction('post')}
                disabled={actionLoading}>
                <FileOutput className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.post')}
              </Button>
            )}

            {/* Post payment - accountant posts the settlement of fully paid invoices */}
            {canPostInvoice && invoice.status === 'paid_full' && (
              <Button
                variant="outline"
                onClick={() => handleAction('post')}
                disabled={actionLoading}>
                <FileOutput className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.post_payment')}
              </Button>
            )}

            {/* Payment button - treasury and admin can record payments for invoices with proper status */}
            {invoice.remaining_amount > 0 &&
              (invoice.status === 'liability_posted' ||
                invoice.status === 'paid_partial') &&
              (isTreasury || isAdmin) && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => handlePayment('partial')}
                    disabled={actionLoading}>
                    <FileOutput className="h-4 w-4 mr-2" />
                    {t('detail.sections.actions.record_partial_payment')}
                  </Button>
                  {invoice.remaining_amount === invoice.total_ttc && (
                    <Button
                      variant="outline"
                      onClick={() => handlePayment('full')}
                      disabled={actionLoading}>
                      <FileOutput className="h-4 w-4 mr-2" />
                      {t('detail.sections.actions.record_full_payment')}
                    </Button>
                  )}
                </>
              )}

            {/* If no actions available */}
            {((invoice.status === 'draft' && !canValidateInvoice) ||
              (invoice.status === 'validated' &&
                !canValidateInvoice &&
                !canApproveInvoice) ||
              (invoice.status === 'approved' && !canPostInvoice) ||
              (invoice.status === 'paid_partial' && !(isTreasury || isAdmin)) ||
              (invoice.status === 'paid_full' && !canPostInvoice) ||
              (invoice.status === 'liability_posted' &&
                !(isTreasury || isAdmin)) ||
              invoice.status === 'payment_posted') && (
              <Alert>
                <AlertTitle>
                  {t('detail.sections.actions.no_actions')}
                </AlertTitle>
                <AlertDescription>
                  {invoice.status === 'liability_posted' ||
                  invoice.status === 'payment_posted'
                    ? t('detail.sections.actions.posted_message')
                    : invoice.status === 'paid_partial' ||
                      invoice.status === 'paid_full'
                    ? t('detail.sections.actions.paid_message')
                    : t('detail.sections.actions.no_permission')}
                </AlertDescription>
              </Alert>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Confirmation dialog */}
      <Dialog
        open={confirmDialogOpen}
        onOpenChange={setConfirmDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {currentAction &&
                t(`detail.confirm_dialog.${currentAction}.title`)}
            </DialogTitle>
            <DialogDescription>
              {currentAction &&
                t(`detail.confirm_dialog.${currentAction}.description`)}
              . {t('detail.confirm_dialog.cannot_undo')}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDialogOpen(false)}
              disabled={actionLoading}>
              {t('common.cancel')}
            </Button>
            <Button
              onClick={confirmAction}
              disabled={actionLoading}>
              {actionLoading ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  {t('common.processing')}
                </>
              ) : (
                `${t('detail.confirm_dialog.confirm')} ${
                  getActionLabel(currentAction).label
                }`
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Invoice Payment Modal */}
      {invoice && (
        <InvoicePaymentModal
          isOpen={paymentModalOpen}
          onOpenChange={setPaymentModalOpen}
          onConfirm={submitPayment}
          isLoading={paymentLoading}
          invoiceTotal={invoice.total_ttc}
          remainingAmount={invoice.remaining_amount}
          currency={invoice.currency}
          isPartialPayment={
            paymentType === 'partial' || invoice.status === 'paid_partial'
          }
        />
      )}
    </div>
  );
}
