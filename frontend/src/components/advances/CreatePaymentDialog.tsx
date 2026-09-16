import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import { useTranslation } from 'react-i18next';
import { formatAmount } from '@/lib/utils';

export interface Advance {
  id: string;
  reference: string;
  code_tiers: string;
  supplier_details?: {
    code: string;
    legal_name: string;
  };
  currency: string;
  currency_details?: any;
  amount: number;
  remaining_amount: number;
  payment_date: string;
  status: string;
}

export interface PaymentData {
  advance_id: string;
  amount_applied: number;
}

export interface CreatePaymentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  advances: Advance[];
  onConfirm: (paymentData: PaymentData[]) => Promise<void>;
  isLoading: boolean;
}

export function CreatePaymentDialog({
  isOpen,
  onClose,
  advances,
  onConfirm,
  isLoading,
}: CreatePaymentDialogProps) {
  const { t } = useTranslation('advances');
  const [paymentData, setPaymentData] = useState<PaymentData[]>(() =>
    advances.map((advance) => ({
      advance_id: advance.id,
      amount_applied: advance.remaining_amount,
    }))
  );

  // Update payment data when advances change
  useEffect(() => {
    setPaymentData(
      advances.map((advance) => ({
        advance_id: advance.id,
        amount_applied: advance.remaining_amount,
      }))
    );
  }, [advances]);

  // Group advances by currency and supplier
  const advanceGroups = advances.reduce((groups, advance) => {
    const key = `${advance.currency}_${advance.code_tiers}`;
    if (!groups[key]) {
      groups[key] = {
        currency: advance.currency,
        currency_symbol: advance.currency_details?.symbol || '',
        code_tiers: advance.code_tiers,
        supplier_name:
          advance.supplier_details?.legal_name || advance.code_tiers,
        advances: [],
      };
    }
    groups[key].advances.push(advance);
    return groups;
  }, {} as Record<string, { currency: string; currency_symbol: string; code_tiers: string; supplier_name: string; advances: Advance[] }>);

  // Get totals by group
  const getTotalsByGroup = () => {
    const totals: Record<string, { total: number }> = {};

    // Initialize totals for each group
    Object.keys(advanceGroups).forEach((key) => {
      totals[key] = { total: 0 };
    });

    // Calculate totals
    advances.forEach((advance) => {
      const key = `${advance.currency}_${advance.code_tiers}`;
      const payment = paymentData.find((p) => p.advance_id === advance.id);
      if (payment) {
        totals[key].total += payment.amount_applied;
      }
    });

    return totals;
  };

  const handleSubmit = async () => {
    await onConfirm(paymentData);
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('payment_dialog.title')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {Object.keys(advanceGroups).map((groupKey) => {
            const group = advanceGroups[groupKey];
            const totals = getTotalsByGroup()[groupKey];

            return (
              <div
                key={groupKey}
                className="space-y-4">
                <h3 className="text-lg font-medium">
                  {t('payment_dialog.supplier')}: {group.supplier_name} -{' '}
                  {group.currency}
                </h3>

                {group.advances.map((advance) => {
                  return (
                    <div
                      key={advance.id}
                      className="border rounded-md p-4">
                      <div className="flex justify-between mb-3">
                        <h4 className="font-medium">
                          {t('payment_dialog.reference')}: {advance.reference}
                        </h4>
                        <span className="text-sm text-muted-foreground">
                          {t('payment_dialog.status')}: {advance.status}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-sm font-medium">
                            {t('payment_dialog.amount')}
                          </p>
                          <p>
                            {formatAmount(advance.amount, {
                              currency: advance.currency,
                            })}
                          </p>
                        </div>
                        <div>
                          <p className="text-sm font-medium">
                            {t('payment_dialog.remaining')}
                          </p>
                          <p>
                            {formatAmount(advance.remaining_amount, {
                              currency: advance.currency,
                            })}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div className="border-t pt-4">
                  <div className="flex justify-between items-center mb-2">
                    <p className="font-medium">
                      {t('payment_dialog.group_total')}:{' '}
                    </p>
                    <p>
                      {formatAmount(totals.total, { currency: group.currency })}
                    </p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <DialogFooter className="mt-6">
          <Button
            variant="outline"
            onClick={onClose}
            disabled={isLoading}>
            {t('common.cancel')}
          </Button>
          <LoadingButton
            onClick={handleSubmit}
            isLoading={isLoading}>
            {t('payment_dialog.create_payment_batches')}
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
