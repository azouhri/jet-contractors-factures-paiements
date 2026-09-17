import { useState, useEffect } from 'react';
import { appLocale } from '@/lib/utils';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Label } from '@/components/ui/label';
import { LoadingButton } from '@/components/ui/loading-button';
import { Checkbox } from '@/components/ui/checkbox';
import { useTranslation } from 'react-i18next';
import { Alert, AlertDescription } from '@/components/ui/alert';

export interface InvoiceForPayment {
  id: string;
  invoice_number: string;
  code_tiers: string;
  currency: string;
  currency_details?: {
    code: string;
    name: string;
    symbol: string;
  };
  remaining_amount: number;
  total_ttc: number;
  status: string;
  advance_amount?: number; // Amount of advance payments available for this supplier
}

export interface PaymentConfirmationDialogProps {
  isOpen: boolean;
  onClose: () => void;
  invoices: InvoiceForPayment[];
  onConfirm: (paymentData: PaymentData[]) => Promise<void>;
  isLoading: boolean;
}

export interface PaymentData {
  invoice_id: string;
  amount_applied: number;
  is_partial: boolean;
  apply_advance: boolean;
  advance_amount: number;
}

interface ValidationState {
  [invoiceId: string]: {
    isValid: boolean;
    message: string;
    isFullPayment: boolean;
  };
}

export function PaymentConfirmationDialog({
  isOpen,
  onClose,
  invoices,
  onConfirm,
  isLoading,
}: PaymentConfirmationDialogProps) {
  const { t } = useTranslation('payments');
  const [paymentData, setPaymentData] = useState<PaymentData[]>(() =>
    invoices.map((invoice) => ({
      invoice_id: invoice.id,
      amount_applied: invoice.remaining_amount,
      is_partial: false,
      apply_advance: false,
      advance_amount: 0,
    }))
  );

  // Track validation state for each invoice
  const [validationState, setValidationState] = useState<ValidationState>({});

  // Track overall form validity
  const [isFormValid, setIsFormValid] = useState<boolean>(true);

  // Update payment data when invoices change
  useEffect(() => {
    const newPaymentData = invoices.map((invoice) => ({
      invoice_id: invoice.id,
      amount_applied: invoice.remaining_amount,
      is_partial: false,
      apply_advance: false,
      advance_amount: 0,
    }));

    setPaymentData(newPaymentData);

    // Initialize validation state
    const initialValidationState: ValidationState = {};
    invoices.forEach((invoice) => {
      initialValidationState[invoice.id] = {
        isValid: true,
        message: '',
        isFullPayment: true,
      };
    });

    setValidationState(initialValidationState);
    setIsFormValid(true);
  }, [invoices]);

  // Group invoices by currency and supplier
  const invoiceGroups = invoices.reduce((groups, invoice) => {
    const key = `${invoice.currency}_${invoice.code_tiers}`;
    if (!groups[key]) {
      groups[key] = {
        currency: invoice.currency,
        currency_symbol: invoice.currency_details?.symbol || '',
        code_tiers: invoice.code_tiers,
        invoices: [],
      };
    }
    groups[key].invoices.push(invoice);
    return groups;
  }, {} as Record<string, { currency: string; currency_symbol: string; code_tiers: string; invoices: InvoiceForPayment[] }>);

  const validateAmount = (invoiceId: string, value: string) => {
    const invoice = getInvoiceById(invoiceId);
    if (!invoice) return false;

    const numValue = value === '' ? 0 : parseFloat(value);

    // Create new validation state
    let newValidationState = {
      isValid: true,
      message: '',
      isFullPayment: false,
    };

    if (isNaN(numValue)) {
      newValidationState = {
        isValid: false,
        message: t('payment_confirmation_dialog.validation.invalid_number'),
        isFullPayment: false,
      };
    } else if (numValue <= 0) {
      newValidationState = {
        isValid: false,
        message: t('payment_confirmation_dialog.validation.greater_than_zero'),
        isFullPayment: false,
      };
    } else if (numValue > invoice.remaining_amount) {
      newValidationState = {
        isValid: false,
        message: t('payment_confirmation_dialog.validation.exceeds_remaining'),
        isFullPayment: false,
      };
    } else {
      // Check if this equals the remaining amount (will be treated as full payment)
      const isFullPayment =
        Math.abs(numValue - invoice.remaining_amount) < 0.01;
      newValidationState = {
        isValid: true,
        message: '',
        isFullPayment,
      };
    }

    // Update validation state
    setValidationState((prev) => ({
      ...prev,
      [invoiceId]: newValidationState,
    }));

    // Update overall form validity
    const updatedValidationState = {
      ...validationState,
      [invoiceId]: newValidationState,
    };

    const allValid = Object.values(updatedValidationState).every(
      (state) => state.isValid
    );
    setIsFormValid(allValid);

    return newValidationState.isValid;
  };

  const handleAmountChange = (invoiceId: string, value: string) => {
    // Convert empty string to 0, otherwise parse as float
    const numValue = value === '' ? 0 : parseFloat(value);
    const amount = isNaN(numValue) ? 0 : numValue;

    // Validate the amount
    const isValid = validateAmount(invoiceId, value);

    // Update payment data
    setPaymentData((prevData) =>
      prevData.map((item) =>
        item.invoice_id === invoiceId
          ? {
              ...item,
              amount_applied: amount,
              is_partial: true,
            }
          : item
      )
    );
  };

  const handleAdvanceToggle = (invoiceId: string, apply: boolean) => {
    setPaymentData((prevData) =>
      prevData.map((item) =>
        item.invoice_id === invoiceId
          ? {
              ...item,
              apply_advance: apply,
              advance_amount: apply
                ? findInvoice(invoiceId)?.advance_amount ?? 0
                : 0,
            }
          : item
      )
    );
  };

  const handlePaymentTypeChange = (invoiceId: string, isPartial: boolean) => {
    const invoice = getInvoiceById(invoiceId);
    if (!invoice) return;

    // If switching to full payment, validate the full amount
    if (!isPartial) {
      validateAmount(invoiceId, invoice.remaining_amount.toString());
    }

    setPaymentData((prevData) =>
      prevData.map((item) =>
        item.invoice_id === invoiceId
          ? {
              ...item,
              is_partial: isPartial,
              amount_applied: isPartial
                ? item.amount_applied > 0
                  ? item.amount_applied
                  : Math.round(invoice.remaining_amount * 0.5)
                : invoice.remaining_amount,
            }
          : item
      )
    );

    // Update validation for the new amount
    if (isPartial) {
      const currentAmount = paymentData.find(
        (p) => p.invoice_id === invoiceId
      )?.amount_applied;
      const amount =
        currentAmount && currentAmount > 0
          ? currentAmount
          : Math.round(invoice.remaining_amount * 0.5);
      validateAmount(invoiceId, amount.toString());
    }
  };

  const getInvoiceById = (invoiceId: string) => {
    const invoice = invoices.find((invoice) => invoice.id === invoiceId);
    return invoice || null;
  };

  const findInvoice = (invoiceId: string) => {
    return invoices.find((invoice) => invoice.id === invoiceId);
  };

  const getNetAmount = (invoiceId: string): number => {
    const paymentItem = paymentData.find(
      (item) => item.invoice_id === invoiceId
    );
    if (!paymentItem) return 0;

    const grossAmount = paymentItem.amount_applied;
    const advanceAmount = paymentItem.apply_advance
      ? paymentItem.advance_amount || 0
      : 0;
    return grossAmount - advanceAmount;
  };

  const handleSubmit = async () => {
    // Only proceed if all amounts are valid
    if (!isFormValid) return;

    // Update payment data to mark payments equal to remaining amount as full payments
    const finalizedPaymentData = paymentData.map((payment) => {
      const invoice = invoices.find((inv) => inv.id === payment.invoice_id);
      if (!invoice) return payment;

      // Check if this payment equals the remaining amount (within epsilon for floating point)
      const isFullPayment =
        Math.abs(payment.amount_applied - invoice.remaining_amount) < 0.01;

      // If it's a full payment, update the is_partial flag to false
      return {
        ...payment,
        is_partial: isFullPayment ? false : payment.is_partial,
      };
    });

    await onConfirm(finalizedPaymentData);
  };

  const getTotalsByGroup = () => {
    const groupTotals: Record<
      string,
      {
        total: number;
        net: number;
        currency: string;
        currency_symbol: string;
      }
    > = {};

    Object.keys(invoiceGroups).forEach((key) => {
      const group = invoiceGroups[key];
      const groupInvoiceIds = group.invoices.map((inv) => inv.id);

      const total = paymentData
        .filter((data) => groupInvoiceIds.includes(data.invoice_id))
        .reduce((sum, data) => sum + Number(data.amount_applied || 0), 0);

      const net = paymentData
        .filter((data) => groupInvoiceIds.includes(data.invoice_id))
        .reduce(
          (sum, data) =>
            sum +
            (Number(data.amount_applied || 0) -
              (data.apply_advance ? Number(data.advance_amount || 0) : 0)),
          0
        );

      groupTotals[key] = {
        total,
        net,
        currency: group.currency,
        currency_symbol: group.currency_symbol,
      };
    });

    return groupTotals;
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('payment_confirmation_dialog.title')}</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {Object.keys(invoiceGroups).map((groupKey) => {
            const group = invoiceGroups[groupKey];
            const totals = getTotalsByGroup()[groupKey];

            return (
              <div
                key={groupKey}
                className="space-y-4">
                <h3 className="text-lg font-medium">
                  {t('payment_confirmation_dialog.supplier')}:{' '}
                  {group.code_tiers} - {group.currency}
                </h3>

                {group.invoices.map((invoice) => {
                  const paymentInfo = paymentData.find(
                    (p) => p.invoice_id === invoice.id
                  ) || {
                    invoice_id: invoice.id,
                    amount_applied: invoice.remaining_amount,
                    is_partial: false,
                    apply_advance: false,
                    advance_amount: 0,
                  };

                  const validation = validationState[invoice.id] || {
                    isValid: true,
                    message: '',
                    isFullPayment: false,
                  };

                  return (
                    <div
                      key={invoice.id}
                      className="border rounded p-4 space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-sm font-medium">
                            {t('payment_confirmation_dialog.invoice')}
                          </p>
                          <p>{invoice.invoice_number}</p>
                        </div>
                        <div>
                          <p className="text-sm font-medium">
                            {t('payment_confirmation_dialog.original_amount')}
                          </p>
                          <p>
                            {group.currency_symbol}{' '}
                            {invoice.total_ttc.toLocaleString(appLocale()).replace(/ /g, ' ')}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-sm font-medium">
                            {t('payment_confirmation_dialog.remaining')}
                          </p>
                          <p>
                            {group.currency_symbol}{' '}
                            {invoice.remaining_amount.toLocaleString(appLocale()).replace(/ /g, ' ')}
                          </p>
                        </div>
                        <div>
                          <p className="text-sm font-medium">
                            {t('payment_confirmation_dialog.payment_type')}
                          </p>
                          <Tabs
                            defaultValue={
                              paymentInfo.is_partial ? 'partial' : 'full'
                            }
                            className="w-full"
                            onValueChange={(val) =>
                              handlePaymentTypeChange(
                                invoice.id,
                                val === 'partial'
                              )
                            }>
                            <TabsList className="grid w-full grid-cols-2">
                              <TabsTrigger value="full">
                                {t('payment_confirmation_dialog.full')}
                              </TabsTrigger>
                              <TabsTrigger value="partial">
                                {t('payment_confirmation_dialog.partial')}
                              </TabsTrigger>
                            </TabsList>
                          </Tabs>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-sm font-medium">
                            {t('payment_confirmation_dialog.payment_amount')}
                          </p>
                          {paymentInfo.is_partial ? (
                            <div className="flex flex-col space-y-2">
                              <div className="flex items-center">
                                <span className="mr-1">
                                  {group.currency_symbol}
                                </span>
                                <input
                                  type="number"
                                  min="0.01"
                                  step="0.01"
                                  max={invoice.remaining_amount}
                                  value={paymentInfo.amount_applied || 0}
                                  onChange={(e) => {
                                    const value = e.target.value;
                                    handleAmountChange(invoice.id, value);
                                  }}
                                  className={`w-full p-2 border rounded ${
                                    !validation.isValid ? 'border-red-500' : ''
                                  }`}
                                />
                              </div>

                              {!validation.isValid && (
                                <Alert
                                  variant="destructive"
                                  className="py-2">
                                  <AlertDescription className="text-xs">
                                    {validation.message}
                                  </AlertDescription>
                                </Alert>
                              )}

                              {validation.isFullPayment &&
                                paymentInfo.is_partial && (
                                  <Alert className="py-2">
                                    <AlertDescription className="text-xs">
                                      {t(
                                        'payment_confirmation_dialog.validation.full_payment_notice'
                                      )}
                                    </AlertDescription>
                                  </Alert>
                                )}
                            </div>
                          ) : (
                            <p>
                              {group.currency_symbol}{' '}
                              {invoice.remaining_amount.toLocaleString(appLocale()).replace(/ /g, ' ')}
                            </p>
                          )}
                        </div>
                        <div>
                          <p className="text-sm font-medium">
                            {t('payment_confirmation_dialog.apply_advance')}
                          </p>
                          {invoice.advance_amount ? (
                            <div className="flex items-center space-x-2">
                              <Checkbox
                                id={`advance-${invoice.id}`}
                                checked={paymentInfo.apply_advance}
                                onCheckedChange={(checked) =>
                                  handleAdvanceToggle(
                                    invoice.id,
                                    Boolean(checked)
                                  )
                                }
                              />
                              <Label
                                htmlFor={`advance-${invoice.id}`}
                                className="text-sm font-normal">
                                {group.currency_symbol}{' '}
                                {invoice.advance_amount.toLocaleString(appLocale()).replace(/ /g, ' ')}
                              </Label>
                            </div>
                          ) : (
                            <p>
                              {t('payment_confirmation_dialog.none_available')}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="border-t pt-3">
                        <div className="flex justify-between items-center">
                          <p className="text-sm font-medium">
                            {t('payment_confirmation_dialog.net_amount')}
                          </p>
                          <p className="font-semibold">
                            {group.currency_symbol}{' '}
                            {getNetAmount(invoice.id).toLocaleString(appLocale()).replace(/ /g, ' ')}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div className="border-t pt-4">
                  <div className="flex justify-between items-center mb-2">
                    <p className="font-medium">
                      {t('payment_confirmation_dialog.group_total')}:{' '}
                    </p>
                    <p>
                      {group.currency_symbol} {totals.total.toLocaleString(appLocale()).replace(/ /g, ' ')}
                    </p>
                  </div>
                  <div className="flex justify-between items-center">
                    <p className="font-medium">
                      {t('payment_confirmation_dialog.net_total')}:{' '}
                    </p>
                    <p className="font-bold">
                      {group.currency_symbol}{' '}
                      {Math.round(totals.net).toLocaleString(appLocale()).replace(/ /g, ' ')}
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
            isLoading={isLoading}
            disabled={!isFormValid}>
            {t('payment_confirmation_dialog.create_payment_batches')}
          </LoadingButton>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
