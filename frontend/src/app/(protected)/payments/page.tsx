'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import '@/app/i18n'; // Import i18n initialization
import PDFViewerDialog from '@/components/PDFViewerDialog';
import ExchangeRateDialog from '@/components/payments/ExchangeRateDialog';
import DeleteConfirmationDialog from '@/components/payments/DeleteConfirmationDialog';
import BankDetailsDialog from '@/components/payments/BankDetailsDialog';

// Custom hooks
import { useRole } from '@/hooks/useRole';
import { useTranslation } from 'react-i18next';

// API
import {
  paymentsApi,
  PaymentBatch,
  currenciesApi,
  Currency,
  suppliersApi,
} from '../../../lib/invoicingApi';

// UI Components
import { Button } from '@/components/ui/button';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  FileText,
  MoreHorizontal,
  CheckCircle,
  Download,
  FileOutput,
  FileCog,
  Trash2,
  ChevronLeftIcon,
  ChevronRightIcon,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationEllipsis,
} from '@/components/ui/pagination';
import { formatAmount, formatDate } from '@/lib/utils';
import { cn } from '@/lib/utils';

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

// Payment Progress Indicator
function PaymentProgress({ status }: { status: string }) {
  const { t } = useTranslation('payments');
  const steps = [
    { id: 'pending', label: t('statuses.pending') },
    { id: 'validated', label: t('statuses.validated') },
    { id: 'sent', label: t('statuses.sent') },
    { id: 'processing', label: t('statuses.processing') },
    { id: 'paid', label: t('statuses.paid') },
    { id: 'posted', label: t('statuses.posted') },
  ];

  // Find the current step index
  const currentStepIndex = steps.findIndex((step) => step.id === status);

  return (
    <div className="flex items-center gap-1">
      {steps.map((step, index) => (
        <div
          key={step.id}
          className="flex items-center">
          <div
            className={`w-5 h-5 rounded-full flex items-center justify-center text-xs
              ${
                index <= currentStepIndex
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground'
              }`}
            title={step.label}>
            {index + 1}
          </div>
          {index < steps.length - 1 && (
            <div
              className={`h-1 w-3 
                ${index < currentStepIndex ? 'bg-primary' : 'bg-muted'}`}
            />
          )}
        </div>
      ))}
    </div>
  );
}

// Custom translated pagination components
function TranslatedPaginationPrevious(
  props: React.ComponentProps<typeof PaginationLink>
) {
  const { t } = useTranslation('common');
  return (
    <PaginationLink
      aria-label="Go to previous page"
      size="default"
      className={cn('gap-1 px-2.5 sm:pl-2.5', props.className)}
      {...props}>
      <ChevronLeftIcon />
      <span className="hidden sm:block">{t('pagination.previous')}</span>
    </PaginationLink>
  );
}

function TranslatedPaginationNext(
  props: React.ComponentProps<typeof PaginationLink>
) {
  const { t } = useTranslation('common');
  return (
    <PaginationLink
      aria-label="Go to next page"
      size="default"
      className={cn('gap-1 px-2.5 sm:pr-2.5', props.className)}
      {...props}>
      <span className="hidden sm:block">{t('pagination.next')}</span>
      <ChevronRightIcon />
    </PaginationLink>
  );
}

export default function PaymentsPage() {
  const { t, i18n } = useTranslation('payments');
  const router = useRouter();
  const {
    isAssistant,
    isAccountant,
    isManager,
    isTreasury,
    isAdmin,
    canCreatePayment,
    canValidatePayment,
    canApprovePayment,
    canExportPayment,
    canPostPayment,
  } = useRole();

  const [paymentBatches, setPaymentBatches] = useState<PaymentBatch[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [activeTab, setActiveTab] = useState<string>('all');

  // Add pagination state
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [itemsPerPage, setItemsPerPage] = useState<number>(10);

  // Filter states
  const [showFilters, setShowFilters] = useState(false);
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('');
  const [amountGreaterThan, setAmountGreaterThan] = useState('');

  // Data for filters
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [suppliersList, setSuppliersList] = useState<any[]>([]);

  // Delete confirmation dialog state
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [paymentBatchToDelete, setPaymentBatchToDelete] = useState<string>('');

  // Exchange rate dialog state
  const [isExchangeRateDialogOpen, setIsExchangeRateDialogOpen] =
    useState<boolean>(false);
  const [currentExchangeRate, setCurrentExchangeRate] = useState<string>('');
  const [paymentBatchToMarkPaid, setPaymentBatchToMarkPaid] =
    useState<string>('');
  const [exchangeRateLoading, setExchangeRateLoading] =
    useState<boolean>(false);
  const [currentBatchCurrency, setCurrentBatchCurrency] = useState<string>('');

  // Bank details dialog state
  const [isBankDetailsDialogOpen, setIsBankDetailsDialogOpen] =
    useState<boolean>(false);
  const [currentBatchId, setCurrentBatchId] = useState<string>('');
  const [companyBankAccount, setCompanyBankAccount] = useState<any>(null);
  const [supplierBankDetails, setSupplierBankDetails] = useState<any>(null);
  const [bankDetailsLoading, setBankDetailsLoading] = useState<boolean>(false);
  const [companyBankAccounts, setCompanyBankAccounts] = useState<any[]>([]);
  const [currentBatchCurrencyForSend, setCurrentBatchCurrencyForSend] =
    useState<string>('');
  const [supplierBankAccounts, setSupplierBankAccounts] = useState<any[]>([]);
  const [selectedCompanyBankId, setSelectedCompanyBankId] =
    useState<string>('');
  const [selectedSupplierBankId, setSelectedSupplierBankId] =
    useState<string>('');

  const [isPdfViewerOpen, setIsPdfViewerOpen] = useState(false);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfTitle, setPdfTitle] = useState('Payment Order');

  const fetchPaymentBatches = useCallback(
    async (filter?: string) => {
      setLoading(true);
      try {
        let filterParams = {};

        // Set filter parameters based on the active tab
        if (filter && filter !== 'all') {
          filterParams = { status: filter };
        }

        const data = await paymentsApi.getAll(filterParams);
        setPaymentBatches(data);

        // Fetch currencies for filter
        try {
          const currencyData = await currenciesApi.getAll(true);
          setCurrencies(currencyData);
        } catch (error) {
          console.error('Error loading currencies:', error);
        }
      } catch (error) {
        toast.error(t('toast.payment_load_failed'));
        console.error('Error loading payment batches:', error);
      } finally {
        setLoading(false);
      }
    },
    [t]
  );

  // Load payment batches when the component mounts or active tab changes
  useEffect(() => {
    fetchPaymentBatches(activeTab);
  }, [fetchPaymentBatches, activeTab]);

  // Calculate payment counts for each status
  const paymentCounts = useMemo(() => {
    const counts = {
      all: paymentBatches.length,
      pending: 0,
      validated: 0,
      sent: 0,
      processing: 0,
      paid: 0,
      posted: 0,
    };

    paymentBatches.forEach((batch) => {
      if (batch.status in counts) {
        counts[batch.status as keyof typeof counts]++;
      }
    });

    return counts;
  }, [paymentBatches]);

  // Handle tab change
  const handleTabChange = (value: string) => {
    setActiveTab(value);
    setCurrentPage(1); // Reset to first page when tab changes
  };

  // Filter payment batches based on search term and filters
  const filteredPaymentBatches = useMemo(() => {
    return paymentBatches.filter((batch) => {
      // Apply text search filter
      const matchesSearch =
        (batch.batch_number?.toLowerCase() || '').includes(
          searchTerm.toLowerCase()
        ) ||
        (batch.code_tiers?.toLowerCase() || '').includes(
          searchTerm.toLowerCase()
        );

      if (!matchesSearch) return false;

      // Apply additional filters if set
      if (
        supplierFilter &&
        supplierFilter !== 'all' &&
        batch.code_tiers !== supplierFilter
      ) {
        return false;
      }

      if (
        currencyFilter &&
        currencyFilter !== 'all' &&
        batch.currency !== currencyFilter
      ) {
        return false;
      }

      if (monthFilter) {
        const paymentDate = new Date(batch.payment_date);
        const paymentMonth = paymentDate.getMonth() + 1; // JS months are 0-indexed
        const paymentYear = paymentDate.getFullYear();
        const [filterYear, filterMonth] = monthFilter.split('-').map(Number);

        if (paymentMonth !== filterMonth || paymentYear !== filterYear) {
          return false;
        }
      }

      if (amountGreaterThan && !isNaN(parseFloat(amountGreaterThan))) {
        if (batch.total_amount < parseFloat(amountGreaterThan)) {
          return false;
        }
      }

      // Apply tab filter
      if (activeTab !== 'all' && batch.status !== activeTab) {
        return false;
      }

      return true;
    });
  }, [
    paymentBatches,
    searchTerm,
    supplierFilter,
    currencyFilter,
    monthFilter,
    amountGreaterThan,
    activeTab,
  ]);

  // Calculate pagination
  const totalPages = Math.ceil(filteredPaymentBatches.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentPaymentBatches = filteredPaymentBatches.slice(
    startIndex,
    endIndex
  );

  // Reset to first page when changing filters or search
  useEffect(() => {
    setCurrentPage(1);
  }, [
    searchTerm,
    activeTab,
    supplierFilter,
    currencyFilter,
    monthFilter,
    amountGreaterThan,
  ]);

  // Handle page change
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // Handle payment batch action
  const handlePaymentAction = async (action: string, batchId: string) => {
    try {
      setLoading(true);

      switch (action) {
        case 'validate':
          await paymentsApi.validate(batchId);
          toast.success(t('toast.payment_validated'));
          break;
        case 'send':
          // Instead of directly sending, open the bank details dialog
          setCurrentBatchId(batchId);
          await fetchBankDetails(batchId);
          setIsBankDetailsDialogOpen(true);
          setLoading(false);
          return;
        case 'approve':
          await paymentsApi.approve(batchId);
          toast.success(t('toast.payment_approved'));
          break;
        case 'export':
          await paymentsApi.export(batchId);
          toast.success(t('toast.payment_exported'));
          break;
        case 'download_csv':
          await paymentsApi.downloadCSV(batchId);
          toast.success(t('toast.csv_downloaded'));
          break;
        case 'download_pdf':
          try {
            // Get URL of the existing PDF instead of generating a new one
            const url = await paymentsApi.getExistingPDFUrl(batchId);
            setPdfUrl(url);
            setPdfTitle(`${t('detail.payment_batch')} - ${batchId}`);

            // Open PDF viewer
            setIsPdfViewerOpen(true);

            toast.success(t('toast.pdf_opened'));
            return; // Return early to keep PDF viewer open
          } catch (error) {
            console.error('Error opening PDF:', error);
            toast.error(t('toast.pdf_failed'));
            // Don't refresh payment batches if this fails
            setLoading(false);
            return;
          }
          break;
        case 'post':
          await paymentsApi.post(batchId);
          toast.success(t('toast.payment_posted'));
          break;
        case 'mark_processing':
          await paymentsApi.markProcessing(batchId);
          toast.success(t('toast.payment_processing'));
          break;
        case 'mark_paid':
          // Check the batch currency
          const batchDetails = await paymentsApi.getById(batchId);
          if (batchDetails.currency && batchDetails.currency !== 'XOF') {
            // For non-XOF currencies, open the exchange rate dialog
            setPaymentBatchToMarkPaid(batchId);
            setCurrentBatchCurrency(batchDetails.currency);
            setCurrentExchangeRate(batchDetails.fx_rate?.toString() || '');
            setIsExchangeRateDialogOpen(true);
            setLoading(false);
            return;
          } else {
            // For XOF currency, proceed as normal
            await paymentsApi.markPaid(batchId);
            toast.success(t('toast.payment_paid'));
          }
          break;
        case 'delete':
          setPaymentBatchToDelete(batchId);
          setIsDeleteDialogOpen(true);
          setLoading(false);
          return;
        default:
          break;
      }

      // Refresh payment batches
      fetchPaymentBatches(activeTab);
    } catch (error) {
      toast.error(
        t('toast.action_failed', { action: action.replace('_', ' ') })
      );
      console.error(`Error performing action ${action}:`, error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch bank details for company and supplier
  const fetchBankDetails = async (batchId: string) => {
    setBankDetailsLoading(true);
    try {
      // Get payment batch details to get supplier code
      const batchDetails = await paymentsApi.getById(batchId);
      setCurrentBatchCurrencyForSend(batchDetails.currency || '');

      // Get company bank account data from backend
      try {
        const allCompanyAccounts = await paymentsApi.getCompanyBankAccounts();
        // A transfer is issued from the company account held in the batch currency
        const companyAccounts = (allCompanyAccounts || []).filter(
          (acc) => acc.is_active !== false && acc.currency === batchDetails.currency
        );
        if (companyAccounts.length === 0 && (allCompanyAccounts || []).length > 0) {
          toast.error(
            t('bank_details_dialog.no_account_for_currency', {
              currency: batchDetails.currency,
            })
          );
        }
        if (companyAccounts.length > 0) {
          setCompanyBankAccounts(companyAccounts);
          // Preselect the account already attached to the batch, else the default of the currency
          const defaultAccount =
            companyAccounts.find(
              (acc) => acc.code === batchDetails.company_bank_account
            ) ||
            companyAccounts.find((acc) => acc.is_default_account) ||
            companyAccounts[0];
          setCompanyBankAccount(defaultAccount);
          setSelectedCompanyBankId(defaultAccount.id || defaultAccount.code);
        } else {
          toast.error(t('detail.sections.bank.no_company_bank'));
          setCompanyBankAccounts([]);
          setCompanyBankAccount(null);
        }
      } catch (error) {
        console.error('Error fetching company bank accounts:', error);
        toast.error(t('detail.sections.bank.no_company_bank'));
        setCompanyBankAccounts([]);
        setCompanyBankAccount(null);
      }

      // Get supplier bank details
      if (batchDetails.code_tiers) {
        try {
          // Get supplier bank details from API
          const supplierBankData = await paymentsApi.getSupplierBankDetails(
            batchDetails.code_tiers
          );
          if (
            supplierBankData &&
            Array.isArray(supplierBankData) &&
            supplierBankData.length > 0
          ) {
            setSupplierBankAccounts(supplierBankData);
            // Prefer the supplier account held in the batch currency
            const sameCurrency = supplierBankData.filter(
              (acc) => acc.currency === batchDetails.currency
            );
            const defaultAccount =
              sameCurrency.find((acc) => acc.is_default) ||
              sameCurrency[0] ||
              supplierBankData.find((acc) => acc.is_default) ||
              supplierBankData[0];
            setSupplierBankDetails(defaultAccount);
            setSelectedSupplierBankId(defaultAccount.id);
          } else {
            toast.error(t('detail.sections.bank.no_supplier_bank'));
            setSupplierBankAccounts([]);
            setSupplierBankDetails(null);
          }
        } catch (error) {
          console.error('Error fetching supplier bank details:', error);
          toast.error(t('detail.sections.bank.no_supplier_bank'));
          setSupplierBankAccounts([]);
          setSupplierBankDetails(null);
        }
      }
    } catch (error) {
      console.error('Error fetching bank details:', error);
      toast.error(t('toast.payment_detail_failed'));
    } finally {
      setBankDetailsLoading(false);
    }
  };

  // Handle selecting a different company bank account
  const handleCompanyBankChange = (bankId: string) => {
    const selected = companyBankAccounts.find(
      (acc) => (acc.id || acc.code) === bankId
    );
    if (selected) {
      setSelectedCompanyBankId(bankId);
      setCompanyBankAccount(selected);
    }
  };

  // Handle selecting a different supplier bank account
  const handleSupplierBankChange = (bankId: string) => {
    const selected = supplierBankAccounts.find((acc) => acc.id === bankId);
    if (selected) {
      setSelectedSupplierBankId(bankId);
      setSupplierBankDetails(selected);
    }
  };

  // Handle sending to bank after confirming details
  const handleSendToBank = async () => {
    if (!currentBatchId || !selectedCompanyBankId || !selectedSupplierBankId) {
      toast.error(t('bank_details_dialog.select_account'));
      return;
    }

    setBankDetailsLoading(true);
    try {
      // Send to bank - pass the selected bank account IDs
      await paymentsApi.send(
        currentBatchId,
        selectedCompanyBankId,
        selectedSupplierBankId
      );

      // Generate both PDF and DOCX files
      try {
        // These requests will create and save both document types to the database
        await paymentsApi.getExistingPDFUrl(currentBatchId);
        await paymentsApi.getExistingDOCXUrl(currentBatchId);
      } catch (error) {
        console.error('Error generating documents:', error);
        // Continue even if document generation fails
      }

      toast.success(t('toast.payment_exported'));

      // Close dialog
      setIsBankDetailsDialogOpen(false);

      // Refresh data
      fetchPaymentBatches(activeTab);

      // Navigate to documents page with focus on payment orders tab
      router.push('/documents?tab=payment-orders');
    } catch (error) {
      toast.error(t('toast.action_failed', { action: 'send' }));
      console.error('Error sending to bank:', error);
    } finally {
      setBankDetailsLoading(false);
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

  // Handle payment batch deletion confirmation
  const handleDeletePaymentBatch = async () => {
    if (!paymentBatchToDelete) return;

    setLoading(true);
    try {
      await paymentsApi.delete(paymentBatchToDelete);
      toast.success(t('toast.payment_deleted'));

      // Refresh payment batches
      fetchPaymentBatches(activeTab);
    } catch (error) {
      toast.error(t('toast.action_failed', { action: 'delete' }));
      console.error('Error deleting payment batch:', error);
    } finally {
      setLoading(false);
      setIsDeleteDialogOpen(false);
      setPaymentBatchToDelete('');
    }
  };

  // Handle confirming updated exchange rate and marking as paid
  const handleConfirmExchangeRate = async () => {
    if (!paymentBatchToMarkPaid || !currentExchangeRate) {
      toast.error(t('exchange_rate_dialog.rate_required'));
      return;
    }

    const exchangeRateValue = parseFloat(currentExchangeRate);
    if (isNaN(exchangeRateValue) || exchangeRateValue <= 0) {
      toast.error(t('exchange_rate_dialog.valid_rate'));
      return;
    }

    setExchangeRateLoading(true);
    try {
      // The bank's rate is saved by the mark_paid action itself
      await paymentsApi.markPaid(paymentBatchToMarkPaid, exchangeRateValue);
      toast.success(t('toast.payment_paid'));

      // Close dialog and refresh
      setIsExchangeRateDialogOpen(false);
      setPaymentBatchToMarkPaid('');
      setCurrentExchangeRate('');
      fetchPaymentBatches(activeTab);
    } catch (error) {
      toast.error(t('toast.action_failed', { action: 'update' }));
      console.error('Error updating exchange rate:', error);
    } finally {
      setExchangeRateLoading(false);
    }
  };

  // Check if user can create payment batches
  const userCanCreatePayment = canCreatePayment || isTreasury || isAdmin;

  // Fetch currencies and suppliers for the dropdown
  useEffect(() => {
    const loadCurrencies = async () => {
      try {
        const data = await currenciesApi.getAll(true); // Get active currencies only
        setCurrencies(data);
      } catch (error) {
        console.error('Error loading currencies:', error);
        toast.error(t('toast.currencies_load_failed'));
      }
    };

    const loadSuppliers = async () => {
      try {
        const data = await suppliersApi.getAll(); // Get active suppliers only
        setSuppliersList(data);
      } catch (error) {
        console.error('Error loading suppliers:', error);
        toast.error(t('toast.suppliers_load_failed'));
      }
    };

    loadCurrencies();
    loadSuppliers();
  }, []);

  return (
    <div className="container mx-auto py-8">
      <div className="flex justify-between items-center gap-4 mb-6">
        <Input
          placeholder={t('list.search_placeholder')}
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="max-w-md"
        />

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={() => setShowFilters(!showFilters)}
            className="text-xs">
            {showFilters ? t('list.hide_filters') : t('list.show_filters')}
          </Button>
        </div>
      </div>

      {showFilters && (
        <Card className="mb-6 shadow-sm">
          <CardHeader className="py-4">
            <CardTitle className="text-base">
              {t('list.filters.title')}
            </CardTitle>
          </CardHeader>
          <CardContent className="py-2">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div className="space-y-1">
                <label className="text-sm font-medium block">
                  {t('list.filters.supplier')}
                </label>
                <Select
                  value={supplierFilter}
                  onValueChange={setSupplierFilter}>
                  <SelectTrigger className="w-full h-10">
                    <SelectValue placeholder={t('list.filters.any_supplier')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {t('list.filters.any_supplier')}
                    </SelectItem>
                    {suppliersList
                      .sort((a, b) => a.code.localeCompare(b.code))
                      .map((supplier) => (
                        <SelectItem
                          key={supplier.code}
                          value={supplier.code}>
                          {supplier.code} - {supplier.legal_name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium block">
                  {t('list.filters.currency')}
                </label>
                <Select
                  value={currencyFilter}
                  onValueChange={setCurrencyFilter}>
                  <SelectTrigger className="w-full h-10">
                    <SelectValue placeholder={t('list.filters.any_currency')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {t('list.filters.any_currency')}
                    </SelectItem>
                    {currencies
                      .sort((a, b) => a.code.localeCompare(b.code))
                      .map((currency) => (
                        <SelectItem
                          key={currency.code}
                          value={currency.code}>
                          {currency.code} - {currency.name}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium block">
                  {t('list.filters.month')}
                </label>
                <Input
                  type="month"
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="w-full h-10"
                />
              </div>

              <div className="space-y-1">
                <label className="text-sm font-medium block">
                  {t('list.filters.amount_greater_than')}
                </label>
                <Input
                  type="number"
                  placeholder={t('list.filters.min_amount_placeholder')}
                  value={amountGreaterThan}
                  onChange={(e) => setAmountGreaterThan(e.target.value)}
                  className="w-full h-10"
                />
              </div>
            </div>

            <div className="flex justify-end mt-4">
              <Button
                variant="outline"
                onClick={() => {
                  setSupplierFilter('all');
                  setCurrencyFilter('all');
                  setMonthFilter('');
                  setAmountGreaterThan('');
                }}
                className="text-xs mr-2">
                {t('list.filters.clear_filters')}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card className="border shadow-sm overflow-hidden">
        <div className="p-4">
          <Tabs
            defaultValue="all"
            onValueChange={handleTabChange}
            className="w-full">
            <TabsList className="w-full justify-start gap-1 mb-6">
              <TabsTrigger
                value="all"
                className="flex items-center">
                <FileText className="h-4 w-4 mr-2" />
                {t('list.tabs.all')}
                <span className="ml-1 text-xs font-normal opacity-70">
                  ({paymentCounts.all})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="pending"
                className="flex items-center">
                <FileText className="h-4 w-4 mr-2" />
                {t('list.tabs.pending')}
                <span className="ml-1 text-xs font-normal opacity-70">
                  ({paymentCounts.pending})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="validated"
                className="flex items-center">
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('list.tabs.validated')}
                <span className="ml-1 text-xs font-normal opacity-70">
                  ({paymentCounts.validated})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="sent"
                className="flex items-center">
                <FileCog className="h-4 w-4 mr-2" />
                {t('list.tabs.sent')}
                <span className="ml-1 text-xs font-normal opacity-70">
                  ({paymentCounts.sent})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="processing"
                className="flex items-center">
                <FileCog className="h-4 w-4 mr-2" />
                {t('list.tabs.processing')}
                <span className="ml-1 text-xs font-normal opacity-70">
                  ({paymentCounts.processing})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="paid"
                className="flex items-center">
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('list.tabs.paid')}
                <span className="ml-1 text-xs font-normal opacity-70">
                  ({paymentCounts.paid})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="posted"
                className="flex items-center">
                <FileOutput className="h-4 w-4 mr-2" />
                {t('list.tabs.posted')}
                <span className="ml-1 text-xs font-normal opacity-70">
                  ({paymentCounts.posted})
                </span>
              </TabsTrigger>
            </TabsList>

            <TabsContent
              value={activeTab}
              className="mt-0">
              {loading ? (
                <div className="flex justify-center py-8">
                  <p>{t('detail.loading')}</p>
                </div>
              ) : filteredPaymentBatches.length > 0 ? (
                <>
                  <div className="rounded-lg border overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/50">
                          <TableHead>{t('list.batch_number')}</TableHead>
                          <TableHead>{t('list.payment_date')}</TableHead>
                          <TableHead>{t('list.supplier_code')}</TableHead>
                          <TableHead>{t('list.type')}</TableHead>
                          <TableHead>{t('list.currency')}</TableHead>
                          <TableHead>{t('list.total_amount')}</TableHead>
                          <TableHead>{t('list.invoice_count')}</TableHead>
                          <TableHead>{t('list.created_at')}</TableHead>
                          <TableHead>{t('list.status')}</TableHead>
                          <TableHead className="text-right">
                            {t('list.actions')}
                          </TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {currentPaymentBatches.map((batch) => (
                          <TableRow
                            key={batch.id}
                            className="hover:bg-muted/30">
                            <TableCell className="font-medium">
                              <Link
                                href={`/payments/${batch.id}`}
                                className="hover:underline">
                                {batch.batch_number}
                              </Link>
                            </TableCell>
                            <TableCell>
                              {formatDate(batch.payment_date)}
                            </TableCell>
                            <TableCell>{batch.code_tiers}</TableCell>

                            <TableCell>
                              {batch.type === 'single'
                                ? t('types.single')
                                : t('types.batch')}
                            </TableCell>
                            <TableCell>{batch.currency}</TableCell>
                            <TableCell>
                              {formatAmount(batch.total_amount, {
                                currencySymbol: batch.currency_details?.symbol,
                              })}
                            </TableCell>
                            <TableCell>
                              {batch.invoice_count || batch.lines?.length || 0}
                            </TableCell>
                            <TableCell>
                              {formatDate(batch.created_at)}
                            </TableCell>
                            <TableCell>
                              <PaymentProgress status={batch.status} />
                            </TableCell>
                            <TableCell className="text-right">
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    className="h-8 w-8 p-0">
                                    <span className="sr-only">{t('list.open_menu')}</span>
                                    <MoreHorizontal className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  <DropdownMenuItem
                                    onClick={() =>
                                      router.push(`/payments/${batch.id}`)
                                    }>
                                    <FileText className="h-4 w-4 mr-2" />
                                    {t('list.action.view_details')}
                                  </DropdownMenuItem>

                                  {/* Delete payment batch - only pending payment batches can be deleted */}
                                  {batch.status === 'pending' && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handlePaymentAction('delete', batch.id)
                                      }
                                      className="text-destructive">
                                      <Trash2 className="h-4 w-4 mr-2" />
                                      {t('list.action.delete')}
                                    </DropdownMenuItem>
                                  )}

                                  {/* Validate payment batch - treasury can validate pending payment batches */}
                                  {canValidatePayment &&
                                    batch.status === 'pending' && (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handlePaymentAction(
                                            'validate',
                                            batch.id
                                          )
                                        }>
                                        <CheckCircle className="h-4 w-4 mr-2" />
                                        {t('list.action.validate')}
                                      </DropdownMenuItem>
                                    )}

                                  {/* Send payment batch - treasury can send validated payment batches */}
                                  {(isTreasury || isAdmin) &&
                                    batch.status === 'validated' && (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handlePaymentAction('send', batch.id)
                                        }>
                                        <FileCog className="h-4 w-4 mr-2" />
                                        {t('list.action.send')}
                                      </DropdownMenuItem>
                                    )}

                                  {/* Mark as processing - treasury can mark sent payments as processing */}
                                  {(isTreasury || isAdmin) &&
                                    batch.status === 'sent' && (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handlePaymentAction(
                                            'mark_processing',
                                            batch.id
                                          )
                                        }>
                                        <FileCog className="h-4 w-4 mr-2" />
                                        {t('list.action.mark_processing')}
                                      </DropdownMenuItem>
                                    )}

                                  {/* Mark as paid - treasury can mark processing payments as paid */}
                                  {(isTreasury || isAdmin) &&
                                    batch.status === 'processing' && (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handlePaymentAction(
                                            'mark_paid',
                                            batch.id
                                          )
                                        }>
                                        <CheckCircle className="h-4 w-4 mr-2" />
                                        {t('list.action.mark_paid')}
                                      </DropdownMenuItem>
                                    )}

                                  {/* Post payment - accountant can post paid payments */}
                                  {canPostPayment &&
                                    batch.status === 'paid' && (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handlePaymentAction('post', batch.id)
                                        }>
                                        <FileOutput className="h-4 w-4 mr-2" />
                                        {t('list.action.post')}
                                      </DropdownMenuItem>
                                    )}

                                  {/* Download payment PDF - all users can download payment PDFs */}
                                  {batch.status !== 'pending' &&
                                    batch.status !== 'validated' && (
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handlePaymentAction(
                                            'download_pdf',
                                            batch.id
                                          )
                                        }>
                                        <Download className="h-4 w-4 mr-2" />
                                        {t('list.action.download_order')}
                                      </DropdownMenuItem>
                                    )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  {/* Pagination UI */}
                  <div className="mt-4 flex flex-col md:flex-row items-center justify-between gap-4">
                    <div className="flex items-center space-x-2">
                      <p className="text-sm text-muted-foreground">
                        {t('list.items_per_page')}
                      </p>
                      <Select
                        value={String(itemsPerPage)}
                        onValueChange={(value) => {
                          setItemsPerPage(Number(value));
                          setCurrentPage(1);
                        }}>
                        <SelectTrigger className="h-8 w-[70px]">
                          <SelectValue placeholder={itemsPerPage} />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="5">5</SelectItem>
                          <SelectItem value="10">10</SelectItem>
                          <SelectItem value="20">20</SelectItem>
                          <SelectItem value="50">50</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>

                    <Pagination>
                      <PaginationContent>
                        <PaginationItem>
                          <TranslatedPaginationPrevious
                            onClick={() =>
                              handlePageChange(Math.max(1, currentPage - 1))
                            }
                            className={
                              currentPage === 1
                                ? 'pointer-events-none opacity-50'
                                : ''
                            }
                          />
                        </PaginationItem>

                        {/* First page */}
                        {currentPage > 3 && (
                          <PaginationItem>
                            <PaginationLink onClick={() => handlePageChange(1)}>
                              1
                            </PaginationLink>
                          </PaginationItem>
                        )}

                        {/* Ellipsis if needed */}
                        {currentPage > 4 && (
                          <PaginationItem>
                            <PaginationEllipsis />
                          </PaginationItem>
                        )}

                        {/* Page numbers */}
                        {Array.from(
                          { length: Math.min(5, totalPages) },
                          (_, i) => {
                            const pageNum = Math.min(
                              Math.max(currentPage - 2, 1) + i,
                              totalPages
                            );

                            // Only render if within range of current page to avoid too many buttons
                            if (
                              pageNum <= totalPages &&
                              pageNum >= currentPage - 2 &&
                              pageNum <= currentPage + 2
                            ) {
                              return (
                                <PaginationItem key={pageNum}>
                                  <PaginationLink
                                    isActive={pageNum === currentPage}
                                    onClick={() => handlePageChange(pageNum)}>
                                    {pageNum}
                                  </PaginationLink>
                                </PaginationItem>
                              );
                            }
                            return null;
                          }
                        )}

                        {/* Ellipsis if needed */}
                        {currentPage < totalPages - 3 && (
                          <PaginationItem>
                            <PaginationEllipsis />
                          </PaginationItem>
                        )}

                        {/* Last page */}
                        {currentPage < totalPages - 2 && (
                          <PaginationItem>
                            <PaginationLink
                              onClick={() => handlePageChange(totalPages)}>
                              {totalPages}
                            </PaginationLink>
                          </PaginationItem>
                        )}

                        <PaginationItem>
                          <TranslatedPaginationNext
                            onClick={() =>
                              handlePageChange(
                                Math.min(totalPages, currentPage + 1)
                              )
                            }
                            className={
                              currentPage === totalPages
                                ? 'pointer-events-none opacity-50'
                                : ''
                            }
                          />
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>

                    <div className="text-sm text-muted-foreground">
                      {t('list.showing')} {startIndex + 1}-
                      {Math.min(endIndex, filteredPaymentBatches.length)}{' '}
                      {t('list.of')} {filteredPaymentBatches.length}{' '}
                      {t('list.payments')}
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-col items-center justify-center py-8">
                  <p className="mb-4">{t('list.no_payments_found')}</p>
                </div>
              )}
            </TabsContent>
          </Tabs>
        </div>
      </Card>

      {/* Exchange Rate Dialog */}
      <ExchangeRateDialog
        isOpen={isExchangeRateDialogOpen}
        onClose={setIsExchangeRateDialogOpen}
        onConfirm={handleConfirmExchangeRate}
        loading={exchangeRateLoading}
        currentExchangeRate={currentExchangeRate}
        currentBatchCurrency={currentBatchCurrency}
        onRateChange={(rate: string) => setCurrentExchangeRate(rate)}
      />

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmationDialog
        isOpen={isDeleteDialogOpen}
        onClose={setIsDeleteDialogOpen}
        onConfirm={handleDeletePaymentBatch}
        loading={loading}
      />

      {/* Bank Details Dialog */}
      <BankDetailsDialog
        isOpen={isBankDetailsDialogOpen}
        onClose={setIsBankDetailsDialogOpen}
        onSendToBank={handleSendToBank}
        loading={bankDetailsLoading}
        batchCurrency={currentBatchCurrencyForSend}
        companyBankAccounts={companyBankAccounts}
        companyBankAccount={companyBankAccount}
        selectedCompanyBankId={selectedCompanyBankId}
        onCompanyBankChange={handleCompanyBankChange}
        supplierBankAccounts={supplierBankAccounts}
        supplierBankDetails={supplierBankDetails}
        selectedSupplierBankId={selectedSupplierBankId}
        onSupplierBankChange={handleSupplierBankChange}
      />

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
