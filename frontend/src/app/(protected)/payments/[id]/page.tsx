'use client';
import React from 'react';
import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { toast } from 'sonner';
import '@/app/i18n'; // Import i18n initialization

// Custom hooks
import { useRole } from '@/hooks/useRole';
import { useTranslation } from 'react-i18next';

// Define local interfaces that match the API structure
interface Currency {
  code: string;
  name: string;
  symbol: string;
}

interface BankAccount {
  id: string;
  account_number: string;
  account_name: string;
  bank_name: string;
  swift_code?: string;
  iban?: string;
  branch_code?: string;
  routing_number?: string;
  account_type?: string;
  currency?: string;
}

interface PaymentLine {
  id?: string;
  invoice: string;
  invoice_details?: {
    invoice_number: string;
    code_tiers?: string;
    invoice_date?: string;
    total_ttc: number | string;
    remaining_amount: number | string;
    currency: string;
  };
  payment_amount?: number;
  advance_deduction?: number;
  amount_applied?: number | string;
  inv_fx_rate?: number | string;
  advance?: string;
  invoice_date?: string;
}

interface PaymentBatch {
  id: string;
  batch_number?: string;
  currency: string;
  currency_details?: Currency;
  fx_rate: number;
  total_amount: number;
  bank_account: string;
  payment_date: string;
  status: string;
  status_display?: string;
  type: string;
  description?: string;
  created_by: number;
  created_by_name?: string;
  code_tiers: string;
  created_at: string;
  payment_lines?: PaymentLine[];
  lines?: PaymentLine[];
  export_date?: string;
  invoice_count?: number;
  company_bank_account?: string;
  supplier_bank_account?: string;
  company_bank_account_details?: BankAccount;
  supplier_bank_account_details?: BankAccount;
}

// Import the API module directly
import { paymentsApi, invoicesApi } from '../../../../lib/invoicingApi';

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
  FileOutput,
  AlertTriangle,
  Download,
  FileCog,
  RefreshCw,
} from 'lucide-react';
import PDFViewerDialog from '@/components/PDFViewerDialog';

import { appLocale } from '@/lib/utils';
// Status badge component
function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation('payments');
  let variant = 'default';

  switch (status) {
    case 'pending':
      variant = 'outline';
      break;
    case 'validated':
      variant = 'secondary';
      break;
    case 'approved':
      variant = 'default';
      break;
    case 'exported':
      variant = 'warning';
      break;
    case 'sent':
      variant = 'default';
      break;
    case 'processing':
      variant = 'warning';
      break;
    case 'paid':
      variant = 'success';
      break;
    case 'posted':
      variant = 'destructive';
      break;
  }

  return <Badge variant={variant as any}>{t(`statuses.${status}`)}</Badge>;
}

// Utility function for safe date formatting
const formatDate = (dateString: string | undefined): string => {
  if (!dateString) return '—';
  try {
    const date = new Date(dateString);
    return !isNaN(date.getTime()) ? date.toLocaleDateString(appLocale()) : dateString;
  } catch (e) {
    return dateString;
  }
};

export default function PaymentBatchDetailPage() {
  const router = useRouter();
  const { t } = useTranslation('payments');
  const {
    isAssistant,
    isAccountant,
    isManager,
    isTreasury,
    isAdmin,
    canValidatePayment,
    canSendPayment,
    canApprovePayment,
    canExportPayment,
    canPostPayment,
  } = useRole();

  const params = useParams<{ id: string }>();
  const id = params.id;

  const [paymentBatch, setPaymentBatch] = useState<PaymentBatch | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState<boolean>(false);
  const [currentAction, setCurrentAction] = useState<string>('');
  const [invoiceDates, setInvoiceDates] = useState<Record<string, string>>({});
  const [isPdfViewerOpen, setIsPdfViewerOpen] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfTitle, setPdfTitle] = useState(t('detail.payment_order'));

  // Enhanced helper to get invoice date from multiple possible locations
  const getInvoiceDate = (line: PaymentLine): string | undefined => {
    console.log('getInvoiceDate called with line:', line);

    // Check for date in invoice_details
    if (line.invoice_details?.invoice_date) {
      console.log(
        'Found date in invoice_details.invoice_date:',
        line.invoice_details.invoice_date
      );
      return line.invoice_details.invoice_date;
    }

    // Check for date directly on the line
    if (line.invoice_date) {
      console.log(
        'Found date directly on line.invoice_date:',
        line.invoice_date
      );
      return line.invoice_date;
    }

    // Check for date in our fetched dates
    if (line.invoice && invoiceDates[line.invoice]) {
      console.log(
        'Found date in fetched invoiceDates:',
        invoiceDates[line.invoice]
      );
      return invoiceDates[line.invoice];
    }

    // If invoice data is missing but we have the invoice id,
    // try to extract date from the invoice number (often contains date)
    if (line.invoice_details?.invoice_number) {
      const invNum = line.invoice_details.invoice_number;
      console.log('Trying to extract date from invoice_number:', invNum);

      // Try to find date patterns like YYYY-MM-DD or DD-MM-YYYY in the invoice number
      const dateMatch =
        invNum.match(/\d{4}[-/]\d{2}[-/]\d{2}/) ||
        invNum.match(/\d{2}[-/]\d{2}[-/]\d{4}/);
      if (dateMatch) {
        console.log('Extracted date from invoice number:', dateMatch[0]);
        return dateMatch[0];
      }
    }

    console.log('No invoice date found in any location');
    return undefined;
  };

  // Fetch payment batch data
  useEffect(() => {
    const fetchPaymentBatch = async () => {
      setLoading(true);
      try {
        const data = await paymentsApi.getById(id);

        // Add console logs to debug the data
        console.log('Raw payment batch data from API:', data);
        console.log('Lines from API:', data.lines);

        // Specifically examine invoice date fields in the payment lines
        if (data.lines && data.lines.length > 0) {
          console.log(
            'All payment lines raw data:',
            JSON.stringify(data.lines, null, 2)
          );
          data.lines.forEach((line, idx) => {
            console.log(`Line ${idx} - Full line object:`, line);
            console.log(
              `Line ${idx} - invoice_date property:`,
              (line as any).invoice_date
            );
            console.log(
              `Line ${idx} - Has invoice_details:`,
              !!line.invoice_details
            );

            if (line.invoice_details) {
              console.log(
                `Line ${idx} - invoice_details full object:`,
                line.invoice_details
              );
              console.log(
                `Line ${idx} - invoice_details.invoice_date:`,
                (line.invoice_details as any).invoice_date
              );
              console.log(
                `Line ${idx} - invoice_details.invoice_number:`,
                line.invoice_details.invoice_number
              );
            }
          });
        }

        // Analyze the structure more deeply
        console.log('Payment batch properties:', Object.keys(data));
        console.log(
          'Payment batch total_amount type:',
          typeof data.total_amount
        );

        if (data.lines && data.lines.length > 0) {
          console.log('First line structure:', data.lines[0]);
          console.log('First line properties:', Object.keys(data.lines[0]));
          console.log('Amount applied value:', data.lines[0].amount_applied);
          console.log(
            'Amount applied type:',
            typeof data.lines[0].amount_applied
          );

          // Check if the line has invoice_details
          if (data.lines[0].invoice_details) {
            console.log(
              'Invoice details properties:',
              Object.keys(data.lines[0].invoice_details)
            );
          }
        }

        console.log('Invoice count:', data.invoice_count);
        console.log('Total amount:', data.total_amount);

        // Convert lines to payment_lines and process them
        const processedData = {
          ...data,
          payment_lines: (data.lines || []).map((line) => {
            // For debugging
            console.log('Processing line:', line);
            console.log('Line amount_applied:', line.amount_applied);
            console.log('Line invoice details:', line.invoice_details);

            // Check if amount_applied exists and is actually a number
            let amountApplied =
              typeof line.amount_applied === 'number'
                ? line.amount_applied
                : typeof line.amount_applied === 'string'
                ? parseFloat(line.amount_applied)
                : 0;

            // If amount_applied is still 0 but we have invoice_details with total_ttc or remaining_amount, use that
            if (amountApplied === 0 && line.invoice_details) {
              if (line.invoice_details.remaining_amount) {
                const remainingAmount =
                  typeof line.invoice_details.remaining_amount === 'number'
                    ? line.invoice_details.remaining_amount
                    : typeof line.invoice_details.remaining_amount === 'string'
                    ? parseFloat(line.invoice_details.remaining_amount)
                    : 0;
                amountApplied = remainingAmount;
                console.log(
                  'Using remaining_amount for payment:',
                  remainingAmount
                );
              } else if (line.invoice_details.total_ttc) {
                const totalAmount =
                  typeof line.invoice_details.total_ttc === 'number'
                    ? line.invoice_details.total_ttc
                    : typeof line.invoice_details.total_ttc === 'string'
                    ? parseFloat(line.invoice_details.total_ttc)
                    : 0;
                amountApplied = totalAmount;
                console.log('Using total_ttc for payment:', totalAmount);
              }
            }

            return {
              ...line,
              payment_amount: amountApplied,
              advance_deduction: line.advance ? 0 : 0, // Default value, adjust if needed
            };
          }),
        };

        // If total_amount is 0 but we have payment lines with amounts, calculate the total
        const apiTotal =
          typeof data.total_amount === 'number'
            ? data.total_amount
            : typeof data.total_amount === 'string'
            ? parseFloat(data.total_amount)
            : 0;

        if (
          apiTotal === 0 &&
          processedData.payment_lines &&
          processedData.payment_lines.length > 0
        ) {
          const calculatedTotal = processedData.payment_lines.reduce(
            (sum, line) => sum + (line.payment_amount || 0),
            0
          );

          if (calculatedTotal > 0) {
            processedData.total_amount = calculatedTotal;
            console.log(
              'Updated total_amount from payment lines:',
              calculatedTotal
            );
          }
        }

        console.log('Processed payment batch data:', processedData);
        console.log('Processed payment lines:', processedData.payment_lines);
        setPaymentBatch(processedData as PaymentBatch);

        // Try to fetch invoice dates for each payment line
        if (data.lines && data.lines.length > 0) {
          const invoiceIds = data.lines
            .map((line) => line.invoice)
            .filter(Boolean);

          if (invoiceIds.length > 0) {
            try {
              console.log('Fetching invoice dates for:', invoiceIds);
              const dates: Record<string, string> = {};

              // This would be more efficient with a batch API, but we'll fetch one by one
              for (const invoiceId of invoiceIds) {
                try {
                  const invoiceData = await invoicesApi.getById(invoiceId);
                  if (invoiceData && invoiceData.invoice_date) {
                    dates[invoiceId] = invoiceData.invoice_date;
                    console.log(
                      `Found date for invoice ${invoiceId}:`,
                      invoiceData.invoice_date
                    );
                  }
                } catch (error) {
                  console.log(
                    `Failed to fetch date for invoice ${invoiceId}:`,
                    error
                  );
                }
              }

              setInvoiceDates(dates);
            } catch (error) {
              console.error('Error fetching invoice dates:', error);
            }
          }
        }
      } catch (error) {
        toast.error(t('toast.payment_detail_failed'));
        console.error('Error loading payment batch:', error);
        router.push('/payments');
      } finally {
        setLoading(false);
      }
    };

    fetchPaymentBatch();
  }, [id, router, t]);

  // Debug payment lines whenever paymentBatch changes
  useEffect(() => {
    if (paymentBatch) {
      console.log('Payment lines for table:', paymentBatch.payment_lines);

      // Log invoice date formats to debug
      if (paymentBatch.payment_lines && paymentBatch.payment_lines.length > 0) {
        paymentBatch.payment_lines.forEach((line, index) => {
          // Check for invoice date in different possible locations
          console.log(`Line ${index} direct properties:`, Object.keys(line));
          if (line.invoice_details?.invoice_date) {
            console.log(
              `Line ${index} invoice_details.invoice_date:`,
              line.invoice_details.invoice_date
            );
          }
          if (line.invoice_date) {
            console.log(
              `Line ${index} direct invoice_date:`,
              line.invoice_date
            );
          }

          // Log source of data that will be used for payment amount
          console.log(`Line ${index} payment_amount:`, line.payment_amount);
          console.log(`Line ${index} amount_applied:`, line.amount_applied);
          if (line.invoice_details) {
            console.log(
              `Line ${index} total_ttc:`,
              line.invoice_details.total_ttc
            );
            console.log(
              `Line ${index} remaining_amount:`,
              line.invoice_details.remaining_amount
            );
          }
        });

        // Calculate and log the actual sum of payment amounts from lines
        const calculatedTotal = paymentBatch.payment_lines.reduce(
          (sum, line) => sum + (line.payment_amount || 0),
          0
        );
        console.log('Calculated total from payment lines:', calculatedTotal);
        console.log('API-provided total:', paymentBatch.total_amount);
      }
    }
  }, [paymentBatch]);

  // Handle payment batch actions
  const handleAction = async (action: string) => {
    setCurrentAction(action);
    setConfirmDialogOpen(true);
  };

  const confirmAction = async () => {
    setActionLoading(true);
    setConfirmDialogOpen(false);

    try {
      if (!paymentBatch) return;

      switch (currentAction) {
        case 'validate':
          await paymentsApi.validate(paymentBatch.id);
          toast.success(t('toast.payment_validated'));
          break;
        case 'mark_processing':
          await paymentsApi.markProcessing(paymentBatch.id);
          toast.success(t('toast.payment_processing'));
          break;
        case 'mark_paid':
          await paymentsApi.markPaid(paymentBatch.id);
          toast.success(t('toast.payment_paid'));
          break;
        case 'download_csv':
          await paymentsApi.downloadCSV(paymentBatch.id);
          toast.success(t('toast.csv_downloaded'));
          break;
        case 'download_pdf':
          try {
            // Instead of opening the PDF, redirect to documents page with payment-orders tab
            router.push('/documents?tab=payment-orders');
            toast.success(t('toast.redirecting_to_documents'));
            return;
          } catch (error) {
            console.error('Error navigating to documents:', error);
            toast.error(t('toast.pdf_failed'));
            setActionLoading(false);
            return;
          }
        case 'post':
          await paymentsApi.post(paymentBatch.id);
          toast.success(t('toast.payment_posted'));
          break;
        default:
          break;
      }

      // Refresh payment batch data with processed data
      const updatedData = await paymentsApi.getById(paymentBatch.id);
      const processedData = {
        ...updatedData,
        payment_lines: (updatedData.lines || []).map((line) => {
          // Check if amount_applied exists and is actually a number
          let amountApplied =
            typeof line.amount_applied === 'number'
              ? line.amount_applied
              : typeof line.amount_applied === 'string'
              ? parseFloat(line.amount_applied)
              : 0;

          // If amount_applied is still 0 but we have invoice_details with total_ttc or remaining_amount, use that
          if (amountApplied === 0 && line.invoice_details) {
            if (line.invoice_details.remaining_amount) {
              const remainingAmount =
                typeof line.invoice_details.remaining_amount === 'number'
                  ? line.invoice_details.remaining_amount
                  : typeof line.invoice_details.remaining_amount === 'string'
                  ? parseFloat(line.invoice_details.remaining_amount)
                  : 0;
              amountApplied = remainingAmount;
            } else if (line.invoice_details.total_ttc) {
              const totalAmount =
                typeof line.invoice_details.total_ttc === 'number'
                  ? line.invoice_details.total_ttc
                  : typeof line.invoice_details.total_ttc === 'string'
                  ? parseFloat(line.invoice_details.total_ttc)
                  : 0;
              amountApplied = totalAmount;
            }
          }

          return {
            ...line,
            payment_amount: amountApplied,
            advance_deduction: line.advance ? 0 : 0, // Default value, adjust if needed
          };
        }),
      };

      // If total_amount is 0 but we have payment lines with amounts, calculate the total
      const apiTotal =
        typeof updatedData.total_amount === 'number'
          ? updatedData.total_amount
          : typeof updatedData.total_amount === 'string'
          ? parseFloat(updatedData.total_amount)
          : 0;

      if (
        apiTotal === 0 &&
        processedData.payment_lines &&
        processedData.payment_lines.length > 0
      ) {
        const calculatedTotal = processedData.payment_lines.reduce(
          (sum, line) => sum + (line.payment_amount || 0),
          0
        );

        if (calculatedTotal > 0) {
          processedData.total_amount = calculatedTotal;
          console.log(
            'Updated total_amount from payment lines:',
            calculatedTotal
          );
        }
      }

      setPaymentBatch(processedData as PaymentBatch);
    } catch (error) {
      toast.error(
        t('toast.action_failed', { action: currentAction.replace('_', ' ') })
      );
      console.error(`Error performing action ${currentAction}:`, error);
    } finally {
      setActionLoading(false);
      setCurrentAction('');
    }
  };

  // Handle PDF download from viewer dialog
  const handlePdfDownload = () => {
    if (pdfUrl) {
      const a = document.createElement('a');
      a.href = pdfUrl;
      a.download = `${pdfTitle.replace(/\s+/g, '_')}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    }
  };

  // Clean up URL when component unmounts or PDF viewer closes
  const handlePdfViewerClose = () => {
    setIsPdfViewerOpen(false);
    // Revoke object URL to avoid memory leaks
    if (pdfUrl) {
      setTimeout(() => {
        window.URL.revokeObjectURL(pdfUrl);
        setPdfUrl(null);
      }, 100);
    }
  };

  // Get action button label and description
  const getActionLabel = (action: string) => {
    switch (action) {
      case 'validate':
        return {
          label: t('detail.confirm_dialog.validate.title'),
          description: t('detail.confirm_dialog.validate.description'),
        };
      case 'mark_processing':
        return {
          label: t('detail.confirm_dialog.mark_processing.title'),
          description: t('detail.confirm_dialog.mark_processing.description'),
        };
      case 'mark_paid':
        return {
          label: t('detail.confirm_dialog.mark_paid.title'),
          description: t('detail.confirm_dialog.mark_paid.description'),
        };
      case 'download_csv':
        return {
          label: t('detail.confirm_dialog.download_csv.title'),
          description: t('detail.confirm_dialog.download_csv.description'),
        };
      case 'download_pdf':
        return {
          label: t('detail.confirm_dialog.download_pdf.title'),
          description: t('detail.confirm_dialog.download_pdf.description'),
        };
      case 'post':
        return {
          label: t('detail.confirm_dialog.post.title'),
          description: t('detail.confirm_dialog.post.description'),
        };
      default:
        return { label: '', description: '' };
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

  if (!paymentBatch) {
    return (
      <div className="container mx-auto py-8">
        <Alert variant="destructive">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>{t('detail.not_found_title')}</AlertTitle>
          <AlertDescription>{t('detail.not_found')}</AlertDescription>
        </Alert>
        <div className="mt-4">
          <Button onClick={() => router.push('/payments')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            {t('detail.back')}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-8 space-y-6">
      <div className="flex justify-between items-center mb-6">
        <div className="flex items-center">
          <Button
            variant="outline"
            className="mr-4"
            onClick={() => router.push('/payments')}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            {t('detail.back')}
          </Button>
          <h1 className="text-3xl font-bold">
            {t('detail.payment_batch')}: {paymentBatch.batch_number}
          </h1>
        </div>
        <StatusBadge status={paymentBatch.status} />
      </div>

      <div className="grid md:grid-cols-2 gap-6 mb-6">
        <Card>
          <CardHeader>
            <CardTitle>{t('detail.sections.details.title')}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.details.batch_number')}
                </dt>
                <dd className="text-lg font-semibold">
                  {paymentBatch.batch_number}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.details.status')}
                </dt>
                <dd>
                  <StatusBadge status={paymentBatch.status} />
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.details.payment_date')}
                </dt>
                <dd>{formatDate(paymentBatch.payment_date)}</dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.details.payment_type')}
                </dt>
                <dd>
                  {paymentBatch.type === 'single'
                    ? t('types.single')
                    : t('types.batch')}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.details.created_by')}
                </dt>
                <dd>
                  {paymentBatch.created_by_name || paymentBatch.created_by}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.details.created_at')}
                </dt>
                <dd>
                  {formatDate(paymentBatch.created_at)}{' '}
                  {paymentBatch.created_at
                    ? new Date(paymentBatch.created_at).toLocaleTimeString(appLocale(), { hour: '2-digit', minute: '2-digit' })
                    : ''}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.details.supplier')}
                </dt>
                <dd>{paymentBatch.code_tiers}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>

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
                  {paymentBatch.currency} ({paymentBatch.currency_details?.name}
                  )
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.sections.amount.total_amount')}
                </dt>
                <dd className="text-lg font-semibold">
                  {paymentBatch.currency_details?.symbol}{' '}
                  {typeof paymentBatch.total_amount === 'number'
                    ? paymentBatch.total_amount.toLocaleString(appLocale()).replace(/ /g, ' ')
                    : typeof paymentBatch.total_amount === 'string'
                    ? parseFloat(paymentBatch.total_amount).toLocaleString(appLocale()).replace(/ /g, ' ')
                    : '0.00'}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">{t('detail.fx_rate')}</dt>
                <dd className="text-lg font-semibold">
                  {typeof paymentBatch.fx_rate === 'number'
                    ? paymentBatch.fx_rate.toLocaleString(appLocale()).replace(/ /g, ' ')
                    : typeof paymentBatch.fx_rate === 'string'
                    ? parseFloat(paymentBatch.fx_rate).toLocaleString(appLocale()).replace(/ /g, ' ')
                    : '1.00'}
                </dd>
              </div>
              <div>
                <dt className="text-sm font-medium text-muted-foreground">
                  {t('detail.invoice_count')}
                </dt>
                <dd className="text-lg font-semibold">
                  {paymentBatch.invoice_count ||
                    paymentBatch.payment_lines?.length ||
                    paymentBatch.lines?.length ||
                    0}
                </dd>
              </div>
              {paymentBatch.status === 'posted' && (
                <>
                  <div>
                    <dt className="text-sm font-medium text-muted-foreground">
                      {t('detail.export_date')}
                    </dt>
                    <dd>{formatDate(paymentBatch.export_date)}</dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium text-muted-foreground">
                      Hypersoft
                    </dt>
                    <dd>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleAction('download_csv')}>
                        <Download className="h-4 w-4 mr-2" />
                        {t('detail.sections.actions.download_csv')}
                      </Button>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm font-medium text-muted-foreground">
                      {t('detail.payment_order')}
                    </dt>
                    <dd>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleAction('download_pdf')}>
                        <Download className="h-4 w-4 mr-2" />
                        {t('detail.download_pdf')}
                      </Button>
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </CardContent>
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t('detail.sections.bank.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid md:grid-cols-2 gap-6">
            <div className="border border-border rounded-lg p-4">
              <h3 className="font-medium text-lg mb-3">
                {t('detail.sections.bank.company')}
              </h3>
              {paymentBatch.company_bank_account_details ? (
                <dl className="space-y-2">
                  <div>
                    <dt className="text-sm text-muted-foreground">
                      {t('detail.sections.bank.bank_name')}
                    </dt>
                    <dd className="font-semibold">
                      {paymentBatch.company_bank_account_details.bank_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">
                      {t('detail.sections.bank.account_name')}
                    </dt>
                    <dd>
                      {paymentBatch.company_bank_account_details.account_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">
                      {t('detail.sections.bank.account_number')}
                    </dt>
                    <dd>
                      {paymentBatch.company_bank_account_details.account_number}
                    </dd>
                  </div>
                  {paymentBatch.company_bank_account_details.swift_code && (
                    <div>
                      <dt className="text-sm text-muted-foreground">
                        {t('detail.sections.bank.swift')}
                      </dt>
                      <dd>
                        {paymentBatch.company_bank_account_details.swift_code}
                      </dd>
                    </div>
                  )}
                  {paymentBatch.company_bank_account_details.iban && (
                    <div>
                      <dt className="text-sm text-muted-foreground">
                        {t('detail.sections.bank.iban')}
                      </dt>
                      <dd>{paymentBatch.company_bank_account_details.iban}</dd>
                    </div>
                  )}
                  {paymentBatch.company_bank_account_details.currency && (
                    <div>
                      <dt className="text-sm text-muted-foreground">
                        {t('detail.sections.bank.currency')}
                      </dt>
                      <dd>
                        {paymentBatch.company_bank_account_details.currency}
                      </dd>
                    </div>
                  )}
                </dl>
              ) : (
                <div className="text-medium">
                  {paymentBatch.company_bank_account ||
                    paymentBatch.bank_account ||
                    t('detail.sections.bank.no_company_bank')}
                </div>
              )}
            </div>

            <div className="border border-border rounded-lg p-4">
              <h3 className="font-medium text-lg mb-3">
                {t('detail.sections.bank.supplier')}
              </h3>
              {paymentBatch.supplier_bank_account_details ? (
                <dl className="space-y-2">
                  <div>
                    <dt className="text-sm text-muted-foreground">
                      {t('detail.sections.bank.bank_name')}
                    </dt>
                    <dd className="font-semibold">
                      {paymentBatch.supplier_bank_account_details.bank_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">
                      {t('detail.sections.bank.account_name')}
                    </dt>
                    <dd>
                      {paymentBatch.supplier_bank_account_details.account_name}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-sm text-muted-foreground">
                      {t('detail.sections.bank.account_number')}
                    </dt>
                    <dd>
                      {
                        paymentBatch.supplier_bank_account_details
                          .account_number
                      }
                    </dd>
                  </div>
                  {paymentBatch.supplier_bank_account_details.swift_code && (
                    <div>
                      <dt className="text-sm text-muted-foreground">
                        {t('detail.sections.bank.swift')}
                      </dt>
                      <dd>
                        {paymentBatch.supplier_bank_account_details.swift_code}
                      </dd>
                    </div>
                  )}
                  {paymentBatch.supplier_bank_account_details.iban && (
                    <div>
                      <dt className="text-sm text-muted-foreground">
                        {t('detail.sections.bank.iban')}
                      </dt>
                      <dd>{paymentBatch.supplier_bank_account_details.iban}</dd>
                    </div>
                  )}
                  {paymentBatch.supplier_bank_account_details.currency && (
                    <div>
                      <dt className="text-sm text-muted-foreground">
                        {t('detail.sections.bank.currency')}
                      </dt>
                      <dd>
                        {paymentBatch.supplier_bank_account_details.currency}
                      </dd>
                    </div>
                  )}
                </dl>
              ) : (
                <div className="text-medium">
                  {paymentBatch.supplier_bank_account ||
                    t('detail.sections.bank.no_supplier_bank')}
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>{t('detail.sections.payment_lines.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          {/* Debug info will appear in console */}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>
                  {t('detail.sections.payment_lines.invoice_number')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.payment_lines.supplier_code')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.payment_lines.invoice_date')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.payment_lines.original_amount')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.payment_lines.payment_amount')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.payment_lines.advance_deductions')}
                </TableHead>
                <TableHead>
                  {t('detail.sections.payment_lines.net_amount')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {paymentBatch.payment_lines?.map((line) => (
                <TableRow key={line.id || line.invoice}>
                  <TableCell className="font-medium">
                    {line.invoice_details?.invoice_number || line.invoice}
                  </TableCell>
                  <TableCell>
                    {line.invoice_details?.code_tiers ||
                      paymentBatch.code_tiers ||
                      '—'}
                  </TableCell>
                  <TableCell>
                    {(() => {
                      const dateValue = getInvoiceDate(line);
                      const formattedDate = formatDate(dateValue);
                      console.log(
                        `Rendering invoice date for line ${
                          line.id || line.invoice
                        }:`,
                        {
                          rawDate: dateValue,
                          formattedDate,
                          line,
                        }
                      );
                      // Create a better fallback message
                      return formattedDate !== '—' ? (
                        formattedDate
                      ) : (
                        <span className="text-muted-foreground text-xs italic">
                          {t('detail.sections.payment_lines.no_date_available')}
                        </span>
                      );
                    })()}
                  </TableCell>
                  <TableCell>
                    {paymentBatch.currency_details?.symbol}{' '}
                    {line.invoice_details?.total_ttc
                      ? typeof line.invoice_details.total_ttc === 'number'
                        ? line.invoice_details.total_ttc.toLocaleString(appLocale()).replace(/ /g, ' ')
                        : typeof line.invoice_details.total_ttc === 'string'
                        ? parseFloat(
                            line.invoice_details.total_ttc
                          ).toLocaleString(appLocale()).replace(/ /g, ' ')
                        : line.invoice_details.total_ttc
                      : '—'}
                  </TableCell>
                  <TableCell>
                    {paymentBatch.currency_details?.symbol}{' '}
                    {line.payment_amount?.toLocaleString(appLocale()).replace(/ /g, ' ') || '—'}
                  </TableCell>
                  <TableCell>
                    {paymentBatch.currency_details?.symbol}{' '}
                    {line.advance_deduction?.toLocaleString(appLocale()).replace(/ /g, ' ') || '—'}
                  </TableCell>
                  <TableCell className="font-medium">
                    {paymentBatch.currency_details?.symbol}{' '}
                    {(
                      (line.payment_amount || 0) - (line.advance_deduction || 0)
                    ).toLocaleString(appLocale()).replace(/ /g, ' ')}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableCaption>
              <div className="flex justify-end">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-right">
                  <dt className="font-medium">
                    {t('detail.sections.payment_lines.total_amount')}:
                  </dt>
                  <dd className="font-bold text-lg">
                    {paymentBatch.currency_details?.symbol}{' '}
                    {typeof paymentBatch.total_amount === 'number'
                      ? paymentBatch.total_amount.toLocaleString(appLocale()).replace(/ /g, ' ')
                      : typeof paymentBatch.total_amount === 'string'
                      ? parseFloat(paymentBatch.total_amount).toLocaleString(appLocale()).replace(/ /g, ' ')
                      : '0.00'}
                  </dd>
                </dl>
              </div>
            </TableCaption>
          </Table>
        </CardContent>
      </Card>

      {/* Action buttons based on payment batch status and user role */}
      <Card>
        <CardHeader>
          <CardTitle>{t('detail.sections.actions.title')}</CardTitle>
          <CardDescription>
            {t('detail.sections.actions.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4">
            {/* Workflow: pending -> validated -> sent -> processing -> paid -> posted */}
            {canValidatePayment && paymentBatch.status === 'pending' && (
              <Button
                variant="outline"
                onClick={() => handleAction('validate')}
                disabled={actionLoading}>
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.validate')}
              </Button>
            )}

            {/* Sending to the bank needs the bank-account selection dialog of the list page */}
            {canSendPayment && paymentBatch.status === 'validated' && (
              <Button
                variant="outline"
                onClick={() => router.push('/payments')}
                disabled={actionLoading}>
                <FileCog className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.send_from_list')}
              </Button>
            )}

            {canSendPayment && paymentBatch.status === 'sent' && (
              <Button
                variant="outline"
                onClick={() => handleAction('mark_processing')}
                disabled={actionLoading}>
                <RefreshCw className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.mark_processing')}
              </Button>
            )}

            {canSendPayment && paymentBatch.status === 'processing' && (
              <Button
                variant="outline"
                onClick={() => handleAction('mark_paid')}
                disabled={actionLoading}>
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.mark_paid')}
              </Button>
            )}

            {/* Post payment batch - accountant generates the Hypersoft entries file */}
            {canPostPayment && paymentBatch.status === 'paid' && (
              <Button
                variant="outline"
                onClick={() => handleAction('post')}
                disabled={actionLoading}>
                <FileOutput className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.post')}
              </Button>
            )}

            {/* Payment order PDF exists from 'sent' onwards; Hypersoft file once posted */}
            {['sent', 'processing', 'paid', 'posted'].includes(paymentBatch.status) && (
              <Button
                variant="outline"
                onClick={() => handleAction('download_pdf')}
                disabled={actionLoading}>
                <Download className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.download_pdf')}
              </Button>
            )}
            {paymentBatch.status === 'posted' && (
              <Button
                variant="outline"
                onClick={() => handleAction('download_csv')}
                disabled={actionLoading}>
                <Download className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.download_csv')}
              </Button>
            )}

            {/* If no actions available */}
            {((paymentBatch.status === 'pending' && !canValidatePayment) ||
              (['validated', 'sent', 'processing'].includes(paymentBatch.status) &&
                !canSendPayment) ||
              (paymentBatch.status === 'paid' && !canPostPayment) ||
              paymentBatch.status === 'posted') && (
              <Alert>
                <AlertTitle>
                  {t('detail.sections.actions.no_actions')}
                </AlertTitle>
                <AlertDescription>
                  {paymentBatch.status === 'posted'
                    ? t('detail.sections.actions.posted_message')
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
              {t('detail.confirm_dialog.title', {
                action: getActionLabel(currentAction).label,
              })}
            </DialogTitle>
            <DialogDescription>
              {getActionLabel(currentAction).description}.{' '}
              {t('detail.confirm_dialog.cannot_undo')}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDialogOpen(false)}
              disabled={actionLoading}>
              {t('detail.confirm_dialog.cancel')}
            </Button>
            <Button
              onClick={confirmAction}
              disabled={actionLoading}>
              {actionLoading ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  {t('detail.confirm_dialog.processing')}
                </>
              ) : (
                t('detail.confirm_dialog.confirm', {
                  action: getActionLabel(currentAction).label,
                })
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* PDF Viewer Dialog */}
      <PDFViewerDialog
        isOpen={isPdfViewerOpen}
        onClose={handlePdfViewerClose}
        pdfUrl={pdfUrl}
        pdfTitle={pdfTitle}
        onDownload={handlePdfDownload}
      />
    </div>
  );
}
