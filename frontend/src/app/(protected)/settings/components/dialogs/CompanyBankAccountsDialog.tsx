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
  companiesApi,
  Company,
  CompanyBankAccount,
  Currency,
  GLAccount,
  glAccountsApi,
} from '../../../../../lib/invoicingApi';

const NO_GL_ACCOUNT = '__none__';

// Bank Account Form Dialog Component
interface BankAccountFormDialogProps {
  company: Company | null;
  bankAccount: Partial<CompanyBankAccount> | null;
  currencies: Currency[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  isEdit?: boolean;
}

function BankAccountFormDialog({
  company,
  bankAccount,
  currencies,
  isOpen,
  onOpenChange,
  onSuccess,
  isEdit = false,
}: BankAccountFormDialogProps) {
  const { t } = useTranslation('companies');
  const { t: tSettings } = useTranslation('settings');
  const [formData, setFormData] = useState<Partial<CompanyBankAccount>>({
    code: '',
    name: '',
    account_number: '',
    bank_name: '',
    branch: '',
    swift_code: '',
    bank_address_street: '',
    bank_address_city: '',
    bank_address_postal_code: '',
    bank_address_country: '',
    currency: '',
    gl_account: null,
    is_default_account: false,
    is_active: true,
  });
  const [bankGlAccounts, setBankGlAccounts] = useState<GLAccount[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Hypersoft bank (52...) and cash (57...) accounts, to link this account to its ledger
  useEffect(() => {
    if (!isOpen) return;
    glAccountsApi
      .getAll({ allow_posting: true })
      .then((accounts) =>
        setBankGlAccounts(
          accounts.filter((a) => a.code.startsWith('52') || a.code.startsWith('57'))
        )
      )
      .catch(() => setBankGlAccounts([]));
  }, [isOpen]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && isEdit && bankAccount) {
      setFormData({
        code: bankAccount.code || '',
        name: bankAccount.name || '',
        account_number: bankAccount.account_number || '',
        bank_name: bankAccount.bank_name || '',
        branch: bankAccount.branch || '',
        swift_code: bankAccount.swift_code || '',
        bank_address_street: bankAccount.bank_address_street || '',
        bank_address_city: bankAccount.bank_address_city || '',
        bank_address_postal_code: bankAccount.bank_address_postal_code || '',
        bank_address_country: bankAccount.bank_address_country || '',
        currency: bankAccount.currency || '',
        gl_account: bankAccount.gl_account || null,
        is_default_account: bankAccount.is_default_account || false,
        is_active: bankAccount.is_active || true,
      });
    } else if (isOpen && !isEdit && company) {
      setFormData({
        code: '',
        name: '',
        account_number: '',
        bank_name: '',
        branch: '',
        swift_code: '',
        bank_address_street: '',
        bank_address_city: '',
        bank_address_postal_code: '',
        bank_address_country: '',
        currency: company.currency || '', // Default to company's currency
        gl_account: null,
        is_default_account: false,
        is_active: true,
      });
    }
  }, [isOpen, isEdit, bankAccount, company]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const handleSelectChange = (name: string, value: string) => {
    if (name === 'is_default_account' || name === 'is_active') {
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
    if (!company) return;

    // Validate required fields
    if (
      !formData.code ||
      !formData.name ||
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
      if (isEdit && bankAccount?.code) {
        // Include company field in the update request data
        const bankAccountData = {
          ...formData,
          company: company.code, // Explicitly add the company reference
        };
        await companiesApi.updateBankAccount(
          company.code,
          bankAccount.code,
          bankAccountData
        );
        toast.success(t('messages.bank_account_updated'));
      } else {
        // Include company field in the request data
        const bankAccountData = {
          ...formData,
          company: company.code, // Explicitly add the company reference
        };
        await companiesApi.createBankAccount(company.code, bankAccountData);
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
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>
          {isEdit ? t('bank.edit_title') : t('bank.add_title')}
        </DialogTitle>
        <DialogDescription>
          {isEdit ? t('bank.edit_description') : t('bank.add_description')}
        </DialogDescription>
      </DialogHeader>

      {error && (
        <div className="bg-destructive/15 text-destructive p-3 rounded-md text-sm mb-4">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 py-4">
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="code">{t('bank.code')} *</Label>
          <Input
            id="code"
            name="code"
            value={formData.code || ''}
            onChange={handleInputChange}
            placeholder={t('bank.code_placeholder')}
            disabled={isEdit}
            required
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="name">{t('bank.name')} *</Label>
          <Input
            id="name"
            name="name"
            value={formData.name || ''}
            onChange={handleInputChange}
            placeholder={t('bank.name_placeholder')}
            required
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="bank_name">{t('bank.bank_name')} *</Label>
          <Input
            id="bank_name"
            name="bank_name"
            value={formData.bank_name || ''}
            onChange={handleInputChange}
            placeholder={t('bank.bank_name_placeholder')}
            required
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="account_number">{t('bank.account_number')} *</Label>
          <Input
            id="account_number"
            name="account_number"
            value={formData.account_number || ''}
            onChange={handleInputChange}
            placeholder={t('bank.account_number_placeholder')}
            required
          />
        </div>
        <div className="flex flex-col space-y-1.5 col-span-2">
          <Label htmlFor="gl_account">{t('bank.gl_account')}</Label>
          <Select
            value={formData.gl_account || NO_GL_ACCOUNT}
            onValueChange={(value) =>
              setFormData({
                ...formData,
                gl_account: value === NO_GL_ACCOUNT ? null : value,
              })
            }>
            <SelectTrigger id="gl_account">
              <SelectValue placeholder={t('bank.gl_account_placeholder')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_GL_ACCOUNT}>{t('bank.gl_account_none')}</SelectItem>
              {bankGlAccounts.map((account) => (
                <SelectItem key={account.code} value={account.code}>
                  {account.code} {account.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{t('bank.gl_account_help')}</p>
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="branch">{t('bank.branch')}</Label>
          <Input
            id="branch"
            name="branch"
            value={formData.branch || ''}
            onChange={handleInputChange}
            placeholder={t('bank.branch_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="swift_code">{t('bank.swift_code')}</Label>
          <Input
            id="swift_code"
            name="swift_code"
            value={formData.swift_code || ''}
            onChange={handleInputChange}
            placeholder={t('bank.swift_code_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="bank_address_street">
            {t('bank.bank_address_street')}
          </Label>
          <Input
            id="bank_address_street"
            name="bank_address_street"
            value={formData.bank_address_street || ''}
            onChange={handleInputChange}
            placeholder={t('bank.bank_address_street_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="bank_address_city">
            {t('bank.bank_address_city')}
          </Label>
          <Input
            id="bank_address_city"
            name="bank_address_city"
            value={formData.bank_address_city || ''}
            onChange={handleInputChange}
            placeholder={t('bank.bank_address_city_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="bank_address_postal_code">
            {t('bank.bank_address_postal_code')}
          </Label>
          <Input
            id="bank_address_postal_code"
            name="bank_address_postal_code"
            value={formData.bank_address_postal_code || ''}
            onChange={handleInputChange}
            placeholder={t('bank.bank_address_postal_code_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="bank_address_country">
            {t('bank.bank_address_country')}
          </Label>
          <Input
            id="bank_address_country"
            name="bank_address_country"
            value={formData.bank_address_country || ''}
            onChange={handleInputChange}
            placeholder={t('bank.bank_address_country_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="currency">{t('bank.currency')} *</Label>
          <Select
            value={formData.currency || ''}
            onValueChange={(value) => handleSelectChange('currency', value)}>
            <SelectTrigger id="currency">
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
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="is_default_account">
            {t('bank.is_default_account')}
          </Label>
          <Select
            value={formData.is_default_account ? 'true' : 'false'}
            onValueChange={(value) =>
              handleSelectChange('is_default_account', value)
            }>
            <SelectTrigger id="is_default_account">
              <SelectValue placeholder={t('bank.select')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{tSettings('common.yes')}</SelectItem>
              <SelectItem value="false">{tSettings('common.no')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="is_active">{tSettings('common.status')}</Label>
          <Select
            value={formData.is_active ? 'true' : 'false'}
            onValueChange={(value) => handleSelectChange('is_active', value)}>
            <SelectTrigger id="is_active">
              <SelectValue placeholder={t('bank.select_status')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{tSettings('common.active')}</SelectItem>
              <SelectItem value="false">
                {tSettings('common.inactive')}
              </SelectItem>
            </SelectContent>
          </Select>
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
          {isSubmitting ? (
            <>
              <Loader className="mr-2 h-4 w-4" />
              {isEdit
                ? tSettings('common.updating')
                : tSettings('common.creating')}
            </>
          ) : isEdit ? (
            t('bank.edit_title')
          ) : (
            t('bank.add_title')
          )}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

// Delete Bank Account Dialog Component
interface DeleteBankAccountDialogProps {
  company: Company | null;
  bankAccount: CompanyBankAccount | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

function DeleteBankAccountDialog({
  company,
  bankAccount,
  isOpen,
  onOpenChange,
  onSuccess,
}: DeleteBankAccountDialogProps) {
  const { t } = useTranslation('companies');
  const { t: tSettings } = useTranslation('settings');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!company || !bankAccount) return;

    setIsDeleting(true);
    try {
      await companiesApi.deleteBankAccount(company.code, bankAccount.code);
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
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('bank.confirm_delete_title')}</AlertDialogTitle>
        <AlertDialogDescription>
          {t('bank.confirm_delete_description', {
            name: bankAccount?.name,
            code: bankAccount?.code,
          })}
        </AlertDialogDescription>
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={isDeleting}>
          {tSettings('common.cancel')}
        </AlertDialogCancel>
        <AlertDialogAction
          onClick={handleDelete}
          disabled={isDeleting}
          className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
          {isDeleting ? (
            <>
              <Loader className="mr-2 h-4 w-4" />
              {tSettings('common.deleting')}
            </>
          ) : (
            tSettings('common.delete')
          )}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}

// Manage Bank Accounts Dialog Component
interface ManageBankAccountsDialogProps {
  company: Company | null;
  currencies: Currency[];
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ManageBankAccountsDialog({
  company,
  currencies,
  isOpen,
  onOpenChange,
}: ManageBankAccountsDialogProps) {
  const { t } = useTranslation('companies');
  const { t: tSettings } = useTranslation('settings');
  const [bankAccounts, setBankAccounts] = useState<CompanyBankAccount[]>([]);
  const [loading, setLoading] = useState(false);

  // Dialog states
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedBankAccount, setSelectedBankAccount] =
    useState<CompanyBankAccount | null>(null);
  const [isEdit, setIsEdit] = useState(false);

  useEffect(() => {
    if (isOpen && company) {
      fetchCompanyBankAccounts();
    }
  }, [isOpen, company]);

  const fetchCompanyBankAccounts = async () => {
    if (!company) return;

    setLoading(true);
    try {
      const data = await companiesApi.getBankAccounts(company.code);
      setBankAccounts(data);
    } catch (error) {
      console.error('Error loading bank accounts:', error);
      toast.error(t('messages.bank_account_load_error'));
    } finally {
      setLoading(false);
    }
  };

  const handleAddBankAccount = () => {
    setSelectedBankAccount(null);
    setIsEdit(false);
    setFormDialogOpen(true);
  };

  const handleEditBankAccount = (bankAccount: CompanyBankAccount) => {
    setSelectedBankAccount(bankAccount);
    setIsEdit(true);
    setFormDialogOpen(true);
  };

  const handleDeleteBankAccount = (bankAccount: CompanyBankAccount) => {
    setSelectedBankAccount(bankAccount);
    setDeleteDialogOpen(true);
  };

  return (
    <>
      <Dialog
        open={isOpen}
        onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-screen overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('bank.manage_title')}</DialogTitle>
            <DialogDescription>
              {t('bank.manage_description')} {company?.name}
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-between items-center mb-4">
            <span className="text-sm text-muted-foreground">
              {bankAccounts.length} {t('bank.accounts_found')}
            </span>
            <Button onClick={handleAddBankAccount}>
              <Plus className="h-4 w-4 mr-2" />
              {t('bank.add')}
            </Button>
          </div>

          {loading ? (
            <div className="flex justify-center items-center py-8">
              <Loader size="lg" />
            </div>
          ) : bankAccounts.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {t('bank.no_accounts_help')}
            </div>
          ) : (
            <div className="rounded-md border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('bank.code')}</TableHead>
                    <TableHead>{t('bank.name')}</TableHead>
                    <TableHead>{t('bank.bank_name')}</TableHead>
                    <TableHead>{t('bank.account_number')}</TableHead>
                    <TableHead>{t('bank.gl_account')}</TableHead>
                    <TableHead>{t('bank.currency')}</TableHead>
                    <TableHead>{t('bank.default')}</TableHead>
                    <TableHead>{tSettings('common.status')}</TableHead>
                    <TableHead className="text-right">
                      {tSettings('common.actions')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {bankAccounts.map((account) => (
                    <TableRow key={account.code}>
                      <TableCell>{account.code}</TableCell>
                      <TableCell>{account.name}</TableCell>
                      <TableCell>{account.bank_name}</TableCell>
                      <TableCell>{account.account_number}</TableCell>
                      <TableCell>
                        {account.gl_account
                          ? `${account.gl_account} ${account.gl_account_name || ''}`
                          : '—'}
                      </TableCell>
                      <TableCell>{account.currency}</TableCell>
                      <TableCell>
                        {account.is_default_account
                          ? tSettings('common.yes')
                          : tSettings('common.no')}
                      </TableCell>
                      <TableCell>
                        {account.is_active
                          ? tSettings('common.active')
                          : tSettings('common.inactive')}
                      </TableCell>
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
                              <Edit className="h-4 w-4 mr-2" />
                              {tSettings('common.edit')}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => handleDeleteBankAccount(account)}>
                              <Trash2 className="h-4 w-4 mr-2" />
                              {tSettings('common.delete')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Bank Account Form Dialog */}
      <Dialog
        open={formDialogOpen}
        onOpenChange={setFormDialogOpen}>
        <BankAccountFormDialog
          company={company}
          bankAccount={selectedBankAccount}
          currencies={currencies}
          isOpen={formDialogOpen}
          onOpenChange={setFormDialogOpen}
          onSuccess={fetchCompanyBankAccounts}
          isEdit={isEdit}
        />
      </Dialog>

      {/* Bank Account Delete Dialog */}
      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}>
        <DeleteBankAccountDialog
          company={company}
          bankAccount={selectedBankAccount}
          isOpen={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          onSuccess={fetchCompanyBankAccounts}
        />
      </AlertDialog>
    </>
  );
}
