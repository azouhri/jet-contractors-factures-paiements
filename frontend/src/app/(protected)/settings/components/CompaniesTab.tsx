import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';

// UI Components
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Loader } from '@/components/ui/loader';
import {
  MoreHorizontal,
  Edit,
  Trash2,
  Eye,
  Users,
  CreditCard,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

// Custom dialogs
import { ManageContactsDialog } from './dialogs/CompanyContactsDialog';
import { ManageBankAccountsDialog } from './dialogs/CompanyBankAccountsDialog';

// API
import {
  companiesApi,
  currenciesApi,
  Company,
} from '../../../../lib/invoicingApi';

export function CompaniesTab() {
  const { t } = useTranslation('companies');
  const { t: tSettings } = useTranslation('settings');

  // State for companies
  const [companies, setCompanies] = useState<Company[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // State for currencies
  const [currencies, setCurrencies] = useState<any[]>([]);

  // State for company contacts and bank accounts
  const [companyContacts, setCompanyContacts] = useState<any[]>([]);
  const [companyBankAccounts, setCompanyBankAccounts] = useState<any[]>([]);
  const [loadingContacts, setLoadingContacts] = useState<boolean>(false);
  const [loadingBankAccounts, setLoadingBankAccounts] =
    useState<boolean>(false);

  // Dialog states
  const [openCreateDialog, setOpenCreateDialog] = useState<boolean>(false);
  const [openEditDialog, setOpenEditDialog] = useState<boolean>(false);
  const [openViewDialog, setOpenViewDialog] = useState<boolean>(false);
  const [openDeleteDialog, setOpenDeleteDialog] = useState<boolean>(false);

  // Dialog states for separate contact and bank account management
  const [openManageContactsDialog, setOpenManageContactsDialog] =
    useState<boolean>(false);
  const [openManageBankAccountsDialog, setOpenManageBankAccountsDialog] =
    useState<boolean>(false);

  // Selected items for operations
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);

  // Form state for create/edit
  const [formData, setFormData] = useState<Partial<Company>>({
    code: '',
    name: '',
    legal_name: '',
    tax_id: '',
    vat_number: '',
    address_street: '',
    address_city: '',
    address_postal_code: '',
    address_country: '',
    currency: '',
    is_active: true,
  });

  // Load companies and currencies on component mount
  useEffect(() => {
    fetchCompanies();
    fetchCurrencies();
  }, []);

  // Fetch companies from API
  const fetchCompanies = async () => {
    setLoading(true);
    try {
      const data = await companiesApi.getAll();
      console.log('Company data from API:', data);
      setCompanies(data);
    } catch (error) {
      toast.error(t('messages.load_error'));
      console.error('Error loading companies:', error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch currencies from API
  const fetchCurrencies = async () => {
    try {
      const data = await currenciesApi.getAll();
      setCurrencies(data);
    } catch (error) {
      toast.error(t('messages.load_error'));
      console.error('Error loading currencies:', error);
    }
  };

  // Handle input changes for company form
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  // Handle number input changes
  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value === '' ? '' : Number(value),
    });
  };

  // Handle select changes for dropdown fields
  const handleSelectChange = (name: string, value: string) => {
    if (name === 'is_active') {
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

  // Create a new company
  const createCompany = async () => {
    try {
      await companiesApi.create(formData);
      toast.success(t('messages.created'));
      setOpenCreateDialog(false);
      fetchCompanies();
    } catch (error) {
      console.error('Error creating company:', error);
      let errorMessage = t('messages.create_error');

      if ((error as any)?.errorDetails) {
        const details = (error as any).errorDetails;
        errorMessage += ': ';

        // Format error details
        Object.entries(details).forEach(([key, value]) => {
          if (Array.isArray(value)) {
            errorMessage += `${key}: ${value.join(', ')}. `;
          }
        });
      }

      toast.error(errorMessage);
    }
  };

  // Update an existing company
  const updateCompany = async () => {
    if (!selectedCompany) return;

    try {
      await companiesApi.update(selectedCompany.code, formData);
      toast.success(t('messages.updated'));
      setOpenEditDialog(false);
      fetchCompanies();
    } catch (error) {
      console.error('Error updating company:', error);
      toast.error(t('messages.update_error'));
    }
  };

  // Delete a company
  const deleteCompany = async () => {
    if (!selectedCompany) return;

    try {
      await companiesApi.delete(selectedCompany.code);
      toast.success(t('messages.deleted'));
      setOpenDeleteDialog(false);
      fetchCompanies();
    } catch (error) {
      console.error('Error deleting company:', error);
      toast.error(t('messages.delete_error'));
    }
  };

  // View company details
  const handleViewCompany = (company: Company) => {
    setSelectedCompany(company);
    fetchCompanyContacts(company.code);
    fetchCompanyBankAccounts(company.code);
    setOpenViewDialog(true);
  };

  // Fetch company contacts
  const fetchCompanyContacts = async (companyCode: string) => {
    setLoadingContacts(true);
    try {
      const data = await companiesApi.getContacts(companyCode);
      setCompanyContacts(data);
    } catch (error) {
      console.error('Error loading company contacts:', error);
      toast.error(t('messages.load_error'));
    } finally {
      setLoadingContacts(false);
    }
  };

  // Fetch company bank accounts
  const fetchCompanyBankAccounts = async (companyCode: string) => {
    setLoadingBankAccounts(true);
    try {
      const data = await companiesApi.getBankAccounts(companyCode);
      setCompanyBankAccounts(data);
    } catch (error) {
      console.error('Error loading company bank accounts:', error);
      toast.error(t('messages.load_error'));
    } finally {
      setLoadingBankAccounts(false);
    }
  };

  // Edit company
  const handleEditCompany = (company: Company) => {
    setSelectedCompany(company);
    setFormData({
      ...company,
    });
    setOpenEditDialog(true);
  };

  // Delete company
  const handleDeleteCompany = (company: Company) => {
    setSelectedCompany(company);
    setOpenDeleteDialog(true);
  };

  // Create company
  const handleCreateCompany = () => {
    setFormData({
      code: '',
      name: '',
      legal_name: '',
      tax_id: '',
      vat_number: '',
      address_street: '',
      address_city: '',
      address_postal_code: '',
      address_country: '',
      currency: '',
      is_active: true,
    });
    setOpenCreateDialog(true);
  };

  // Handle manage contacts
  const handleManageContacts = (company: Company) => {
    setSelectedCompany(company);
    setOpenManageContactsDialog(true);
  };

  // Handle manage bank accounts
  const handleManageBankAccounts = (company: Company) => {
    setSelectedCompany(company);
    setOpenManageBankAccountsDialog(true);
  };

  return (
    <div>
      {loading ? (
        <div className="flex justify-center items-center py-8">
          <Loader size="lg" />
        </div>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('table.code')}</TableHead>
                <TableHead>{t('table.name')}</TableHead>
                <TableHead>{t('table.legal_name')}</TableHead>
                <TableHead>{t('table.tax_id')}</TableHead>
                <TableHead>{t('table.currency')}</TableHead>
                <TableHead>{t('table.country')}</TableHead>
                <TableHead>{t('table.status')}</TableHead>
                <TableHead className="text-right">
                  {tSettings('common.actions')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {companies.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={8}
                    className="h-24 text-center">
                    {t('no_companies')}
                  </TableCell>
                </TableRow>
              ) : (
                companies.map((company) => (
                  <TableRow key={company.code}>
                    <TableCell className="font-medium">
                      {company.code}
                    </TableCell>
                    <TableCell>{company.name}</TableCell>
                    <TableCell>{company.legal_name}</TableCell>
                    <TableCell>{company.tax_id}</TableCell>
                    <TableCell>{company.currency}</TableCell>
                    <TableCell>{company.address_country}</TableCell>
                    <TableCell>
                      <Badge
                        variant={company.is_active ? 'default' : 'destructive'}>
                        {company.is_active
                          ? tSettings('common.active')
                          : tSettings('common.inactive')}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            className="h-8 w-8 p-0">
                            <span className="sr-only">{tSettings('common.open_menu')}</span>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => handleViewCompany(company)}>
                            <Eye className="h-4 w-4 mr-2" />
                            {t('view_details')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleEditCompany(company)}>
                            <Edit className="h-4 w-4 mr-2" />
                            {t('edit_company')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleManageContacts(company)}>
                            <Users className="h-4 w-4 mr-2" />
                            {t('manage_contacts')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleManageBankAccounts(company)}>
                            <CreditCard className="h-4 w-4 mr-2" />
                            {t('manage_bank_accounts')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-destructive"
                            onClick={() => handleDeleteCompany(company)}>
                            <Trash2 className="h-4 w-4 mr-2" />
                            {t('delete_company')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      {/* Create Company Dialog */}
      <Dialog
        open={openCreateDialog}
        onOpenChange={setOpenCreateDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('add_company')}</DialogTitle>
            <DialogDescription>{t('form.enter_details')}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="code">{t('form.code')}</Label>
              <Input
                id="code"
                name="code"
                value={formData.code || ''}
                onChange={handleInputChange}
                placeholder={t('form.code_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="name">{t('form.name')}</Label>
              <Input
                id="name"
                name="name"
                value={formData.name || ''}
                onChange={handleInputChange}
                placeholder={t('form.name_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="legal_name">{t('form.legal_name')}</Label>
              <Input
                id="legal_name"
                name="legal_name"
                value={formData.legal_name || ''}
                onChange={handleInputChange}
                placeholder={t('form.legal_name_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="tax_id">{t('form.tax_id')}</Label>
              <Input
                id="tax_id"
                name="tax_id"
                value={formData.tax_id || ''}
                onChange={handleInputChange}
                placeholder={t('form.tax_id_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="vat_number">{t('form.vat_number')}</Label>
              <Input
                id="vat_number"
                name="vat_number"
                value={formData.vat_number || ''}
                onChange={handleInputChange}
                placeholder={t('form.vat_number_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="currency">{t('form.currency')}</Label>
              <Select
                value={formData.currency || ''}
                onValueChange={(value) =>
                  handleSelectChange('currency', value)
                }>
                <SelectTrigger id="currency">
                  <SelectValue placeholder={t('form.currency_placeholder')} />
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
              <Label htmlFor="address_street">{t('form.address_street')}</Label>
              <Input
                id="address_street"
                name="address_street"
                value={formData.address_street || ''}
                onChange={handleInputChange}
                placeholder={t('form.address_street_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="address_city">{t('form.address_city')}</Label>
              <Input
                id="address_city"
                name="address_city"
                value={formData.address_city || ''}
                onChange={handleInputChange}
                placeholder={t('form.address_city_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="address_postal_code">
                {t('form.address_postal_code')}
              </Label>
              <Input
                id="address_postal_code"
                name="address_postal_code"
                value={formData.address_postal_code || ''}
                onChange={handleInputChange}
                placeholder={t('form.address_postal_code_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="address_country">
                {t('form.address_country')}
              </Label>
              <Input
                id="address_country"
                name="address_country"
                value={formData.address_country || ''}
                onChange={handleInputChange}
                placeholder={t('form.address_country_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="is_active">{t('form.status')}</Label>
              <Select
                value={formData.is_active ? 'true' : 'false'}
                onValueChange={(value) =>
                  handleSelectChange('is_active', value)
                }>
                <SelectTrigger id="is_active">
                  <SelectValue placeholder={t('form.status_placeholder')} />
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
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenCreateDialog(false)}>
              {tSettings('common.cancel')}
            </Button>
            <Button onClick={createCompany}>{tSettings('common.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Company Dialog */}
      <Dialog
        open={openEditDialog}
        onOpenChange={setOpenEditDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('edit_company')}</DialogTitle>
            <DialogDescription>{t('form.enter_details')}</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-code">{t('form.code')}</Label>
              <Input
                id="edit-code"
                name="code"
                value={formData.code || ''}
                onChange={handleInputChange}
                disabled
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-name">{t('form.name')}</Label>
              <Input
                id="edit-name"
                name="name"
                value={formData.name || ''}
                onChange={handleInputChange}
                placeholder={t('form.name_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-legal_name">{t('form.legal_name')}</Label>
              <Input
                id="edit-legal_name"
                name="legal_name"
                value={formData.legal_name || ''}
                onChange={handleInputChange}
                placeholder={t('form.legal_name_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-tax_id">{t('form.tax_id')}</Label>
              <Input
                id="edit-tax_id"
                name="tax_id"
                value={formData.tax_id || ''}
                onChange={handleInputChange}
                placeholder={t('form.tax_id_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-vat_number">{t('form.vat_number')}</Label>
              <Input
                id="edit-vat_number"
                name="vat_number"
                value={formData.vat_number || ''}
                onChange={handleInputChange}
                placeholder={t('form.vat_number_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-currency">{t('form.currency')}</Label>
              <Select
                value={formData.currency || ''}
                onValueChange={(value) =>
                  handleSelectChange('currency', value)
                }>
                <SelectTrigger id="edit-currency">
                  <SelectValue placeholder={t('form.currency_placeholder')} />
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
              <Label htmlFor="edit-address_street">
                {t('form.address_street')}
              </Label>
              <Input
                id="edit-address_street"
                name="address_street"
                value={formData.address_street || ''}
                onChange={handleInputChange}
                placeholder={t('form.address_street_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-address_city">
                {t('form.address_city')}
              </Label>
              <Input
                id="edit-address_city"
                name="address_city"
                value={formData.address_city || ''}
                onChange={handleInputChange}
                placeholder={t('form.address_city_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-address_postal_code">
                {t('form.address_postal_code')}
              </Label>
              <Input
                id="edit-address_postal_code"
                name="address_postal_code"
                value={formData.address_postal_code || ''}
                onChange={handleInputChange}
                placeholder={t('form.address_postal_code_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-address_country">
                {t('form.address_country')}
              </Label>
              <Input
                id="edit-address_country"
                name="address_country"
                value={formData.address_country || ''}
                onChange={handleInputChange}
                placeholder={t('form.address_country_placeholder')}
              />
            </div>
            <div className="flex flex-col space-y-1.5">
              <Label htmlFor="edit-is_active">{t('form.status')}</Label>
              <Select
                value={formData.is_active ? 'true' : 'false'}
                onValueChange={(value) =>
                  handleSelectChange('is_active', value)
                }>
                <SelectTrigger id="edit-is_active">
                  <SelectValue placeholder={t('form.status_placeholder')} />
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
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenEditDialog(false)}>
              {tSettings('common.cancel')}
            </Button>
            <Button onClick={updateCompany}>{tSettings('common.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Company Dialog */}
      <Dialog
        open={openViewDialog}
        onOpenChange={setOpenViewDialog}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t('view_details')}</DialogTitle>
            <DialogDescription>
              {tSettings('common.view_details_for')} {selectedCompany?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 py-4">
            {selectedCompany && (
              <>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('table.code')}:</Label>
                  <p>{selectedCompany.code}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('table.name')}:</Label>
                  <p>{selectedCompany.name}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('table.legal_name')}:</Label>
                  <p>{selectedCompany.legal_name}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('table.tax_id')}:</Label>
                  <p>{selectedCompany.tax_id || '-'}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('table.vat_number')}:</Label>
                  <p>{selectedCompany.vat_number || '-'}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('table.currency')}:</Label>
                  <p>{selectedCompany.currency}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('form.address_street')}:</Label>
                  <p>{selectedCompany.address_street || '-'}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('form.address_city')}:</Label>
                  <p>{selectedCompany.address_city || '-'}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('form.address_postal_code')}:</Label>
                  <p>{selectedCompany.address_postal_code || '-'}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('form.address_country')}:</Label>
                  <p>{selectedCompany.address_country || '-'}</p>
                </div>
                <div className="flex flex-col space-y-1.5">
                  <Label>{t('table.status')}:</Label>
                  <p>
                    {selectedCompany.is_active
                      ? tSettings('common.active')
                      : tSettings('common.inactive')}
                  </p>
                </div>
              </>
            )}
          </div>
          <DialogFooter className="flex justify-between">
            <div className="flex gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setOpenViewDialog(false);
                  handleManageContacts(selectedCompany!);
                }}>
                <Users className="h-4 w-4 mr-2" />
                {t('manage_contacts')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setOpenViewDialog(false);
                  handleManageBankAccounts(selectedCompany!);
                }}>
                <CreditCard className="h-4 w-4 mr-2" />
                {t('manage_bank_accounts')}
              </Button>
            </div>
            <Button onClick={() => setOpenViewDialog(false)}>
              {tSettings('common.close')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={openDeleteDialog}
        onOpenChange={setOpenDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {tSettings('common.confirm_delete')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t('messages.confirm_delete', {
                name: selectedCompany?.name || '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tSettings('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={deleteCompany}>
              {t('delete_company')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Manage Contacts Dialog */}
      <ManageContactsDialog
        company={selectedCompany}
        isOpen={openManageContactsDialog}
        onOpenChange={setOpenManageContactsDialog}
      />

      {/* Manage Bank Accounts Dialog */}
      <ManageBankAccountsDialog
        company={selectedCompany}
        currencies={currencies}
        isOpen={openManageBankAccountsDialog}
        onOpenChange={setOpenManageBankAccountsDialog}
      />
    </div>
  );
}
