'use client';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { cn, formatDate, formatDateTime } from '@/lib/utils';

// Utilities
import { formatAmount } from '@/lib/utils';

// Custom hooks
import { useRole } from '@/hooks/useRole';

import { ChevronRightIcon, FileDown } from 'lucide-react';
import { API_BASE } from '@/lib/config';

// Define interfaces locally
interface Supplier {
  code: string;
  legal_name: string;
  currency: string;
  default_gl: string;
}

interface Invoice {
  id: string;
  code_tiers: string;
  currency: string;
  currency_details?: any;
  fx_rate: number;
  total_ht: number;
  total_ttc: number;
  status: string;
  status_display?: string;
  created_by: number;
  created_at: string;
  invoice_date: string;
  invoice_number: string;
  remaining_amount: number;
  advance_amount?: number;
  lines: any[];
}

interface PaymentData {
  invoice_id: string;
  amount_applied: number;
  apply_advance: boolean;
  advance_amount: number;
}

interface Currency {
  code: string;
  name: string;
}

// API imports
import { currenciesApi, suppliersApi } from '../../../lib/invoicingApi';

// API functions (extracted from invoicingApi.ts but implemented directly here)
const API_URL = API_BASE;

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
    throw new Error(errorText);
  }

  // For DELETE requests or 204 No Content responses, return empty object instead of parsing JSON
  if (options.method === 'DELETE' || response.status === 204) {
    return {} as any;
  }

  return response.json();
};

// API functions
const invoicesApi = {
  getAll: async (filters?: Record<string, any>): Promise<Invoice[]> => {
    let queryString = '';
    if (filters) {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          params.append(key, String(value));
        }
      });
      queryString = params.toString();
      if (queryString) {
        queryString = `?${queryString}`;
      }
    }
    return fetchApi(`/invoicing/invoices/${queryString}`);
  },

  validate: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/invoices/${id}/validate/`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  approve: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/invoices/${id}/approve/`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  sendBack: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/invoices/${id}/send_back/`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  post: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/invoices/${id}/post/`, {
      method: 'PATCH',
      body: JSON.stringify({}),
    });
  },

  delete: async (id: string): Promise<void> => {
    return fetchApi(`/invoicing/invoices/${id}/`, {
      method: 'DELETE',
    });
  },

  exportInvoices: async (
    invoiceIds?: string[],
    filters?: Record<string, any>
  ): Promise<any> => {
    return fetchApi(`/invoicing/export-invoices/`, {
      method: 'POST',
      body: JSON.stringify({
        invoice_ids: invoiceIds || [],
        filters: filters || {},
      }),
    });
  },
};

const paymentsApi = {
  createPaymentBatch: async (
    invoiceIds: string[],
    paymentData?: PaymentData[]
  ): Promise<any> => {
    console.log('Creating payment batch with invoice IDs:', invoiceIds);
    const payload: Record<string, any> = {
      invoice_ids: invoiceIds,
      payment_date: new Date().toISOString().split('T')[0], // Today's date in YYYY-MM-DD format
    };

    // Include payment data if provided
    if (paymentData && paymentData.length > 0) {
      payload.payment_data = paymentData;
    }

    console.log('Payment batch request payload:', payload);

    return fetchApi('/invoicing/create-payment-batch/', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

// UI Components
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationEllipsis,
  PaginationPrevious,
} from '@/components/ui/pagination';
import {
  PlusCircle,
  FileText,
  CheckCircle,
  XCircle,
  FileOutput,
  MoreVertical,
  Trash2,
  Banknote,
  Receipt,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { TableLoader } from '@/components/ui/loader';
import {
  PaymentConfirmationDialog,
  InvoiceForPayment,
} from '@/components/ui/payment-confirmation-dialog';
import { DeleteConfirmationDialog } from '@/components/invoices/DeleteConfirmationDialog';

// Status badge component
function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation('invoices');
  let variant = 'default';
  let label = status;

  switch (status) {
    case 'draft':
      variant = 'outline';
      label = t('statuses.draft');
      break;
    case 'validated':
      variant = 'secondary';
      label = t('statuses.validated');
      break;
    case 'approved':
      variant = 'default';
      label = t('statuses.approved');
      break;
    case 'liability_posted':
      variant = 'success';
      label = t('statuses.liability_posted');
      break;
    case 'paid_partial':
      variant = 'warning';
      label = t('statuses.paid_partial');
      break;
    case 'paid_full':
      variant = 'success';
      label = t('statuses.paid_full');
      break;
    case 'payment_posted':
      variant = 'destructive';
      label = t('statuses.payment_posted');
      break;
  }

  return <Badge variant={variant as any}>{label}</Badge>;
}

// Invoice Progress Indicator
function InvoiceProgress({ status }: { status: string }) {
  const { t } = useTranslation('invoices');
  const steps = [
    { id: 'draft', label: t('statuses.draft') },
    { id: 'validated', label: t('statuses.validated') },
    { id: 'approved', label: t('statuses.approved') },
    { id: 'liability_posted', label: t('statuses.liability_posted') },
    { id: 'paid_full', label: t('statuses.paid_full') },
    { id: 'payment_posted', label: t('statuses.payment_posted') },
  ];

  // Special case for partial payment
  if (status === 'paid_partial') {
    steps.splice(4, 0, {
      id: 'paid_partial',
      label: t('statuses.paid_partial'),
    });
  }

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

export default function InvoicesPage() {
  const router = useRouter();
  const { t } = useTranslation('invoices');
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [activeTab, setActiveTab] = useState('all');
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [selectedInvoices, setSelectedInvoices] = useState<string[]>([]);
  const [sortColumn, setSortColumn] = useState<string>('created_at');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Filter states
  const [showFilters, setShowFilters] = useState(false);
  const [supplierFilter, setSupplierFilter] = useState('all');
  const [currencyFilter, setCurrencyFilter] = useState('all');
  const [monthFilter, setMonthFilter] = useState('');
  const [amountGreaterThan, setAmountGreaterThan] = useState('');

  // Data for filters
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [suppliersList, setSuppliersList] = useState<Supplier[]>([]);

  // Payment confirmation dialog state
  const [isPaymentDialogOpen, setIsPaymentDialogOpen] =
    useState<boolean>(false);
  const [selectedInvoiceDetails, setSelectedInvoiceDetails] = useState<
    InvoiceForPayment[]
  >([]);

  // Delete confirmation dialog state
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [invoiceToDelete, setInvoiceToDelete] = useState<string>('');

  // Role-based permissions
  const {
    canCreateInvoice,
    canValidateInvoice,
    canApproveInvoice,
    canPostInvoice,
    canCreatePayment,
  } = useRole();

  // Add a new state for export loading
  const [isExporting, setIsExporting] = useState(false);

  // Handle sort change
  const handleSort = (column: string) => {
    if (sortColumn === column) {
      // Toggle direction if clicking the same column
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      // Set new column and default to ascending
      setSortColumn(column);
      setSortDirection('asc');
    }
  };

  // Sort function
  const sortData = (data: Invoice[]) => {
    return [...data].sort((a, b) => {
      let aValue: any = a[sortColumn as keyof Invoice];
      let bValue: any = b[sortColumn as keyof Invoice];

      // Special handling for nested properties
      if (
        sortColumn === 'currency_name' &&
        a.currency_details &&
        b.currency_details
      ) {
        aValue = a.currency_details.name;
        bValue = b.currency_details.name;
      }

      // Handle date sorting
      if (sortColumn === 'invoice_date' || sortColumn === 'created_at') {
        aValue = new Date(aValue).getTime();
        bValue = new Date(bValue).getTime();
      }

      if (aValue < bValue) {
        return sortDirection === 'asc' ? -1 : 1;
      }
      if (aValue > bValue) {
        return sortDirection === 'asc' ? 1 : -1;
      }
      return 0;
    });
  };

  const fetchInvoices = useCallback(async () => {
    setIsLoading(true);
    try {
      // Always fetch all invoices regardless of active tab
      const data = await invoicesApi.getAll();
      setInvoices(data);
    } catch (error) {
      toast.error(t('toast.invoice_load_failed'));
      console.error('Error loading invoices:', error);
    } finally {
      setIsLoading(false);
    }
  }, [t]);

  // Load invoices when the component mounts
  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  // Fetch currencies for the dropdown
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

    loadCurrencies();
  }, [t]);

  // Fetch suppliers for the dropdown
  useEffect(() => {
    const loadSuppliers = async () => {
      try {
        console.log('Loading suppliers...');
        const data = await suppliersApi.getAll();
        console.log('Suppliers loaded:', data);

        // Map the suppliers to the expected format
        const mappedSuppliers = data.map((supplier: any) => ({
          code: supplier.code,
          legal_name: supplier.legal_name,
          currency: supplier.currency,
          default_gl: supplier.default_gl,
        }));

        setSuppliersList(mappedSuppliers);
      } catch (error) {
        console.error('Error loading suppliers:', error);
      }
    };

    loadSuppliers();
  }, []);

  // Calculate invoice counts for each status
  const invoiceCounts = useMemo(() => {
    const counts = {
      all: invoices.length,
      draft: 0,
      validated: 0,
      approved: 0,
      liability_posted: 0,
      paid_partial: 0,
      paid_full: 0,
      payment_posted: 0,
    };

    invoices.forEach((invoice) => {
      if (invoice.status in counts) {
        counts[invoice.status as keyof typeof counts]++;
      }
    });

    return counts;
  }, [invoices]);

  // Handle tab change
  const handleTabChange = (value: string) => {
    setActiveTab(value);
    setCurrentPage(1); // Reset to first page when tab changes
  };

  // Filter and sort invoices
  const filteredInvoices = useMemo(() => {
    // First filter by active tab
    const tabFiltered =
      activeTab === 'all'
        ? invoices
        : invoices.filter((invoice) => invoice.status === activeTab);

    // Then apply other filters
    const filtered = tabFiltered.filter((invoice) => {
      // Apply text search filter
      const matchesSearch =
        invoice.invoice_number
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        invoice.code_tiers.toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchesSearch) return false;

      // Apply additional filters if set
      if (
        supplierFilter &&
        supplierFilter !== 'all' &&
        invoice.code_tiers !== supplierFilter
      ) {
        return false;
      }

      if (
        currencyFilter &&
        currencyFilter !== 'all' &&
        invoice.currency !== currencyFilter
      ) {
        return false;
      }

      if (monthFilter) {
        const invoiceDate = new Date(invoice.invoice_date);
        const invoiceMonth = invoiceDate.getMonth() + 1; // JS months are 0-indexed
        const invoiceYear = invoiceDate.getFullYear();
        const [filterYear, filterMonth] = monthFilter.split('-').map(Number);

        if (invoiceMonth !== filterMonth || invoiceYear !== filterYear) {
          return false;
        }
      }

      if (amountGreaterThan && !isNaN(parseFloat(amountGreaterThan))) {
        if (invoice.total_ttc < parseFloat(amountGreaterThan)) {
          return false;
        }
      }

      return true;
    });

    return sortData(filtered);
  }, [
    invoices,
    searchTerm,
    sortColumn,
    sortDirection,
    supplierFilter,
    currencyFilter,
    monthFilter,
    amountGreaterThan,
    activeTab,
  ]);

  // Calculate pagination
  const totalPages = Math.ceil(filteredInvoices.length / itemsPerPage);
  const startIndex = (currentPage - 1) * itemsPerPage;
  const endIndex = startIndex + itemsPerPage;
  const currentInvoices = filteredInvoices.slice(startIndex, endIndex);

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

  // Handle invoice selection toggle
  const handleInvoiceSelection = (invoiceId: string) => {
    setSelectedInvoices((prev) => {
      if (prev.includes(invoiceId)) {
        return prev.filter((id) => id !== invoiceId);
      } else {
        return [...prev, invoiceId];
      }
    });
  };

  // Create payment for selected invoices (or for the given ones, from a row menu)
  const handleCreatePayment = async (ids: string[] = selectedInvoices) => {
    if (ids.length === 0) return;

    try {
      // Log the selected invoices and their details
      console.log('Selected invoice IDs:', ids);

      // Get details of the selected invoices to see what we're working with
      const invoiceDetails = invoices
        .filter((inv) => ids.includes(inv.id))
        .map((inv) => ({
          id: inv.id,
          invoice_number: inv.invoice_number,
          code_tiers: inv.code_tiers,
          currency: inv.currency,
          currency_details: inv.currency_details,
          status: inv.status,
          remaining_amount: inv.remaining_amount,
          total_ttc: inv.total_ttc,
          advance_amount: 0, // We'll need to fetch this from advances API if implemented
        }));

      console.log('Selected invoice details:', invoiceDetails);

      // Open payment confirmation dialog with invoice details
      setSelectedInvoiceDetails(invoiceDetails);
      setIsPaymentDialogOpen(true);
    } catch (error) {
      toast.error(t('toast.payment_prepare_failed'));
      console.error('Error preparing payment:', error);
    }
  };

  // Handle payment confirmation from dialog
  const handlePaymentConfirm = async (paymentData: PaymentData[]) => {
    try {
      setIsLoading(true);

      // Get IDs of invoices that have non-zero payment amounts
      const invoiceIdsWithPayments = paymentData
        .filter((p) => p.amount_applied > 0)
        .map((p) => p.invoice_id);

      if (invoiceIdsWithPayments.length === 0) {
        toast.error(t('toast.no_payment_amounts'));
        return;
      }

      // Group by currency and supplier
      const paymentGroups: Record<
        string,
        {
          invoiceIds: string[];
          paymentData: PaymentData[];
        }
      > = {};

      paymentData.forEach((payment) => {
        if (payment.amount_applied <= 0) return;

        const invoice = selectedInvoiceDetails.find(
          (inv) => inv.id === payment.invoice_id
        );
        if (!invoice) return;

        const key = `${invoice.currency}_${invoice.code_tiers}`;
        if (!paymentGroups[key]) {
          paymentGroups[key] = {
            invoiceIds: [],
            paymentData: [],
          };
        }

        paymentGroups[key].invoiceIds.push(payment.invoice_id);
        paymentGroups[key].paymentData.push(payment);
      });

      // Create payment batches for each group
      const results = await Promise.all(
        Object.entries(paymentGroups).map(async ([key, group]) => {
          console.log('Creating payment batch for group:', key);
          console.log('Group invoice IDs:', group.invoiceIds);
          console.log('Group payment data:', group.paymentData);

          // Now we send both invoice IDs and payment data to the API
          return paymentsApi.createPaymentBatch(
            group.invoiceIds,
            group.paymentData
          );
        })
      );

      const totalBatches = results.reduce(
        (sum: number, r: { payment_batch_ids: any[] }) =>
          sum + r.payment_batch_ids.length,
        0
      );
      const totalInvoices = invoiceIdsWithPayments.length;

      toast.success(
        t('toast.batches_created', { count: totalBatches, invoices: totalInvoices })
      );

      // Close dialog and clear selection
      setIsPaymentDialogOpen(false);
      setSelectedInvoices([]);

      // Refresh invoices to update their status
      fetchInvoices();

      // Navigate to payments page after creation
      router.push('/payments');
    } catch (error) {
      toast.error(t('toast.payment_create_failed'));
      console.error('Error creating payment:', error);
    } finally {
      setIsLoading(false);
    }
  };

  // Handle invoice action (validate, approve, post)
  const handleInvoiceAction = async (action: string, invoiceId: string) => {
    try {
      setIsLoading(true);

      switch (action) {
        case 'validate':
          await invoicesApi.validate(invoiceId);
          toast.success(t('toast.invoice_validated'));
          break;
        case 'approve':
          await invoicesApi.approve(invoiceId);
          toast.success(t('toast.invoice_approved'));
          break;
        case 'send_back':
          try {
            // Use direct API call for send_back action
            await fetchApi(`/invoicing/invoices/${invoiceId}/send_back/`, {
              method: 'PATCH',
              body: JSON.stringify({}),
            });
            toast.success(t('toast.invoice_sent_back'));
          } catch (error) {
            console.error('Error with send_back action:', error);
            toast.error(t('toast.action_failed', { action: 'send_back' }));
            throw error;
          }
          break;
        case 'post':
          const response = await invoicesApi.post(invoiceId);
          console.log('Post response:', response);

          // Get the invoice to check its status
          const invoice = invoices.find((inv) => inv.id === invoiceId);

          if (invoice && invoice.status === 'approved') {
            toast.success(t('toast.invoice_posted'));
          } else if (invoice && invoice.status === 'paid_full') {
            toast.success(t('toast.payment_posted'));
          } else {
            toast.success(t('toast.invoice_posted'));
          }
          break;
        case 'delete':
          setInvoiceToDelete(invoiceId);
          setIsDeleteDialogOpen(true);
          setIsLoading(false);
          return;
        default:
          break;
      }

      // Refresh invoices
      fetchInvoices();
    } catch (error) {
      toast.error(t('toast.action_failed', { action }));
      console.error(`Error performing action ${action}:`, error);
    } finally {
      setIsLoading(false);
    }
  };

  // Handle invoice deletion confirmation
  const handleDeleteInvoice = async () => {
    if (!invoiceToDelete) return;

    setIsLoading(true);
    try {
      await invoicesApi.delete(invoiceToDelete);
      toast.success(t('toast.invoice_deleted'));

      // Refresh invoices
      fetchInvoices();
    } catch (error) {
      toast.error(t('toast.action_failed', { action: 'delete' }));
      console.error('Error deleting invoice:', error);
    } finally {
      setIsLoading(false);
      setIsDeleteDialogOpen(false);
      setInvoiceToDelete('');
    }
  };

  // Handle export invoices
  const handleExportInvoices = async () => {
    try {
      setIsExporting(true);

      // Prepare filter parameters
      const filters: Record<string, any> = {
        status: activeTab !== 'all' ? activeTab : undefined,
        supplier: supplierFilter !== 'all' ? supplierFilter : undefined,
        currency: currencyFilter !== 'all' ? currencyFilter : undefined,
        month: monthFilter || undefined,
        amount_greater_than: amountGreaterThan || undefined,
        search: searchTerm || undefined,
      };

      // Use selected invoices if any, otherwise export based on filters
      const response = await invoicesApi.exportInvoices(
        selectedInvoices.length > 0 ? selectedInvoices : undefined,
        filters
      );

      if (response.success) {
        toast.success(t('toast.export_success'));

        // Create a temporary link to download the file
        const link = document.createElement('a');
        link.href = response.document_url;
        link.target = '_blank';
        link.download = response.filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);

        // Optionally redirect to documents page
        // router.push('/documents');
      } else {
        toast.error(response.message || t('toast.export_failed'));
      }
    } catch (error) {
      console.error('Error exporting invoices:', error);
      toast.error(t('toast.export_failed'));
    } finally {
      setIsExporting(false);
    }
  };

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

          <LoadingButton
            variant="outline"
            isLoading={isExporting}
            onClick={handleExportInvoices}
            className="text-xs">
            <FileDown className="h-4 w-4 mr-2" />
            {t('list.export')}
          </LoadingButton>

          {canCreateInvoice && (
            <LoadingButton onClick={() => router.push('/invoices/new')}>
              <PlusCircle className="h-4 w-4 mr-2" />
              {t('list.add_new')}
            </LoadingButton>
          )}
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
                      .sort((a: Supplier, b: Supplier) =>
                        a.code.localeCompare(b.code)
                      )
                      .map((supplier: Supplier) => (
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
        <CardHeader>
          <CardTitle>{t('list.title')}</CardTitle>
          <CardDescription>{t('page.title')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                {selectedInvoices.length > 0 && (
                  <LoadingButton
                    onClick={() => handleCreatePayment()}
                    variant="default">
                    <PlusCircle className="h-4 w-4 mr-2" />
                    {t('action.create_payment', {
                      count: selectedInvoices.length,
                    })}
                  </LoadingButton>
                )}
                <Tabs
                  value={activeTab}
                  onValueChange={handleTabChange}>
                  <TabsList className="w-full justify-start gap-1 mb-6">
                    <TabsTrigger
                      value="all"
                      className="flex items-center">
                      <FileText className="h-4 w-4 mr-2" />
                      {t('list.tabs.all')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({invoiceCounts.all})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="draft"
                      className="flex items-center">
                      <FileText className="h-4 w-4 mr-2" />
                      {t('list.tabs.draft')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({invoiceCounts.draft})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="validated"
                      className="flex items-center">
                      <CheckCircle className="h-4 w-4 mr-2" />
                      {t('list.tabs.validated')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({invoiceCounts.validated})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="approved"
                      className="flex items-center">
                      <CheckCircle className="h-4 w-4 mr-2" />
                      {t('list.tabs.approved')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({invoiceCounts.approved})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="liability_posted"
                      className="flex items-center">
                      <FileOutput className="h-4 w-4 mr-2" />
                      {t('list.tabs.liability_posted')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({invoiceCounts.liability_posted})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="paid_partial"
                      className="flex items-center">
                      <FileText className="h-4 w-4 mr-2" />
                      {t('list.tabs.paid_partial')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({invoiceCounts.paid_partial})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="paid_full"
                      className="flex items-center">
                      <FileText className="h-4 w-4 mr-2" />
                      {t('list.tabs.paid_full')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({invoiceCounts.paid_full})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="payment_posted"
                      className="flex items-center">
                      <FileOutput className="h-4 w-4 mr-2" />
                      {t('list.tabs.payment_posted')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({invoiceCounts.payment_posted})
                      </span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
            </div>

            {isLoading ? (
              <TableLoader />
            ) : filteredInvoices.length > 0 ? (
              <>
                <div className="rounded-lg border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="w-10">
                          {t('list.select_all')}
                        </TableHead>

                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('invoice_number')}>
                          {t('list.invoice_number')}
                          {sortColumn === 'invoice_number' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>

                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('code_tiers')}>
                          {t('list.supplier_code')}
                          {sortColumn === 'code_tiers' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>

                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('invoice_date')}>
                          {t('list.invoice_date')}
                          {sortColumn === 'invoice_date' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>

                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('created_at')}>
                          {t('list.created_at')}
                          {sortColumn === 'created_at' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>

                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('currency')}>
                          {t('list.currency')}
                          {sortColumn === 'currency' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>

                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('total_ttc')}>
                          {t('list.total_ttc')}
                          {sortColumn === 'total_ttc' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>

                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('remaining_amount')}>
                          {t('list.remaining_amount')}
                          {sortColumn === 'remaining_amount' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>

                        <TableHead>{t('list.progress')}</TableHead>

                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('status')}>
                          {t('list.status')}
                          {sortColumn === 'status' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>

                        <TableHead className="text-right">
                          {t('list.actions')}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {currentInvoices.map((invoice) => (
                        <TableRow
                          key={invoice.id}
                          className="hover:bg-muted/30">
                          <TableCell>
                            {(invoice.status === 'liability_posted' ||
                              invoice.status === 'paid_partial') &&
                              invoice.remaining_amount > 0 && (
                                <input
                                  type="checkbox"
                                  checked={selectedInvoices.includes(
                                    invoice.id
                                  )}
                                  onChange={() =>
                                    handleInvoiceSelection(invoice.id)
                                  }
                                  className="h-4 w-4 rounded border-gray-300"
                                />
                              )}
                          </TableCell>

                          <TableCell className="font-medium">
                            <Link
                              href={`/invoices/${invoice.id}`}
                              className="hover:underline">
                              {invoice.invoice_number}
                            </Link>
                          </TableCell>
                          <TableCell>{invoice.code_tiers}</TableCell>
                          <TableCell>
                            {formatDate(invoice.invoice_date)}
                          </TableCell>
                          <TableCell>
                            {formatDateTime(invoice.created_at)}
                          </TableCell>
                          <TableCell>{invoice.currency}</TableCell>
                          <TableCell>
                            {formatAmount(invoice.total_ttc, {
                              currencySymbol: invoice.currency_details?.symbol,
                            })}
                          </TableCell>
                          <TableCell>
                            {formatAmount(invoice.remaining_amount, {
                              currencySymbol: invoice.currency_details?.symbol,
                            })}
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={invoice.status} />
                          </TableCell>
                          <TableCell>
                            <InvoiceProgress status={invoice.status} />
                          </TableCell>
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  className="h-8 w-8 p-0">
                                  <span className="sr-only">
                                    {t('list.action.open_menu')}
                                  </span>
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() =>
                                    router.push(`/invoices/${invoice.id}`)
                                  }>
                                  <FileText className="h-4 w-4 mr-2" />
                                  {t('list.action.view_details')}
                                </DropdownMenuItem>

                                {/* Pay this invoice: bank batch, or a payment already made (cheque, cash...) */}
                                {canCreatePayment &&
                                  (invoice.status === 'approved' ||
                                    invoice.status === 'liability_posted' ||
                                    invoice.status === 'paid_partial') &&
                                  invoice.remaining_amount > 0 && (
                                    <>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          handleCreatePayment([invoice.id])
                                        }>
                                        <Banknote className="h-4 w-4 mr-2" />
                                        {t('list.action.create_payment')}
                                      </DropdownMenuItem>
                                      <DropdownMenuItem
                                        onClick={() =>
                                          router.push(
                                            `/invoices/${invoice.id}?tab=payments`
                                          )
                                        }>
                                        <Receipt className="h-4 w-4 mr-2" />
                                        {t('list.action.record_payment')}
                                      </DropdownMenuItem>
                                    </>
                                  )}

                                {/* Delete invoice - only the roles that create invoices may delete drafts */}
                                {invoice.status === 'draft' && canCreateInvoice && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      handleInvoiceAction('delete', invoice.id)
                                    }
                                    className="text-destructive">
                                    <Trash2 className="h-4 w-4 mr-2" />
                                    {t('list.action.delete')}
                                  </DropdownMenuItem>
                                )}

                                {/* Validate invoice - accountant can validate draft invoices */}
                                {canValidateInvoice &&
                                  invoice.status === 'draft' && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleInvoiceAction(
                                          'validate',
                                          invoice.id
                                        )
                                      }>
                                      <CheckCircle className="h-4 w-4 mr-2" />
                                      {t('list.action.validate')}
                                    </DropdownMenuItem>
                                  )}

                                {/* Send back to draft - accountant can send validated invoices back to draft */}
                                {canValidateInvoice &&
                                  invoice.status === 'validated' && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleInvoiceAction(
                                          'send_back',
                                          invoice.id
                                        )
                                      }>
                                      <XCircle className="h-4 w-4 mr-2" />
                                      {t('list.action.send_back')}
                                    </DropdownMenuItem>
                                  )}

                                {/* Approve invoice - manager can approve validated invoices */}
                                {canApproveInvoice &&
                                  invoice.status === 'validated' && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleInvoiceAction(
                                          'approve',
                                          invoice.id
                                        )
                                      }>
                                      <CheckCircle className="h-4 w-4 mr-2" />
                                      {t('list.action.approve')}
                                    </DropdownMenuItem>
                                  )}

                                {/* Post approved invoice - accountant can post approved invoices */}
                                {canPostInvoice &&
                                  invoice.status === 'approved' && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleInvoiceAction('post', invoice.id)
                                      }>
                                      <FileOutput className="h-4 w-4 mr-2" />
                                      {t('list.action.post')}
                                    </DropdownMenuItem>
                                  )}

                                {/* Post payment - accountant can post fully paid invoices */}
                                {canPostInvoice &&
                                  invoice.status === 'paid_full' && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleInvoiceAction('post', invoice.id)
                                      }>
                                      <FileOutput className="h-4 w-4 mr-2" />
                                      {t('list.action.post')}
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
                        <PaginationPrevious
                          onClick={(e) => {
                            e.preventDefault();
                            if (currentPage > 1) {
                              setCurrentPage(currentPage - 1);
                            }
                          }}
                          className={
                            currentPage <= 1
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
                                  onClick={(e) => {
                                    e.preventDefault();
                                    handlePageChange(pageNum);
                                  }}
                                  isActive={pageNum === currentPage}>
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
                            onClick={(e) => {
                              e.preventDefault();
                              if (currentPage < totalPages) {
                                handlePageChange(totalPages);
                              }
                            }}>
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
                    {t('pagination.showing', {
                      from: startIndex + 1,
                      to: Math.min(endIndex, filteredInvoices.length),
                      total: filteredInvoices.length,
                    })}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center py-8">
                <p className="mb-4">{t('list.no_invoices')}</p>
                {canCreateInvoice && (
                  <Button onClick={() => router.push('/invoices/new')}>
                    <PlusCircle className="h-4 w-4 mr-2" />
                    {t('list.create_new')}
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <DeleteConfirmationDialog
        isOpen={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        onConfirm={handleDeleteInvoice}
        isLoading={isLoading}
      />

      {/* Payment Confirmation Dialog */}
      <PaymentConfirmationDialog
        isOpen={isPaymentDialogOpen}
        onClose={() => setIsPaymentDialogOpen(false)}
        invoices={selectedInvoiceDetails}
        onConfirm={handlePaymentConfirm}
        isLoading={isLoading}
      />
    </div>
  );
}
