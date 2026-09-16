import { useTranslation } from 'react-i18next';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { LoadingButton } from '@/components/ui/loading-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useState } from 'react';

export interface PaymentInfoModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (data: PaymentInfoData) => void;
  isLoading: boolean;
  invoiceCount?: number;
}

export interface PaymentInfoData {
  date: string;
  reference: string;
}

export function PaymentInfoModal({
  isOpen,
  onOpenChange,
  onConfirm,
  isLoading,
  invoiceCount = 0,
}: PaymentInfoModalProps) {
  const { t } = useTranslation('invoices');
  const [date, setDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [reference, setReference] = useState<string>('');

  const handleSubmit = () => {
    onConfirm({
      date,
      reference,
    });
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{t('payment_dialog.title')}</DialogTitle>
          <DialogDescription>
            {t('payment_dialog.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-4 items-center gap-4">
            <Label
              htmlFor="payment-date"
              className="text-right">
              {t('payment_dialog.date')}
            </Label>
            <Input
              id="payment-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="col-span-3"
            />
          </div>
          <div className="grid grid-cols-4 items-center gap-4">
            <Label
              htmlFor="payment-reference"
              className="text-right">
              {t('payment_dialog.reference')}
            </Label>
            <Input
              id="payment-reference"
              placeholder={t('payment_dialog.reference_placeholder')}
              value={reference}
              onChange={(e) => setReference(e.target.value)}
              className="col-span-3"
            />
          </div>
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isLoading}>
            {t('common.cancel')}
          </Button>
          <LoadingButton
            onClick={handleSubmit}
            isLoading={isLoading}>
            {invoiceCount > 1
              ? t('payment_dialog.create_payment_plural', {
                  count: invoiceCount,
                })
              : t('payment_dialog.create_payment_single')}
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
