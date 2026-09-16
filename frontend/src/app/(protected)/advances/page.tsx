'use client';
import { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { createAdvancePaymentBatch } from '@/lib/paymentsApi';

// Custom hooks
import { useRole } from '@/hooks/useRole';
import { API_BASE } from '@/lib/config';

// Define interfaces locally
interface Supplier {
  code: string;
  legal_name: string;
}

interface Advance {
  id: string;
  code_tiers: string;
  supplier?: {
    code: string;
    name: string;
  };
  supplier_details?: {
    code: string;
    legal_name: string;
  };
  currency: string;
  currency_details?: any;
  currency_id?: string;
  fx_rate: number;
  amount: number;
  remaining_amount: number;
  status: string;
  status_display?: string;
  created_by: number;
  created_by_name?: string;
  created_at: string;
  reference: string;
  payment_date: string;
  notes?: string;
}

interface Currency {
  code: string;
  name: string;
}

// Utilities
import { formatAmount } from '@/lib/utils';
import { formatDate } from '@/lib/utils';

// API functions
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
const advancesApi = {
  getAll: async (filters?: Record<string, any>): Promise<Advance[]> => {
    let queryString = '';
    if (filters) {
      const params = new URLSearchParams();
      Object.entries(filters).forEach(([key, value]) => {
        // Skip 'all' values for status and currency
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

  validate: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/advances/${id}/validate/`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  approve: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/advances/${id}/approve/`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  sendBack: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/advances/${id}/send_back/`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  post: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/advances/${id}/post/`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  markCleared: async (id: string): Promise<{ status: string }> => {
    return fetchApi(`/invoicing/advances/${id}/mark_cleared/`, {
      method: 'POST',
      body: JSON.stringify({}),
    });
  },

  delete: async (id: string): Promise<void> => {
    return fetchApi(`/invoicing/advances/${id}/`, {
      method: 'DELETE',
    });
  },

  getStats: async (): Promise<any> => {
    return fetchApi('/invoicing/advances/stats/');
  },

  getCurrencies: async (): Promise<Currency[]> => {
    return fetchApi('/invoicing/currencies/');
  },
};

// UI Components
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { TableLoader } from '@/components/ui/loader';
import {
  MoreHorizontal,
  FileText,
  CheckCircle,
  FileOutput,
  ArrowLeft,
  FileSpreadsheet,
  Trash2,
  Loader2,
  Plus,
} from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { ClearAdvanceDialog } from '@/components/advances/ClearAdvanceDialog';
import { DeleteAdvanceDialog } from '@/components/advances/DeleteAdvanceDialog';

// Status badge component
function StatusBadge({ status }: { status: string }) {
  const { t } = useTranslation('advances');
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
    case 'posted':
      variant = 'success';
      label = t('statuses.posted');
      break;
    case 'applied':
      variant = 'warning';
      label = t('statuses.applied');
      break;
    case 'cleared':
      variant = 'success';
      label = t('statuses.cleared');
      break;
  }

  return <Badge variant={variant as any}>{label}</Badge>;
}

// Advance Progress Indicator
function AdvanceProgress({ status }: { status: string }) {
  const { t } = useTranslation('advances');
  const steps = [
    { id: 1, status: 'draft', label: '1', title: t('steps.draft') },
    { id: 2, status: 'validated', label: '2', title: t('steps.validated') },
    { id: 3, status: 'approved', label: '3', title: t('steps.approved') },
    { id: 4, status: 'posted', label: '4', title: t('steps.posted') },
    { id: 5, status: 'applied', label: '5', title: t('steps.applied') },
    { id: 6, status: 'cleared', label: '6', title: t('steps.cleared') },
  ];

  // Find the current step index
  const currentStepIndex = steps.findIndex((step) => step.status === status);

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
            title={step.title}>
            {step.label}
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

// After the imports, add the formatCurrency function
const formatCurrency = (amount: number, currencyCode?: string): string => {
  return formatAmount(amount, { currency: currencyCode });
};

// After the imports, add the PaymentDialog component
interface PaymentDialogProps {
  open: boolean;
  onClose: () => void;
  selectedAdvances: Advance[];
  onConfirm: (paymentData: any[]) => void;
}

const PaymentDialog: React.FC<PaymentDialogProps> = ({
  open,
  onClose,
  selectedAdvances,
  onConfirm,
}) => {
  const { t } = useTranslation('advances');
  const [paymentData, setPaymentData] = useState<{ [key: string]: number }>({});

  // Group advances by supplier and currency
  const advanceGroups = useMemo(() => {
    const groups: { [key: string]: Advance[] } = {};

    selectedAdvances.forEach((advance) => {
      const key = `${
        advance.supplier_details?.legal_name || advance.code_tiers
      }-${advance.currency_details?.code || advance.currency}`;
      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(advance);
    });

    return groups;
  }, [selectedAdvances]);

  useEffect(() => {
    // Initialize payment data with full remaining amounts
    const initialData: { [key: string]: number } = {};
    selectedAdvances.forEach((advance) => {
      initialData[advance.id] = advance.remaining_amount;
    });
    setPaymentData(initialData);
  }, [selectedAdvances]);

  const handleAmountChange = (advanceId: string, value: string) => {
    const numericValue = parseFloat(value);
    if (!isNaN(numericValue)) {
      setPaymentData((prev) => ({
        ...prev,
        [advanceId]: numericValue,
      }));
    }
  };

  const handleConfirm = () => {
    const formattedData = Object.entries(paymentData).map(
      ([advance_id, amount_applied]) => ({
        advance_id,
        amount_applied,
      })
    );
    onConfirm(formattedData);
    onClose();
  };

  const getTotalForGroup = (advances: Advance[]) => {
    return advances.reduce((total, advance) => {
      return total + (paymentData[advance.id] || 0);
    }, 0);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onClose}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('payment_dialog.title')}</DialogTitle>
        </DialogHeader>

        <div className="my-4">
          <div className="max-h-96 overflow-y-auto">
            {Object.entries(advanceGroups).map(([groupKey, advances]) => (
              <div
                key={groupKey}
                className="mb-4 border-b pb-4">
                <div className="font-semibold mb-2">{groupKey}</div>
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-2">
                        {t('payment_dialog.reference')}
                      </th>
                      <th className="text-left py-2">
                        {t('payment_dialog.status')}
                      </th>
                      <th className="text-right py-2">
                        {t('payment_dialog.remaining')}
                      </th>
                      <th className="text-right py-2">
                        {t('payment_dialog.amount')}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {advances.map((advance) => (
                      <tr
                        key={advance.id}
                        className="border-b">
                        <td className="py-2">{advance.reference}</td>
                        <td className="py-2">
                          {t(`statuses.${advance.status}`)}
                        </td>
                        <td className="py-2 text-right">
                          {formatCurrency(
                            advance.remaining_amount,
                            advance.currency_details?.code || advance.currency
                          )}
                        </td>
                        <td className="py-2 text-right">
                          <input
                            type="number"
                            className="border rounded p-1 w-32 text-right"
                            value={paymentData[advance.id] || ''}
                            onChange={(e) =>
                              handleAmountChange(advance.id, e.target.value)
                            }
                            max={advance.remaining_amount}
                            min={0}
                          />
                        </td>
                      </tr>
                    ))}
                    <tr className="font-semibold">
                      <td
                        colSpan={3}
                        className="py-2 text-right">
                        {t('payment_dialog.group_total')}:
                      </td>
                      <td className="py-2 text-right">
                        {formatCurrency(
                          getTotalForGroup(advances),
                          advances[0].currency_details?.code ||
                            advances[0].currency
                        )}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="secondary"
            onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button onClick={handleConfirm}>
            {t('payment_dialog.create_payment_batches')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default function AdvancesPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useTranslation('advances');
  const { isAdmin, isTreasury, canCreateAdvance, isAccountant, isManager } =
    useRole();

  const [showFilters, setShowFilters] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  // Dialog for advance details
  const [advanceDetailsOpen, setAdvanceDetailsOpen] = useState(false);
  const [selectedAdvanceId, setSelectedAdvanceId] = useState<string | null>(
    null
  );

  const [advances, setAdvances] = useState<Advance[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [currencies, setCurrencies] = useState<Currency[]>([]);

  // Pagination
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);

  // Active tab (status filter)
  const [activeTab, setActiveTab] = useState('all');

  // States for clearing confirmation dialog
  const [clearDialogOpen, setClearDialogOpen] = useState(false);
  const [clearingAdvanceId, setClearingAdvanceId] = useState<string | null>(
    null
  );
  const [clearingLoading, setClearingLoading] = useState(false);

  // States for delete confirmation dialog
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteAdvanceId, setDeleteAdvanceId] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  // Add selection state and payment dialog state
  const [selectedAdvances, setSelectedAdvances] = useState<string[]>([]);
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [selectedAdvanceDetails, setSelectedAdvanceDetails] = useState<
    Advance[]
  >([]);

  // Filters
  const [filters, setFilters] = useState({
    status: 'all',
    supplier: '',
    currency: 'all',
    reference: '',
  });

  // Sorting
  const [sortField, setSortField] = useState<keyof Advance>('payment_date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');

  // Stats
  const [stats, setStats] = useState<any>(null);

  // Add this with the other state variables
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  // Load data
  useEffect(() => {
    loadData();
  }, [filters, sortField, sortDirection, activeTab]);

  // Check URL parameters that might be auto-triggering the payment dialog
  useEffect(() => {
    const payment = searchParams.get('payment');
    if (payment === 'true') {
      // We should be opening the dialog when the parameter is true, not closing it
      // but we need to have some selected advances first, so add a check

      // Only open the dialog if we have posted advances with remaining amounts
      const postedAdvances = advances.filter(
        (adv) => adv.status === 'posted' && adv.remaining_amount > 0
      );

      if (postedAdvances.length > 0) {
        // Set these advances as selected
        setSelectedAdvances(postedAdvances.map((adv) => adv.id));
        // Open the dialog
        setPaymentDialogOpen(true);
      }

      // Replace URL without the payment parameter to prevent reopening on refresh
      const newUrl = window.location.pathname;
      window.history.replaceState({}, '', newUrl);
    }
  }, [searchParams, advances]);

  // Function to fetch advances data
  const fetchAdvances = async () => {
    try {
      // Set the status filter based on active tab
      const currentFilters = {
        ...filters,
        status: activeTab === 'all' ? 'all' : activeTab,
      };

      const [advancesData, currenciesData, statsData] = await Promise.all([
        advancesApi.getAll(currentFilters),
        advancesApi.getCurrencies(),
        advancesApi.getStats(),
      ]);
      setCurrencies(currenciesData);
      setStats(statsData);

      // Sort advances
      const sortedAdvances = [...advancesData].sort((a, b) => {
        const aValue = a[sortField];
        const bValue = b[sortField];
        const direction = sortDirection === 'asc' ? 1 : -1;

        if (typeof aValue === 'string' && typeof bValue === 'string') {
          return aValue.localeCompare(bValue) * direction;
        }
        return ((aValue as number) - (bValue as number)) * direction;
      });

      setAdvances(sortedAdvances);
    } catch (error) {
      console.error('Error loading advances:', error);
      toast.error(t('toast.advances_load_failed'));
    }
  };

  // Define loadData using the fetchAdvances function
  const loadData = async () => {
    setLoading(true);
    await fetchAdvances();
    setLoading(false);
  };

  // Handle clearing an advance
  const handleClearAdvance = (id: string) => {
    setClearingAdvanceId(id);
    setClearDialogOpen(true);
  };

  // Confirm clearing an advance
  const confirmClearAdvance = async () => {
    if (!clearingAdvanceId) return;

    setClearingLoading(true);
    try {
      await advancesApi.markCleared(clearingAdvanceId);
      toast.success(t('toast.advance_cleared'));

      // Refresh list
      await fetchAdvances();
    } catch (error) {
      console.error('Error clearing advance:', error);
      toast.error(t('toast.action_failed', { action: 'clear' }));
    } finally {
      setClearingLoading(false);
      setClearDialogOpen(false);
      setClearingAdvanceId(null);
    }
  };

  // Handle deleting an advance
  const handleDeleteAdvance = (id: string) => {
    setDeleteAdvanceId(id);
    setDeleteDialogOpen(true);
  };

  // Confirm deleting an advance
  const confirmDeleteAdvance = async () => {
    if (!deleteAdvanceId) return;

    setDeleteLoading(true);
    try {
      await advancesApi.delete(deleteAdvanceId);
      toast.success(t('toast.advance_deleted'));

      // Refresh list
      await fetchAdvances();
    } catch (error) {
      console.error('Error deleting advance:', error);
      toast.error(t('toast.action_failed', { action: 'delete' }));
    } finally {
      setDeleteLoading(false);
      setDeleteDialogOpen(false);
      setDeleteAdvanceId(null);
    }
  };

  // Handle filter changes
  const handleFilterChange = (field: string, value: string) => {
    setFilters((prev) => ({ ...prev, [field]: value }));
    setCurrentPage(1); // Reset to first page when filters change
  };

  // Handle sorting
  const handleSort = (field: keyof Advance) => {
    if (field === sortField) {
      setSortDirection(sortDirection === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDirection('desc');
    }
  };

  // Open advance details
  const openAdvanceDetails = (id: string) => {
    router.push(`/advances/${id}`);
  };

  // Handle tab change
  const handleTabChange = (value: string) => {
    setActiveTab(value);
    setCurrentPage(1); // Reset to first page when tab changes
  };

  // Handle page change for pagination
  const handlePageChange = (page: number) => {
    setCurrentPage(page);
  };

  // Calculate advance counts for each status for tabs
  const advanceCounts = useMemo(() => {
    const counts = {
      all: advances.length,
      draft: 0,
      validated: 0,
      approved: 0,
      posted: 0,
      applied: 0,
      cleared: 0,
    };

    advances.forEach((advance) => {
      if (advance.status in counts) {
        counts[advance.status as keyof typeof counts]++;
      }
    });

    return counts;
  }, [advances]);

  // Filter and sort advances
  const filteredAdvances = useMemo(() => {
    // Apply search filter
    return advances.filter((advance) => {
      // Apply text search filter if there's a search term
      if (searchTerm) {
        const matchesSearch =
          advance.reference.toLowerCase().includes(searchTerm.toLowerCase()) ||
          (advance.supplier_details?.legal_name || advance.code_tiers)
            .toLowerCase()
            .includes(searchTerm.toLowerCase());

        if (!matchesSearch) return false;
      }

      // Apply additional filters if set
      if (
        filters.supplier &&
        !(advance.supplier_details?.legal_name || advance.code_tiers)
          .toLowerCase()
          .includes(filters.supplier.toLowerCase())
      ) {
        return false;
      }

      if (
        filters.reference &&
        !advance.reference
          .toLowerCase()
          .includes(filters.reference.toLowerCase())
      ) {
        return false;
      }

      if (
        filters.currency &&
        filters.currency !== 'all' &&
        advance.currency !== filters.currency
      ) {
        return false;
      }

      return true;
    });
  }, [advances, searchTerm, filters]);

  // Calculate paginated data
  const paginatedAdvances = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    const endIndex = startIndex + itemsPerPage;
    return filteredAdvances.slice(startIndex, endIndex);
  }, [filteredAdvances, currentPage, itemsPerPage]);

  // Calculate total pages for pagination
  const totalPages = Math.max(
    1,
    Math.ceil(filteredAdvances.length / itemsPerPage)
  );

  // Handle validating an advance
  const validateAdvance = async (id: string) => {
    setActionLoading(id);
    try {
      await advancesApi.validate(id);
      toast.success(t('toast.advance_validated'));
      // Refresh list
      await fetchAdvances();
    } catch (error) {
      console.error('Error validating advance:', error);
      toast.error(t('toast.action_failed', { action: 'validate' }));
    } finally {
      setActionLoading(null);
    }
  };

  // Handle approving an advance
  const approveAdvance = async (id: string) => {
    setActionLoading(id);
    try {
      await advancesApi.approve(id);
      toast.success(t('toast.advance_approved'));
      // Refresh list
      await fetchAdvances();
    } catch (error) {
      console.error('Error approving advance:', error);
      toast.error(t('toast.action_failed', { action: 'approve' }));
    } finally {
      setActionLoading(null);
    }
  };

  // Handle sending back an advance
  const sendBackAdvance = async (id: string) => {
    setActionLoading(id);
    try {
      await advancesApi.sendBack(id);
      toast.success(t('toast.advance_sent_back'));
      // Refresh list
      await fetchAdvances();
    } catch (error) {
      console.error('Error sending back advance:', error);
      toast.error(t('toast.action_failed', { action: 'send back' }));
    } finally {
      setActionLoading(null);
    }
  };

  // Handle posting an advance
  const postAdvance = async (id: string) => {
    setActionLoading(id);
    try {
      await advancesApi.post(id);
      toast.success(t('toast.advance_posted'));
      // Refresh list
      await fetchAdvances();
    } catch (error) {
      console.error('Error posting advance:', error);
      toast.error(t('toast.action_failed', { action: 'post' }));
    } finally {
      setActionLoading(null);
    }
  };

  // Handle advance selection toggle
  const handleAdvanceSelection = (advanceId: string) => {
    setSelectedAdvances((prev) => {
      if (prev.includes(advanceId)) {
        return prev.filter((id) => id !== advanceId);
      } else {
        return [...prev, advanceId];
      }
    });
  };

  // Create payment for selected advances
  const handleCreatePayment = () => {
    // Filter to get only the selected advances
    const selectedAdvanceDetails = advances.filter(
      (advance) =>
        selectedAdvances.includes(advance.id) &&
        advance.status === 'posted' &&
        advance.remaining_amount > 0
    );

    if (selectedAdvanceDetails.length === 0) {
      toast.error(t('toast.payment_prepare_failed'));
      return;
    }

    setPaymentDialogOpen(true);
  };

  const handlePaymentConfirm = async (paymentData: any[]) => {
    try {
      // Call the API to create payment batches
      const result = await createAdvancePaymentBatch(
        selectedAdvances,
        paymentData
      );

      if (result.status === 'success') {
        toast.success(
          t('toast.payment_batches_created', {
            batches: result.payment_batch_ids.length,
            advances: selectedAdvances.length,
          })
        );

        // Clear selection and refresh the advances
        setSelectedAdvances([]);
        fetchAdvances();
      } else {
        toast.error(t('toast.payment_create_failed'));
      }
    } catch (error) {
      console.error('Error creating payment batch:', error);
      toast.error(t('toast.payment_create_failed'));
    }
  };

  // Update the return statement to include selection checkboxes and payment button
  const canCreatePayment =
    selectedAdvances.length > 0 &&
    advances.some(
      (adv) =>
        selectedAdvances.includes(adv.id) &&
        adv.status === 'posted' &&
        adv.remaining_amount > 0
    );

  return (
    <div className="container mx-auto py-8">
      {/* Top filter bar */}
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
            size="sm">
            {showFilters ? t('list.hide_filters') : t('list.show_filters')}
          </Button>

          {canCreateAdvance && (
            <Button
              onClick={() => router.push('/advances/new')}
              size="sm">
              <Plus className="mr-2 h-4 w-4" />
              {t('list.new_advance')}
            </Button>
          )}
        </div>
      </div>

      {/* Filters */}
      {showFilters && (
        <Card>
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <Select
                  value={filters.supplier}
                  onValueChange={(value) =>
                    handleFilterChange('supplier', value)
                  }>
                  <SelectTrigger>
                    <SelectValue
                      placeholder={t('list.filters.supplier_placeholder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="">
                      {t('list.filters.all_suppliers')}
                    </SelectItem>
                    {/* Add supplier options here */}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Select
                  value={filters.currency}
                  onValueChange={(value) =>
                    handleFilterChange('currency', value)
                  }>
                  <SelectTrigger>
                    <SelectValue
                      placeholder={t('list.filters.currency_placeholder')}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">
                      {t('list.filters.all_currencies')}
                    </SelectItem>
                    {currencies.map((currency) => (
                      <SelectItem
                        key={currency.code}
                        value={currency.code}>
                        {currency.code} - {currency.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Input
                  placeholder={t('list.filters.reference_placeholder')}
                  value={filters.reference}
                  onChange={(e) =>
                    handleFilterChange('reference', e.target.value)
                  }
                />
              </div>
              <div>
                <Button
                  variant="outline"
                  onClick={() => {
                    setFilters({
                      status: 'all',
                      supplier: '',
                      currency: 'all',
                      reference: '',
                    });
                    setSearchTerm('');
                  }}
                  className="text-xs mr-2">
                  {t('list.filters.clear')}
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Advances Table */}
      <Card className="border shadow-sm overflow-hidden">
        <CardHeader>
          <CardTitle>{t('list.title')}</CardTitle>
          <CardDescription>{t('list.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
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
                        ({advanceCounts.all})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="draft"
                      className="flex items-center">
                      <FileText className="h-4 w-4 mr-2" />
                      {t('list.tabs.draft')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({advanceCounts.draft})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="validated"
                      className="flex items-center">
                      <CheckCircle className="h-4 w-4 mr-2" />
                      {t('list.tabs.validated')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({advanceCounts.validated})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="approved"
                      className="flex items-center">
                      <CheckCircle className="h-4 w-4 mr-2" />
                      {t('list.tabs.approved')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({advanceCounts.approved})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="posted"
                      className="flex items-center">
                      <FileOutput className="h-4 w-4 mr-2" />
                      {t('list.tabs.posted')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({advanceCounts.posted})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="applied"
                      className="flex items-center">
                      <FileText className="h-4 w-4 mr-2" />
                      {t('list.tabs.applied')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({advanceCounts.applied})
                      </span>
                    </TabsTrigger>
                    <TabsTrigger
                      value="cleared"
                      className="flex items-center">
                      <FileOutput className="h-4 w-4 mr-2" />
                      {t('list.tabs.cleared')}{' '}
                      <span className="ml-1 text-xs font-normal opacity-70">
                        ({advanceCounts.cleared})
                      </span>
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>

              {/* Add create payment button when advances are selected */}
              {canCreatePayment && (
                <Button
                  onClick={handleCreatePayment}
                  size="sm"
                  className="ml-auto">
                  <FileOutput className="mr-2 h-4 w-4" />
                  {t('list.create_payment', { count: selectedAdvances.length })}
                </Button>
              )}
            </div>

            {loading ? (
              <TableLoader />
            ) : filteredAdvances.length > 0 ? (
              <>
                <div className="rounded-lg border overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="w-10">
                          {t('list.select')}
                        </TableHead>
                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('reference')}>
                          {t('list.reference')}
                          {sortField === 'reference' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>
                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('code_tiers')}>
                          {t('list.supplier')}
                          {sortField === 'code_tiers' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>
                        <TableHead
                          className="cursor-pointer hover:bg-muted/80"
                          onClick={() => handleSort('payment_date')}>
                          {t('list.payment_date')}
                          {sortField === 'payment_date' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>
                        <TableHead
                          className="cursor-pointer hover:bg-muted/80 text-right"
                          onClick={() => handleSort('amount')}>
                          {t('list.amount')}
                          {sortField === 'amount' && (
                            <span className="ml-1">
                              {sortDirection === 'asc' ? '▲' : '▼'}
                            </span>
                          )}
                        </TableHead>
                        <TableHead
                          className="cursor-pointer hover:bg-muted/80 text-right"
                          onClick={() => handleSort('remaining_amount')}>
                          {t('list.remaining')}
                          {sortField === 'remaining_amount' && (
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
                          {sortField === 'status' && (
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
                      {paginatedAdvances.map((advance) => (
                        <TableRow
                          key={advance.id}
                          className="hover:bg-muted/30">
                          <TableCell>
                            {advance.status === 'posted' &&
                              advance.remaining_amount > 0 && (
                                <input
                                  type="checkbox"
                                  checked={selectedAdvances.includes(
                                    advance.id
                                  )}
                                  onChange={() =>
                                    handleAdvanceSelection(advance.id)
                                  }
                                  className="h-4 w-4 rounded border-gray-300"
                                />
                              )}
                          </TableCell>
                          <TableCell className="font-medium">
                            <Link
                              href={`/advances/${advance.id}`}
                              className="hover:underline">
                              {advance.reference}
                            </Link>
                          </TableCell>
                          <TableCell>
                            {advance.supplier_details?.legal_name ||
                              advance.code_tiers}
                          </TableCell>
                          <TableCell>
                            {formatDate(advance.payment_date)}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatAmount(advance.amount, {
                              currency: advance.currency,
                            })}
                          </TableCell>
                          <TableCell className="text-right">
                            {formatAmount(advance.remaining_amount, {
                              currency: advance.currency,
                            })}
                          </TableCell>
                          <TableCell>
                            <AdvanceProgress status={advance.status} />
                          </TableCell>
                          <TableCell>
                            <StatusBadge status={advance.status} />
                          </TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  variant="ghost"
                                  className="h-8 w-8 p-0">
                                  <span className="sr-only">
                                    {t('list.open_menu')}
                                  </span>
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() =>
                                    openAdvanceDetails(advance.id)
                                  }>
                                  <FileText className="mr-2 h-4 w-4" />
                                  {t('list.view_details')}
                                </DropdownMenuItem>

                                {/* Draft state actions */}
                                {advance.status === 'draft' &&
                                  (isAccountant || isAdmin) && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        validateAdvance(advance.id)
                                      }
                                      disabled={actionLoading === advance.id}>
                                      {actionLoading === advance.id ? (
                                        <>
                                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                          {t('list.action.validating')}
                                        </>
                                      ) : (
                                        <>
                                          <CheckCircle className="mr-2 h-4 w-4" />
                                          {t('list.action.validate')}
                                        </>
                                      )}
                                    </DropdownMenuItem>
                                  )}

                                {advance.status === 'draft' &&
                                  (isAdmin || isTreasury || canCreateAdvance) && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleDeleteAdvance(advance.id)
                                      }
                                      className="text-destructive hover:text-destructive">
                                      <Trash2 className="mr-2 h-4 w-4" />
                                      {t('list.action.delete')}
                                    </DropdownMenuItem>
                                  )}

                                {/* Validated state actions */}
                                {advance.status === 'validated' &&
                                  (isManager || isAdmin) && (
                                    <DropdownMenuItem
                                      onClick={() => approveAdvance(advance.id)}
                                      disabled={actionLoading === advance.id}>
                                      {actionLoading === advance.id ? (
                                        <>
                                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                          {t('list.action.approving')}
                                        </>
                                      ) : (
                                        <>
                                          <CheckCircle className="mr-2 h-4 w-4" />
                                          {t('list.action.approve')}
                                        </>
                                      )}
                                    </DropdownMenuItem>
                                  )}

                                {advance.status === 'validated' &&
                                  (isAccountant || isAdmin) && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        sendBackAdvance(advance.id)
                                      }
                                      disabled={actionLoading === advance.id}>
                                      {actionLoading === advance.id ? (
                                        <>
                                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                          {t('list.action.sending_back')}
                                        </>
                                      ) : (
                                        <>
                                          <ArrowLeft className="mr-2 h-4 w-4" />
                                          {t('list.action.send_back')}
                                        </>
                                      )}
                                    </DropdownMenuItem>
                                  )}

                                {/* Approved state actions */}
                                {advance.status === 'approved' &&
                                  (isAccountant || isAdmin) && (
                                    <DropdownMenuItem
                                      onClick={() => postAdvance(advance.id)}
                                      disabled={actionLoading === advance.id}>
                                      {actionLoading === advance.id ? (
                                        <>
                                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                                          {t('list.action.posting')}
                                        </>
                                      ) : (
                                        <>
                                          <FileOutput className="mr-2 h-4 w-4" />
                                          {t('list.action.post')}
                                        </>
                                      )}
                                    </DropdownMenuItem>
                                  )}

                                {/* Posted state actions */}
                                {advance.status === 'posted' && (
                                  <DropdownMenuItem
                                    onClick={() =>
                                      router.push(
                                        `/advances/${advance.id}/apply`
                                      )
                                    }>
                                    <FileSpreadsheet className="mr-2 h-4 w-4" />
                                    {t('list.action.apply')}
                                  </DropdownMenuItem>
                                )}

                                {/* Mark as cleared for applied advances only */}
                                {advance.status === 'applied' &&
                                  (isTreasury || isAdmin) && (
                                    <DropdownMenuItem
                                      onClick={() =>
                                        handleClearAdvance(advance.id)
                                      }>
                                      <CheckCircle className="mr-2 h-4 w-4" />
                                      {t('list.action.mark_cleared')}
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

                {/* Pagination */}
                {totalPages > 1 && (
                  <Pagination className="mt-4">
                    <PaginationContent>
                      <PaginationItem>
                        <PaginationPrevious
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

                      {Array.from({ length: totalPages }, (_, i) => i + 1).map(
                        (page) => (
                          <PaginationItem key={page}>
                            <PaginationLink
                              onClick={() => handlePageChange(page)}
                              isActive={currentPage === page}>
                              {page}
                            </PaginationLink>
                          </PaginationItem>
                        )
                      )}

                      <PaginationItem>
                        <PaginationNext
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
                )}
              </>
            ) : (
              <div className="py-12 text-center text-muted-foreground">
                <p>{t('list.no_advances')}</p>
                {canCreateAdvance && (
                  <Button
                    variant="outline"
                    onClick={() => router.push('/advances/new')}
                    className="mt-4">
                    <Plus className="mr-2 h-4 w-4" />
                    {t('list.create_new')}
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Clear Advance Confirmation Dialog */}
      <ClearAdvanceDialog
        isOpen={clearDialogOpen}
        onOpenChange={setClearDialogOpen}
        onConfirm={confirmClearAdvance}
        isLoading={clearingLoading}
      />

      {/* Delete Advance Confirmation Dialog */}
      <DeleteAdvanceDialog
        isOpen={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        onConfirm={confirmDeleteAdvance}
        isLoading={deleteLoading}
      />

      {/* Payment Creation Dialog */}
      <PaymentDialog
        open={paymentDialogOpen}
        onClose={() => setPaymentDialogOpen(false)}
        selectedAdvances={advances.filter((adv) =>
          selectedAdvances.includes(adv.id)
        )}
        onConfirm={handlePaymentConfirm}
      />
    </div>
  );
}
