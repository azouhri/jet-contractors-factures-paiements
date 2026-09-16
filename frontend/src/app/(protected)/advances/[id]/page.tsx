'use client';
import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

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
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { PageLoader } from '@/components/ui/loader';
import {
  ArrowLeft,
  FileSpreadsheet,
  CheckCircle,
  XCircle,
  FileOutput,
  RefreshCw,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

// Utilities
import { formatAmount } from '@/lib/utils';
import { formatDate } from '@/lib/utils';
import { API_BASE } from '@/lib/config';

// Define interfaces
interface Advance {
  id: string;
  code_tiers: string;
  supplier_details?: {
    code: string;
    legal_name: string;
  };
  currency: string;
  currency_details?: any;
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
  payment_applications?: Array<{
    id: string;
    invoice_number: string;
    payment_date: string;
    amount_applied: number;
    batch_id: string;
  }>;
}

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

// Advance API functions
const advancesApi = {
  getById: async (id: string): Promise<Advance> => {
    return fetchApi(`/invoicing/advances/${id}/`);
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

  validate: async (id: string): Promise<void> => {
    return fetchApi(`/invoicing/advances/${id}/validate/`, {
      method: 'POST',
    });
  },

  approve: async (id: string): Promise<void> => {
    return fetchApi(`/invoicing/advances/${id}/approve/`, {
      method: 'POST',
    });
  },

  sendBack: async (id: string): Promise<void> => {
    return fetchApi(`/invoicing/advances/${id}/send_back/`, {
      method: 'POST',
    });
  },

  post: async (id: string): Promise<void> => {
    return fetchApi(`/invoicing/advances/${id}/post/`, {
      method: 'POST',
    });
  },
};

// Custom hook for role permissions
import { useRole } from '@/hooks/useRole';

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
    { id: 'draft', label: t('steps.draft') },
    { id: 'validated', label: t('steps.validated') },
    { id: 'approved', label: t('steps.approved') },
    { id: 'posted', label: t('steps.posted') },
    { id: 'applied', label: t('steps.applied') },
    { id: 'cleared', label: t('steps.cleared') },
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

export default function AdvanceDetailPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const { t } = useTranslation('advances');
  const router = useRouter();
  const { isTreasury, isAdmin, isAccountant, isManager } = useRole();
  const [advance, setAdvance] = useState<Advance | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [confirmDialogOpen, setConfirmDialogOpen] = useState<boolean>(false);
  const [currentAction, setCurrentAction] = useState<string>('');

  // Fetch advance data
  useEffect(() => {
    const fetchAdvance = async () => {
      if (!id) return;

      setLoading(true);
      try {
        const data = await advancesApi.getById(id);
        setAdvance(data);
      } catch (error) {
        toast.error(t('detail.not_found'));
        console.error('Error loading advance:', error);
        router.push('/advances');
      } finally {
        setLoading(false);
      }
    };

    fetchAdvance();
  }, [id, router, t]);

  // Handle advance actions
  const handleAction = (action: string) => {
    setCurrentAction(action);
    setConfirmDialogOpen(true);
  };

  const confirmAction = async () => {
    setActionLoading(true);
    setConfirmDialogOpen(false);

    try {
      if (!advance) return;

      switch (currentAction) {
        case 'validate':
          await advancesApi.validate(advance.id);
          toast.success(t('toast.advance_validated'));
          break;
        case 'approve':
          await advancesApi.approve(advance.id);
          toast.success(t('toast.advance_approved'));
          break;
        case 'send_back':
          await advancesApi.sendBack(advance.id);
          toast.success(t('toast.advance_sent_back'));
          break;
        case 'post':
          await advancesApi.post(advance.id);
          toast.success(t('toast.advance_posted'));
          break;
        case 'clear':
          await advancesApi.markCleared(advance.id);
          toast.success(t('toast.advance_cleared'));
          break;
        default:
          break;
      }

      // Refresh advance data
      const updatedAdvance = await advancesApi.getById(advance.id);
      setAdvance(updatedAdvance);
    } catch (error) {
      toast.error(t('toast.action_failed', { action: currentAction }));
      console.error(`Error performing action ${currentAction}:`, error);
    } finally {
      setActionLoading(false);
      setCurrentAction('');
    }
  };

  // Get action button label and description
  const getActionLabel = (action: string) => {
    switch (action) {
      case 'validate':
        return {
          label: t('detail.sections.actions.validate'),
          description: t('detail.confirm_dialog.validate.description'),
        };
      case 'approve':
        return {
          label: t('detail.sections.actions.approve'),
          description: t('detail.confirm_dialog.approve.description'),
        };
      case 'send_back':
        return {
          label: t('detail.sections.actions.send_back'),
          description: t('detail.confirm_dialog.send_back.description'),
        };
      case 'post':
        return {
          label: t('detail.sections.actions.post'),
          description: t('detail.confirm_dialog.post.description'),
        };
      case 'clear':
        return {
          label: t('detail.sections.actions.mark_cleared'),
          description: t('detail.confirm_dialog.mark_cleared.description'),
        };
      default:
        return { label: '', description: '' };
    }
  };

  if (loading) {
    return <PageLoader />;
  }

  if (!advance) {
    return (
      <div className="container py-6">
        <div className="flex items-center mb-6">
          <Button
            variant="ghost"
            onClick={() => router.back()}
            className="mr-4">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('detail.back')}
          </Button>
          <h1 className="text-3xl font-bold">{t('detail.not_found')}</h1>
        </div>
        <Card>
          <CardContent className="py-12">
            <p className="text-center text-muted-foreground">
              {t('detail.not_found_message')}
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="container py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <Button
            variant="ghost"
            onClick={() => router.back()}
            className="mr-4">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('detail.back')}
          </Button>
        </div>
        <div className="flex gap-2">
          {advance.status === 'posted' && advance.remaining_amount > 0 && (
            <Button
              onClick={() => router.push(`/advances/${id}/apply`)}
              className="bg-primary text-primary-foreground">
              <FileSpreadsheet className="mr-2 h-4 w-4" />
              {t('detail.sections.actions.apply_to_invoice')}
            </Button>
          )}
          {(isTreasury || isAdmin) && advance.status === 'applied' && (
            <Button
              variant="secondary"
              onClick={() => handleAction('clear')}>
              <CheckCircle className="mr-2 h-4 w-4" />
              {t('detail.sections.actions.mark_cleared')}
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            <div className="flex items-center">
              <span>
                {t('detail.advance')} {advance.reference}
              </span>
              <span className="ml-4">
                <StatusBadge status={advance.status} />
              </span>
            </div>
          </CardTitle>
          <CardDescription>
            {t('detail.sections.details.supplier')}:{' '}
            {advance.supplier_details?.legal_name || advance.code_tiers}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">
                {t('detail.sections.amount.amount')}
              </p>
              <p className="text-xl font-semibold">
                {formatAmount(advance.amount, { currency: advance.currency })}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                {t('detail.sections.amount.remaining_amount')}
              </p>
              <p className="text-xl font-semibold">
                {formatAmount(advance.remaining_amount, {
                  currency: advance.currency,
                })}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                {t('detail.sections.details.payment_date')}
              </p>
              <p className="text-xl font-semibold">
                {formatDate(advance.payment_date)}
              </p>
            </div>
          </div>

          <Separator />

          {advance.payment_applications &&
            advance.payment_applications.length > 0 && (
              <>
                <Separator />
                <div>
                  <h3 className="text-lg font-semibold mb-2">
                    {t('detail.sections.applications.title')}
                  </h3>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>
                          {t('detail.sections.applications.invoice_number')}
                        </TableHead>
                        <TableHead>
                          {t('detail.sections.applications.application_date')}
                        </TableHead>
                        <TableHead className="text-right">
                          {t('detail.sections.applications.amount')}
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {advance.payment_applications.map((app) => (
                        <TableRow key={app.id}>
                          <TableCell>
                            <a
                              href={`/invoices/${app.id}`}
                              className="text-primary hover:underline">
                              {app.invoice_number}
                            </a>
                          </TableCell>
                          <TableCell>{formatDate(app.payment_date)}</TableCell>
                          <TableCell className="text-right">
                            {formatAmount(app.amount_applied, {
                              currency: advance.currency,
                            })}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('detail.sections.actions.title')}</CardTitle>
          <CardDescription>
            {t('detail.sections.actions.description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4">
            {/* Validate advance - accountant or admin can validate draft advances */}
            {(isAccountant || isAdmin) && advance.status === 'draft' && (
              <Button
                variant="outline"
                onClick={() => handleAction('validate')}
                disabled={actionLoading}>
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.validate')}
              </Button>
            )}

            {/* Send back to draft - accountant or admin can send validated advances back to draft */}
            {(isAccountant || isAdmin) && advance.status === 'validated' && (
              <Button
                variant="outline"
                onClick={() => handleAction('send_back')}
                disabled={actionLoading}>
                <XCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.send_back')}
              </Button>
            )}

            {/* Approve advance - manager or admin can approve validated advances */}
            {(isManager || isAdmin) && advance.status === 'validated' && (
              <Button
                variant="outline"
                onClick={() => handleAction('approve')}
                disabled={actionLoading}>
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.approve')}
              </Button>
            )}

            {/* Post advance - accountant or admin can post approved advances */}
            {(isAccountant || isAdmin) && advance.status === 'approved' && (
              <Button
                variant="outline"
                onClick={() => handleAction('post')}
                disabled={actionLoading}>
                <FileOutput className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.post')}
              </Button>
            )}

            {/* Mark as cleared - treasury or admin can mark applied advances as cleared (not posted) */}
            {(isTreasury || isAdmin) && advance.status === 'applied' && (
              <Button
                variant="outline"
                onClick={() => handleAction('clear')}
                disabled={actionLoading}>
                <CheckCircle className="h-4 w-4 mr-2" />
                {t('detail.sections.actions.mark_cleared')}
              </Button>
            )}

            {/* If no actions available */}
            {((advance.status === 'draft' && !isAccountant && !isAdmin) ||
              (advance.status === 'validated' &&
                !isAccountant &&
                !isManager &&
                !isAdmin) ||
              (advance.status === 'approved' && !isAccountant && !isAdmin) ||
              ((advance.status === 'posted' || advance.status === 'applied') &&
                !isTreasury &&
                !isAdmin) ||
              advance.status === 'cleared') && (
              <Alert>
                <AlertTitle>
                  {t('detail.sections.actions.no_actions')}
                </AlertTitle>
                <AlertDescription>
                  {advance.status === 'cleared'
                    ? t('detail.sections.actions.cleared_message')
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
              {getActionLabel(currentAction).label} {t('detail.advance')}
            </DialogTitle>
            <DialogDescription>
              {getActionLabel(currentAction).description}
            </DialogDescription>
            <p className="text-muted-foreground text-sm mt-2 font-medium">
              {t('detail.confirm_dialog.cannot_undo')}
            </p>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmDialogOpen(false)}>
              {t('detail.confirm_dialog.cancel')}
            </Button>
            <Button
              onClick={confirmAction}
              disabled={actionLoading}>
              {actionLoading ? (
                <>
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  {t('detail.confirm_dialog.processing')}
                </>
              ) : (
                getActionLabel(currentAction).label
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
