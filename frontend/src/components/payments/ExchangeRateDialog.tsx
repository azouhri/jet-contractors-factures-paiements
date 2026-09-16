'use client';

import { useTranslation } from 'react-i18next';
import { AlertTriangle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface ExchangeRateDialogProps {
  isOpen: boolean;
  onClose: (open: boolean) => void;
  onConfirm: (exchangeRate: string) => Promise<void>;
  currentExchangeRate: string;
  currentBatchCurrency: string;
  loading: boolean;
  onRateChange: (rate: string) => void;
}

export default function ExchangeRateDialog({
  isOpen,
  onClose,
  onConfirm,
  currentExchangeRate,
  currentBatchCurrency,
  loading,
  onRateChange,
}: ExchangeRateDialogProps) {
  const { t } = useTranslation('payments');

  const handleConfirm = async () => {
    await onConfirm(currentExchangeRate);
  };

  const handleCancel = () => {
    onClose(false);
    onRateChange('');
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>{t('exchange_rate_dialog.title')}</DialogTitle>
          <DialogDescription>
            {t('exchange_rate_dialog.description', {
              currency: currentBatchCurrency,
            })}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Alert>
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{t('common.important')}</AlertTitle>
              <AlertDescription>
                {t('exchange_rate_dialog.important_note')}
              </AlertDescription>
            </Alert>

            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-4 items-center gap-4">
                <label
                  htmlFor="exchangeRate"
                  className="text-right text-sm font-medium">
                  {t('exchange_rate_dialog.rate_label')}
                </label>
                <div className="col-span-3">
                  <Input
                    id="exchangeRate"
                    type="number"
                    step="0.0001"
                    placeholder={t('exchange_rate_dialog.rate_placeholder')}
                    value={currentExchangeRate}
                    onChange={(e) => onRateChange(e.target.value)}
                    className="w-full"
                  />
                  <p className="text-xs text-muted-foreground mt-1">
                    {t('exchange_rate_dialog.conversion_formula', {
                      currency: currentBatchCurrency,
                    })}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={handleCancel}
            disabled={loading}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={loading || !currentExchangeRate}>
            {loading
              ? t('common.processing')
              : t('exchange_rate_dialog.update_and_mark_paid')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
