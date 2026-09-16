import { useTranslation } from 'react-i18next';
import { useState, useEffect } from 'react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { formatAmount } from '@/lib/utils';
import { Alert, AlertDescription } from '@/components/ui/alert';

export interface InvoicePaymentModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (data: InvoicePaymentData) => void;
  isLoading: boolean;
  invoiceTotal: number;
  remainingAmount: number;
  currency: string;
  isPartialPayment?: boolean;
}

export interface InvoicePaymentData {
  payment_date: string;
  payment_method: string;
  reference_number: string;
  amount: number;
  notes: string;
}

export function InvoicePaymentModal({
  isOpen,
  onOpenChange,
  onConfirm,
  isLoading,
  invoiceTotal,
  remainingAmount,
  currency,
  isPartialPayment = false,
}: InvoicePaymentModalProps) {
  const { t } = useTranslation('invoices');
  const [paymentDate, setPaymentDate] = useState<string>(
    new Date().toISOString().split('T')[0]
  );
  const [paymentMethod, setPaymentMethod] = useState<string>('bank_transfer');
  const [referenceNumber, setReferenceNumber] = useState<string>('');
  const [amount, setAmount] = useState<string>(remainingAmount.toString());
  const [notes, setNotes] = useState<string>('');

  // Validation state
  const [isValidAmount, setIsValidAmount] = useState<boolean>(true);
  const [validationMessage, setValidationMessage] = useState<string>('');
  const [isFullPayment, setIsFullPayment] = useState<boolean>(false);

  // Update amount when remaining amount changes
  useEffect(() => {
    setAmount(remainingAmount.toString());
    validateAmount(remainingAmount.toString());
  }, [remainingAmount]);

  // Reset when dialog opens
  useEffect(() => {
    if (isOpen) {
      setAmount(remainingAmount.toString());
      validateAmount(remainingAmount.toString());
    }
  }, [isOpen, remainingAmount]);

  const validateAmount = (value: string) => {
    const numValue = value === '' ? 0 : parseFloat(value);

    if (isNaN(numValue)) {
      setIsValidAmount(false);
      setValidationMessage(t('payment_dialog.validation.invalid_number'));
      setIsFullPayment(false);
      return false;
    }

    if (numValue <= 0) {
      setIsValidAmount(false);
      setValidationMessage(t('payment_dialog.validation.greater_than_zero'));
      setIsFullPayment(false);
      return false;
    }

    if (numValue > remainingAmount) {
      setIsValidAmount(false);
      setValidationMessage(
        t('payment_dialog.validation.exceeds_remaining', {
          amount: formatAmount(remainingAmount, { currency }),
        })
      );
      setIsFullPayment(false);
      return false;
    }

    // Check if this equals the remaining amount (will be treated as full payment)
    setIsFullPayment(Math.abs(numValue - remainingAmount) < 0.01);

    setIsValidAmount(true);
    setValidationMessage('');
    return true;
  };

  const handleAmountChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newValue = e.target.value;
    setAmount(newValue);
    validateAmount(newValue);
  };

  const handleSubmit = () => {
    if (!isValidAmount) return;

    onConfirm({
      payment_date: paymentDate,
      payment_method: paymentMethod,
      reference_number: referenceNumber,
      amount: parseFloat(amount),
      notes: notes,
    });
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {isPartialPayment
              ? t('payment_dialog.title_additional')
              : t('payment_dialog.title')}
          </DialogTitle>
          <DialogDescription>
            {isPartialPayment
              ? t('payment_dialog.description_additional')
              : t('payment_dialog.description')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-4 items-center gap-4">
            <Label
              htmlFor="invoice-total"
              className="text-right">
              {t('payment_dialog.total_amount')}
            </Label>
            <div className="col-span-3">
              <p className="font-medium">
                {formatAmount(invoiceTotal, { currency })}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label
              htmlFor="remaining-amount"
              className="text-right">
              {t('payment_dialog.remaining_amount')}
            </Label>
            <div className="col-span-3">
              <p className="font-medium">
                {formatAmount(remainingAmount, { currency })}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label
              htmlFor="payment-date"
              className="text-right">
              {t('payment_dialog.date')}
            </Label>
            <Input
              id="payment-date"
              type="date"
              value={paymentDate}
              onChange={(e) => setPaymentDate(e.target.value)}
              className="col-span-3"
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label
              htmlFor="payment-method"
              className="text-right">
              {t('payment_dialog.method')}
            </Label>
            <Select
              value={paymentMethod}
              onValueChange={setPaymentMethod}>
              <SelectTrigger className="col-span-3">
                <SelectValue placeholder={t('payment_dialog.select_method')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="bank_transfer">
                  {t('payment_methods.bank_transfer')}
                </SelectItem>
                <SelectItem value="credit_card">
                  {t('payment_methods.credit_card')}
                </SelectItem>
                <SelectItem value="check">
                  {t('payment_methods.check')}
                </SelectItem>
                <SelectItem value="cash">
                  {t('payment_methods.cash')}
                </SelectItem>
                <SelectItem value="other">
                  {t('payment_methods.other')}
                </SelectItem>
              </SelectContent>
            </Select>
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
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              className="col-span-3"
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label
              htmlFor="payment-amount"
              className="text-right">
              {t('payment_dialog.amount')}
            </Label>
            <div className="col-span-3 space-y-2">
              <Input
                id="payment-amount"
                type="number"
                min="0.01"
                max={remainingAmount}
                step="0.01"
                value={amount}
                onChange={handleAmountChange}
                className={`${!isValidAmount ? 'border-red-500' : ''}`}
              />

              {!isValidAmount && (
                <Alert
                  variant="destructive"
                  className="py-2">
                  <AlertDescription>{validationMessage}</AlertDescription>
                </Alert>
              )}

              {isFullPayment && isPartialPayment && (
                <Alert className="py-2 text-sm">
                  <AlertDescription>
                    {t('payment_dialog.validation.full_payment_notice')}
                  </AlertDescription>
                </Alert>
              )}
            </div>
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label
              htmlFor="payment-notes"
              className="text-right">
              {t('payment_dialog.notes')}
            </Label>
            <Textarea
              id="payment-notes"
              placeholder={t('payment_dialog.notes_placeholder')}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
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
            isLoading={isLoading}
            disabled={!isValidAmount}>
            {isPartialPayment
              ? t('payment_dialog.record_additional_payment')
              : t('payment_dialog.record_payment')}
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
