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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

interface BankAccount {
  id?: string;
  code?: string;
  name?: string;
  bank_name: string;
  account_number: string;
  swift_code: string;
  currency?: string;
  is_default_account?: boolean;
}

interface SupplierBankAccount {
  id: string;
  account_name: string;
  account_number: string;
  bank_name: string;
  iban: string;
  swift_code: string;
  currency?: string;
  is_default?: boolean;
}

interface BankDetailsDialogProps {
  isOpen: boolean;
  onClose: (open: boolean) => void;
  onSendToBank: () => Promise<void>;
  companyBankAccounts: BankAccount[];
  supplierBankAccounts: SupplierBankAccount[];
  selectedCompanyBankId: string;
  selectedSupplierBankId: string;
  onCompanyBankChange: (id: string) => void;
  onSupplierBankChange: (id: string) => void;
  companyBankAccount: BankAccount | null;
  supplierBankDetails: SupplierBankAccount | null;
  loading: boolean;
  batchCurrency?: string;
}

export default function BankDetailsDialog({
  isOpen,
  onClose,
  onSendToBank,
  companyBankAccounts,
  supplierBankAccounts,
  selectedCompanyBankId,
  selectedSupplierBankId,
  onCompanyBankChange,
  onSupplierBankChange,
  companyBankAccount,
  supplierBankDetails,
  loading,
  batchCurrency,
}: BankDetailsDialogProps) {
  const { t } = useTranslation('payments');
  const supplierCurrencyMismatch =
    !!batchCurrency &&
    !!supplierBankDetails?.currency &&
    supplierBankDetails.currency !== batchCurrency;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t('bank_details_dialog.title')}</DialogTitle>
          <DialogDescription>
            {t('bank_details_dialog.description')}
            {batchCurrency && (
              <>
                {' '}
                {t('bank_details_dialog.batch_currency', {
                  currency: batchCurrency,
                })}
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex justify-center py-8">
            <p>{t('detail.loading_bank_details')}</p>
          </div>
        ) : (
          <div className="space-y-6 py-4">
            <div className="space-y-2">
              <h3 className="font-semibold">
                {t('bank_details_dialog.company_account')}
              </h3>
              {companyBankAccounts.length > 0 ? (
                <>
                  <div className="mb-4">
                    <label className="text-sm font-medium block mb-1">
                      {t('bank_details_dialog.select_account')}
                    </label>
                    <Select
                      value={selectedCompanyBankId}
                      onValueChange={onCompanyBankChange}>
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={t(
                            'bank_details_dialog.select_bank_account'
                          )}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {companyBankAccounts.map((account) => (
                          <SelectItem
                            key={account.id || account.code || ''}
                            value={
                              (account.id || account.code || '') as string
                            }>
                            {account.name || account.bank_name} -{' '}
                            {account.account_number}
                            {account.currency ? ` (${account.currency})` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {companyBankAccount && (
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="font-medium">
                        {t('bank_details_dialog.bank_name')}:
                      </div>
                      <div>{companyBankAccount.bank_name}</div>
                      <div className="font-medium">
                        {t('bank_details_dialog.account_number')}:
                      </div>
                      <div>{companyBankAccount.account_number}</div>
                      <div className="font-medium">
                        {t('bank_details_dialog.swift')}:
                      </div>
                      <div>{companyBankAccount.swift_code}</div>
                    </div>
                  )}
                </>
              ) : (
                <div className="text-sm text-muted-foreground">
                  {t('bank_details_dialog.no_company_account')}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <h3 className="font-semibold">
                {t('bank_details_dialog.supplier_account')}
              </h3>
              {supplierBankAccounts.length > 0 ? (
                <>
                  <div className="mb-4">
                    <label className="text-sm font-medium block mb-1">
                      {t('bank_details_dialog.select_account')}
                    </label>
                    <Select
                      value={selectedSupplierBankId}
                      onValueChange={onSupplierBankChange}>
                      <SelectTrigger className="w-full">
                        <SelectValue
                          placeholder={t(
                            'bank_details_dialog.select_bank_account'
                          )}
                        />
                      </SelectTrigger>
                      <SelectContent>
                        {supplierBankAccounts.map((account) => (
                          <SelectItem
                            key={account.id}
                            value={account.id}>
                            {account.account_name} - {account.account_number}
                            {account.currency ? ` (${account.currency})` : ''}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {supplierBankDetails && (
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      <div className="font-medium">
                        {t('bank_details_dialog.beneficiary')}:
                      </div>
                      <div>{supplierBankDetails.account_name}</div>
                      <div className="font-medium">
                        {t('bank_details_dialog.bank_name')}:
                      </div>
                      <div>{supplierBankDetails.bank_name}</div>
                      <div className="font-medium">
                        {t('bank_details_dialog.account_number')}:
                      </div>
                      <div>{supplierBankDetails.account_number}</div>
                      <div className="font-medium">
                        {t('bank_details_dialog.iban')}:
                      </div>
                      <div>{supplierBankDetails.iban}</div>
                      <div className="font-medium">
                        {t('bank_details_dialog.swift')}:
                      </div>
                      <div>{supplierBankDetails.swift_code}</div>
                    </div>
                  )}
                  {supplierCurrencyMismatch && (
                    <Alert variant="destructive" className="mt-2">
                      <AlertTriangle className="h-4 w-4" />
                      <AlertDescription>
                        {t('bank_details_dialog.supplier_currency_mismatch', {
                          account_currency: supplierBankDetails?.currency,
                          currency: batchCurrency,
                        })}
                      </AlertDescription>
                    </Alert>
                  )}
                </>
              ) : (
                <div className="text-sm text-muted-foreground">
                  {t('bank_details_dialog.no_supplier_account')}
                </div>
              )}
            </div>

            <Alert className="mt-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{t('common.important')}</AlertTitle>
              <AlertDescription>
                {t('bank_details_dialog.confirmation_note')}
              </AlertDescription>
            </Alert>
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onClose(false)}
            disabled={loading}>
            {t('common.cancel')}
          </Button>
          <Button
            onClick={onSendToBank}
            disabled={loading || !companyBankAccount || !supplierBankDetails}>
            {loading
              ? t('common.processing')
              : t('bank_details_dialog.confirm_and_send')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
