import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';

// UI Components
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Plus, MoreHorizontal, Edit, Trash2 } from 'lucide-react';
import { Loader } from '@/components/ui/loader';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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

// API
import {
  suppliersApi,
  Supplier,
  SupplierBankAccount,
  Currency,
} from '../../../../../lib/invoicingApi';

// Bank Account Form Dialog Component
interface BankAccountFormDialogProps {
  supplier: Supplier | null;
  bankAccount: Partial<SupplierBankAccount> | null;
  currencies: Currency[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  isEdit?: boolean;
}

function BankAccountFormDialog({
  supplier,
  bankAccount,
  currencies,
  isOpen,
  onOpenChange,
  onSuccess,
  isEdit = false,
}: BankAccountFormDialogProps) {
  const { t } = useTranslation('suppliers');
  const { t: tSettings } = useTranslation('settings');
  const [formData, setFormData] = useState<Partial<SupplierBankAccount>>({
    account_name: '',
    account_number: '',
    bank_name: '',
    branch: '',
    swift_code: '',
    iban: '',
    routing_number: '',
    bank_address: '',
    currency: '',
    is_default: false,
    is_active: true,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && isEdit && bankAccount) {
      setFormData({
        account_name: bankAccount.account_name || '',
        account_number: bankAccount.account_number || '',
        bank_name: bankAccount.bank_name || '',
        branch: bankAccount.branch || '',
        swift_code: bankAccount.swift_code || '',
        iban: bankAccount.iban || '',
        routing_number: bankAccount.routing_number || '',
        bank_address: bankAccount.bank_address || '',
        currency: bankAccount.currency || '',
        is_default: bankAccount.is_default || false,
        is_active: bankAccount.is_active || true,
      });
    } else if (isOpen && !isEdit && supplier) {
      setFormData({
        account_name: '',
        account_number: '',
        bank_name: '',
        branch: '',
        swift_code: '',
        iban: '',
        routing_number: '',
        bank_address: '',
        currency: supplier.currency || '', // Default to supplier's currency
        is_default: false,
        is_active: true,
      });
    }
  }, [isOpen, isEdit, bankAccount, supplier]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const handleSelectChange = (name: string, value: string) => {
    if (name === 'is_default' || name === 'is_active') {
      setFormData({
        ...formData,
        [name]: value === 'true',
      });
    } else {
      setFormData({
        ...formData,
        [name]: value,
      });
    }
  };

  const handleSubmit = async () => {
    if (!supplier) return;

    // Validate required fields
    if (
      !formData.account_name ||
      !formData.account_number ||
      !formData.bank_name ||
      !formData.currency
    ) {
      setError(t('bank.validation_message'));
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (isEdit && bankAccount?.id) {
        // Include supplier field in the update request data
        const bankAccountData = {
          ...formData,
          supplier: supplier.code, // Explicitly add the supplier reference
        };
        await suppliersApi.updateBankAccount(
          supplier.code,
          bankAccount.id,
          bankAccountData
        );
        toast.success(t('messages.bank_account_updated'));
      } else {
        // Include supplier field in the request data
        const bankAccountData = {
          ...formData,
          supplier: supplier.code, // Explicitly add the supplier reference
        };
        await suppliersApi.createBankAccount(supplier.code, bankAccountData);
        toast.success(t('messages.bank_account_created'));
      }
      onOpenChange(false);
      onSuccess();
    } catch (error) {
      console.error('Error saving bank account:', error);
      // Show more specific error if available
      if ((error as any)?.errorDetails) {
        const details = (error as any).errorDetails;
        let errorMessage = t('messages.bank_account_save_error') + ' ';

        // Format validation errors from the API
        Object.entries(details).forEach(([key, value]) => {
          if (Array.isArray(value)) {
            errorMessage += `${key}: ${value.join(', ')}. `;
          }
        });

        setError(errorMessage);
      } else {
        setError(t('messages.bank_account_save_error'));
      }
      toast.error(t('messages.bank_account_save_error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? t('bank.edit_title') : t('bank.add_title')}
          </DialogTitle>
          <DialogDescription>
            {isEdit ? t('bank.edit_description') : t('bank.add_description')}{' '}
            {supplier?.legal_name}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-md mb-4">
              {error}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="account_name">{t('bank.account_name')} *</Label>
            <Input
              id="account_name"
              name="account_name"
              value={formData.account_name}
              onChange={handleInputChange}
              placeholder={t('bank.account_name_placeholder')}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="bank_name">{t('bank.bank_name')} *</Label>
              <Input
                id="bank_name"
                name="bank_name"
                value={formData.bank_name}
                onChange={handleInputChange}
                placeholder={t('bank.bank_name_placeholder')}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="branch">{t('bank.branch')}</Label>
              <Input
                id="branch"
                name="branch"
                value={formData.branch}
                onChange={handleInputChange}
                placeholder={t('bank.branch_placeholder')}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="account_number">{t('bank.account_number')} *</Label>
            <Input
              id="account_number"
              name="account_number"
              value={formData.account_number}
              onChange={handleInputChange}
              placeholder={t('bank.account_number_placeholder')}
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="swift_code">{t('bank.swift_code')}</Label>
              <Input
                id="swift_code"
                name="swift_code"
                value={formData.swift_code}
                onChange={handleInputChange}
                placeholder={t('bank.swift_code_placeholder')}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="iban">{t('bank.iban')}</Label>
              <Input
                id="iban"
                name="iban"
                value={formData.iban}
                onChange={handleInputChange}
                placeholder={t('bank.iban_placeholder')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="routing_number">{t('bank.routing_number')}</Label>
              <Input
                id="routing_number"
                name="routing_number"
                value={formData.routing_number}
                onChange={handleInputChange}
                placeholder={t('bank.routing_number_placeholder')}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="currency">{t('bank.currency')} *</Label>
              <Select
                value={formData.currency as string}
                onValueChange={(value) =>
                  handleSelectChange('currency', value)
                }>
                <SelectTrigger>
                  <SelectValue placeholder={t('bank.currency_placeholder')} />
                </SelectTrigger>
                <SelectContent>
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
          </div>

          <div className="space-y-2">
            <Label htmlFor="bank_address">{t('bank.bank_address')}</Label>
            <Input
              id="bank_address"
              name="bank_address"
              value={formData.bank_address}
              onChange={handleInputChange}
              placeholder={t('bank.bank_address_placeholder')}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="is_default">{t('bank.is_default')}</Label>
              <Select
                value={formData.is_default ? 'true' : 'false'}
                onValueChange={(value) =>
                  handleSelectChange('is_default', value)
                }>
                <SelectTrigger>
                  <SelectValue placeholder={t('bank.select')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">
                    {tSettings('common.yes')}
                  </SelectItem>
                  <SelectItem value="false">
                    {tSettings('common.no')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="is_active">{tSettings('common.status')}</Label>
              <Select
                value={formData.is_active ? 'true' : 'false'}
                onValueChange={(value) =>
                  handleSelectChange('is_active', value)
                }>
                <SelectTrigger>
                  <SelectValue placeholder={t('bank.select_status')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">
                    {tSettings('common.active')}
                  </SelectItem>
                  <SelectItem value="false">
                    {tSettings('common.inactive')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}>
            {tSettings('common.cancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting}>
            {isSubmitting
              ? tSettings('common.saving')
              : isEdit
              ? tSettings('common.save_changes')
              : t('bank.add_title')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Delete Bank Account Dialog
interface DeleteBankAccountDialogProps {
  supplier: Supplier | null;
  bankAccount: SupplierBankAccount | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

function DeleteBankAccountDialog({
  supplier,
  bankAccount,
  isOpen,
  onOpenChange,
  onSuccess,
}: DeleteBankAccountDialogProps) {
  const { t } = useTranslation('suppliers');
  const { t: tSettings } = useTranslation('settings');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!supplier || !bankAccount) return;

    setIsDeleting(true);
    try {
      await suppliersApi.deleteBankAccount(supplier.code, bankAccount.id);
      toast.success(t('messages.bank_account_deleted'));
      onOpenChange(false);
      onSuccess();
    } catch (error) {
      console.error('Error deleting bank account:', error);
      toast.error(t('messages.bank_account_delete_error'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('bank.confirm_delete_title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('bank.confirm_delete_description', {
              name: bankAccount?.account_name,
              supplier: supplier?.legal_name,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>
            {tSettings('common.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDelete}
            disabled={isDeleting}>
            {isDeleting
              ? tSettings('common.deleting')
              : tSettings('common.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// Manage Bank Accounts Dialog
interface ManageBankAccountsDialogProps {
  supplier: Supplier | null;
  currencies: Currency[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ManageBankAccountsDialog({
  supplier,
  currencies,
  isOpen,
  onOpenChange,
}: ManageBankAccountsDialogProps) {
  const { t } = useTranslation('suppliers');
  const { t: tSettings } = useTranslation('settings');
  const [supplierBankAccounts, setSupplierBankAccounts] = useState<
    SupplierBankAccount[]
  >([]);
  const [loadingBankAccounts, setLoadingBankAccounts] =
    useState<boolean>(false);

  // Dialog states
  const [bankAccountFormOpen, setBankAccountFormOpen] = useState(false);
  const [bankAccountEditOpen, setBankAccountEditOpen] = useState(false);
  const [bankAccountDeleteOpen, setBankAccountDeleteOpen] = useState(false);
  const [selectedBankAccount, setSelectedBankAccount] =
    useState<SupplierBankAccount | null>(null);

  // Fetch supplier bank accounts when dialog opens
  useEffect(() => {
    if (isOpen && supplier) {
      fetchSupplierBankAccounts();
    }
  }, [isOpen, supplier]);

  // Fetch supplier bank accounts
  const fetchSupplierBankAccounts = async () => {
    if (!supplier) return;

    setLoadingBankAccounts(true);
    try {
      const data = await suppliersApi.getBankAccounts(supplier.code);
      setSupplierBankAccounts(data);
    } catch (error) {
      toast.error(t('messages.bank_account_load_error'));
      console.error('Error loading supplier bank accounts:', error);
    } finally {
      setLoadingBankAccounts(false);
    }
  };

  const handleAddBankAccount = () => {
    setSelectedBankAccount(null);
    setBankAccountFormOpen(true);
  };

  const handleEditBankAccount = (bankAccount: SupplierBankAccount) => {
    setSelectedBankAccount(bankAccount);
    setBankAccountEditOpen(true);
  };

  const handleDeleteBankAccount = (bankAccount: SupplierBankAccount) => {
    setSelectedBankAccount(bankAccount);
    setBankAccountDeleteOpen(true);
  };

  return (
    <>
      <Dialog
        open={isOpen}
        onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[600px] w-full">
          <DialogHeader>
            <DialogTitle>{t('bank.manage_title')}</DialogTitle>
            <DialogDescription>
              {t('bank.manage_description')} {supplier?.legal_name}
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end mt-2 mb-4">
            <Button
              size="sm"
              onClick={handleAddBankAccount}>
              <Plus className="h-4 w-4 mr-1" />
              {t('bank.add')}
            </Button>
          </div>

          {loadingBankAccounts ? (
            <div className="flex justify-center py-4">
              <Loader />
            </div>
          ) : supplierBankAccounts.length > 0 ? (
            <Table className="w-full">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[30%]">
                    {t('bank.account_name')}
                  </TableHead>
                  <TableHead className="w-[20%]">
                    {t('bank.bank_name')}
                  </TableHead>
                  <TableHead className="w-[25%]">
                    {t('bank.account_number')}
                  </TableHead>
                  <TableHead className="w-[15%]">
                    {t('bank.currency')}
                  </TableHead>
                  <TableHead className="w-[10%] text-right">
                    {tSettings('common.actions')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {supplierBankAccounts.map((account) => (
                  <TableRow key={account.id}>
                    <TableCell className="font-medium">
                      {account.account_name}
                      {account.is_default && (
                        <Badge
                          className="ml-2"
                          variant="outline">
                          {t('bank.default')}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>{account.bank_name}</TableCell>
                    <TableCell>{account.account_number}</TableCell>
                    <TableCell>{account.currency}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            className="h-8 w-8 p-0">
                            <span className="sr-only">
                              {tSettings('common.open_menu')}
                            </span>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => handleEditBankAccount(account)}>
                            <Edit className="mr-2 h-4 w-4" />
                            {tSettings('common.edit')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleDeleteBankAccount(account)}>
                            <Trash2 className="mr-2 h-4 w-4" />
                            {tSettings('common.delete')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-6">
              <p className="mb-4">{t('bank.no_accounts')}</p>
              <Button onClick={handleAddBankAccount}>
                <Plus className="h-4 w-4 mr-2" />
                {t('bank.add')}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Bank Account Dialog */}
      <BankAccountFormDialog
        supplier={supplier}
        bankAccount={null}
        currencies={currencies}
        isOpen={bankAccountFormOpen}
        onOpenChange={setBankAccountFormOpen}
        onSuccess={fetchSupplierBankAccounts}
        isEdit={false}
      />

      {/* Edit Bank Account Dialog */}
      <BankAccountFormDialog
        supplier={supplier}
        bankAccount={selectedBankAccount}
        currencies={currencies}
        isOpen={bankAccountEditOpen}
        onOpenChange={setBankAccountEditOpen}
        onSuccess={fetchSupplierBankAccounts}
        isEdit={true}
      />

      {/* Delete Bank Account Dialog */}
      <DeleteBankAccountDialog
        supplier={supplier}
        bankAccount={selectedBankAccount}
        isOpen={bankAccountDeleteOpen}
        onOpenChange={setBankAccountDeleteOpen}
        onSuccess={fetchSupplierBankAccounts}
      />
    </>
  );
}
