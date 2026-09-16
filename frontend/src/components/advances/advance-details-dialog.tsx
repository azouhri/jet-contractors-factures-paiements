'use client';
import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

// Custom hooks
import { useRole } from '@/hooks/useRole';

// UI Components
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Loader } from '@/components/ui/loader';
import {
  FileSpreadsheet,
  CheckCircle,
  X,
  FileOutput,
  XCircle,
  RefreshCw,
} from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

// Utilities
import { formatAmount, formatDate } from '@/lib/utils';
import { useRouter } from 'next/navigation';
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

  delete: async (id: string): Promise<void> => {
    return fetchApi(`/invoicing/advances/${id}/`, {
      method: 'DELETE',
    });
  },
};

interface AdvanceDetailsDialogProps {
  advanceId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function AdvanceDetailsDialog({
  advanceId,
  open,
  onOpenChange,
  onSuccess,
}: AdvanceDetailsDialogProps) {
  const { t } = useTranslation('advances');
  const router = useRouter();
  const { isTreasury, isAdmin, isAccountant, isManager } = useRole();
  const [advance, setAdvance] = useState<Advance | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<boolean>(false);
  const [currentAction, setCurrentAction] = useState<string>('');

  // Delete confirmation dialog state
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [isClearDialogOpen, setIsClearDialogOpen] = useState<boolean>(false);
  const [isActionDialogOpen, setIsActionDialogOpen] = useState<boolean>(false);

  const loadAdvance = async () => {
    if (!advanceId) return;

    setLoading(true);
    try {
      const data = await advancesApi.getById(advanceId);
      setAdvance(data);
    } catch (error) {
      console.error('Error loading advance:', error);
      toast.error(t('toast.load_details_failed'));
      onOpenChange(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && advanceId) {
      loadAdvance();
    } else {
      setAdvance(null);
    }
  }, [open, advanceId]);

  const handleAction = (action: string) => {
    setCurrentAction(action);
    setIsActionDialogOpen(true);
  };

  const handleConfirmAction = async () => {
    if (!advanceId) return;

    setActionLoading(true);
    setIsActionDialogOpen(false);

    try {
      switch (currentAction) {
        case 'validate':
          await advancesApi.validate(advanceId);
          toast.success(t('toast.advance_validated'));
          break;
        case 'approve':
          await advancesApi.approve(advanceId);
          toast.success(t('toast.advance_approved'));
          break;
        case 'send_back':
          await advancesApi.sendBack(advanceId);
          toast.success(t('toast.advance_sent_back'));
          break;
        case 'post':
          await advancesApi.post(advanceId);
          toast.success(t('toast.advance_posted'));
          break;
        case 'clear':
          await advancesApi.markCleared(advanceId);
          toast.success(t('toast.advance_cleared'));
          break;
        default:
          break;
      }
      loadAdvance();
      onSuccess?.();
    } catch (error) {
      console.error(`Error performing action ${currentAction}:`, error);
      toast.error(
        t('toast.action_failed', {
          action: getActionLabel(currentAction).label,
        })
      );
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
          label: t('list.action.validate'),
          description: t('detail.confirm_dialog.validate.description'),
        };
      case 'approve':
        return {
          label: t('list.action.approve'),
          description: t('detail.confirm_dialog.approve.description'),
        };
      case 'send_back':
        return {
          label: t('list.action.send_back'),
          description: t('detail.confirm_dialog.send_back.description'),
        };
      case 'post':
        return {
          label: t('list.action.post'),
          description: t('detail.confirm_dialog.post.description'),
        };
      case 'clear':
        return {
          label: t('details_dialog.actions.clear'),
          description: t('detail.confirm_dialog.mark_cleared.description'),
        };
      default:
        return { label: '', description: '' };
    }
  };

  const handleDelete = async () => {
    if (!advanceId) return;

    try {
      await advancesApi.delete(advanceId);
      toast.success(t('toast.advance_deleted'));
      setIsDeleteDialogOpen(false);
      onOpenChange(false);
      onSuccess?.();
    } catch (error) {
      console.error('Error deleting advance:', error);
      toast.error(t('toast.delete_failed'));
    }
  };

  const handleApplyToInvoice = () => {
    if (!advanceId) return;
    router.push(`/advances/${advanceId}/apply`);
    onOpenChange(false);
  };

  const handleCreatePayment = () => {
    if (!advanceId) return;
    router.push(`/payments/new?advance_id=${advanceId}`);
    onOpenChange(false);
  };

  const handleMarkCleared = async () => {
    if (!advanceId) return;

    try {
      await advancesApi.markCleared(advanceId);
      toast.success(t('toast.advance_cleared'));
      setIsClearDialogOpen(false);
      onSuccess?.();
      loadAdvance();
    } catch (error) {
      console.error('Error marking advance as cleared:', error);
      toast.error(t('toast.clear_failed'));
    }
  };

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto p-0">
          <DialogHeader className="px-6 pt-6 pb-2">
            <div className="flex items-center justify-between">
              <div>
                {advance && (
                  <div className="flex items-center gap-2">
                    <DialogTitle className="text-xl">
                      {t('details_dialog.title', { reference: advance.reference })}
                    </DialogTitle>
                    <Badge
                      variant={
                        advance.status === 'open' ? 'outline' : 'secondary'
                      }>
                      {advance.status_display || advance.status}
                    </Badge>
                  </div>
                )}
                {advance && (
                  <p className="text-sm text-muted-foreground mt-1">
                    {t('details_dialog.supplier')}{' '}
                    {advance.supplier_details?.legal_name || advance.code_tiers}
                  </p>
                )}
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onOpenChange(false)}
                className="h-8 w-8">
                <X className="h-4 w-4" />
              </Button>
            </div>
          </DialogHeader>

          {loading ? (
            <div className="py-8 flex justify-center">
              <Loader />
            </div>
          ) : !advance ? (
            <div className="py-8 text-center">
              <p className="text-muted-foreground">
                {t('details_dialog.not_loaded')}
              </p>
            </div>
          ) : (
            <>
              <div className="px-6 pt-2">
                <div className="grid grid-cols-3 gap-4 my-4">
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">
                      {t('list.amount')}
                    </p>
                    <p className="text-lg font-semibold">
                      {formatAmount(advance.amount, {
                        currency: advance.currency,
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">
                      {t('list.remaining')}
                    </p>
                    <p className="text-lg font-semibold">
                      {formatAmount(advance.remaining_amount, {
                        currency: advance.currency,
                      })}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">
                      {t('list.payment_date')}
                    </p>
                    <p className="text-lg font-semibold">
                      {formatDate(advance.payment_date)}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-4 my-4">
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">
                      {t('details_dialog.exchange_rate')}
                    </p>
                    <p>{advance.fx_rate}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">
                      {t('detail.sections.details.created_by')}
                    </p>
                    <p className="truncate">{advance.created_by_name || '—'}</p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">
                      {t('detail.sections.details.created_at')}
                    </p>
                    <p>{formatDate(advance.created_at)}</p>
                  </div>
                </div>

                {advance.notes && (
                  <div className="my-4">
                    <p className="text-sm text-muted-foreground mb-1">
                      {t('application.notes')}
                    </p>
                    <p className="whitespace-pre-wrap text-sm">
                      {advance.notes}
                    </p>
                  </div>
                )}

                {advance.payment_applications &&
                  advance.payment_applications.length > 0 && (
                    <div className="my-4">
                      <p className="text-sm font-medium mb-2">
                        {t('details_dialog.applications')}
                      </p>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t('details_dialog.invoice')}</TableHead>
                            <TableHead>{t('list.payment_date')}</TableHead>
                            <TableHead className="text-right">
                              {t('detail.sections.amount.applied_amount')}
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
                              <TableCell>
                                {formatDate(app.payment_date)}
                              </TableCell>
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
                  )}
              </div>

              <div className="px-6 py-4 border-t flex flex-wrap gap-2 justify-between">
                <div className="flex gap-2">
                  {/* Action buttons based on status and role */}
                  {/* Validate draft advances */}
                  {(isAccountant || isAdmin) && advance.status === 'draft' && (
                    <Button
                      variant="outline"
                      onClick={() => handleAction('validate')}
                      disabled={actionLoading}>
                      <CheckCircle className="h-4 w-4 mr-2" />
                      {t('list.action.validate')}
                    </Button>
                  )}

                  {/* Send back validated advances */}
                  {(isAccountant || isAdmin) &&
                    advance.status === 'validated' && (
                      <Button
                        variant="outline"
                        onClick={() => handleAction('send_back')}
                        disabled={actionLoading}>
                        <XCircle className="h-4 w-4 mr-2" />
                        {t('list.action.send_back')}
                      </Button>
                    )}

                  {/* Approve validated advances */}
                  {(isManager || isAdmin) && advance.status === 'validated' && (
                    <Button
                      variant="outline"
                      onClick={() => handleAction('approve')}
                      disabled={actionLoading}>
                      <CheckCircle className="h-4 w-4 mr-2" />
                      {t('list.action.approve')}
                    </Button>
                  )}

                  {/* Post approved advances */}
                  {(isAccountant || isAdmin) &&
                    advance.status === 'approved' && (
                      <Button
                        variant="outline"
                        onClick={() => handleAction('post')}
                        disabled={actionLoading}>
                        <FileOutput className="h-4 w-4 mr-2" />
                        {t('list.action.post')}
                      </Button>
                    )}

                  {/* Apply posted advances to invoices */}
                  {advance.status === 'posted' &&
                    advance.remaining_amount > 0 && (
                      <Button
                        variant="default"
                        className="bg-gray-900 text-white hover:bg-gray-800"
                        onClick={handleApplyToInvoice}>
                        <FileSpreadsheet className="mr-2 h-4 w-4" />
                        {t('list.action.apply')}
                      </Button>
                    )}

                  {/* Mark as cleared for applied advances only (not posted) */}
                  {(isTreasury || isAdmin) && advance.status === 'applied' && (
                    <Button
                      variant="outline"
                      onClick={() => handleAction('clear')}
                      disabled={actionLoading}>
                      <CheckCircle className="mr-2 h-4 w-4" />
                      {t('list.action.mark_cleared')}
                    </Button>
                  )}

                  {/* Create payment */}
                  {advance.status === 'draft' &&
                    advance.remaining_amount > 0 && (
                      <Button
                        variant="outline"
                        onClick={handleCreatePayment}>
                        {t('details_dialog.create_payment')}
                      </Button>
                    )}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete confirmation dialog */}
      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('details_dialog.delete_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('details_dialog.delete_description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialogs.delete.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              className="bg-primary text-primary-foreground hover:bg-primary/90">
              {t('dialogs.delete.confirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Mark as cleared confirmation dialog */}
      <AlertDialog
        open={isClearDialogOpen}
        onOpenChange={setIsClearDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('details_dialog.clear_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('details_dialog.clear_description')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('dialogs.clear.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleMarkCleared}
              className="bg-primary text-primary-foreground">
              {t('list.action.mark_cleared')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Action confirmation dialog */}
      <AlertDialog
        open={isActionDialogOpen}
        onOpenChange={setIsActionDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t('details_dialog.action_title', {
                action: getActionLabel(currentAction).label,
              })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {getActionLabel(currentAction).description}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('detail.confirm_dialog.cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmAction}
              className="bg-primary text-primary-foreground">
              {actionLoading ? (
                <>
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  {t('detail.confirm_dialog.processing')}
                </>
              ) : (
                getActionLabel(currentAction).label
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
