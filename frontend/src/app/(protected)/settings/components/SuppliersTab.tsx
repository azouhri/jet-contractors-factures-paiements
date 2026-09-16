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
  Plus,
  MoreHorizontal,
  Edit,
  Trash2,
  Upload,
  FileText,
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
import { Switch } from '@/components/ui/switch';

// Custom dialogs
import { ManageContactsDialog } from './dialogs/ContactsDialog';
import { ManageBankAccountsDialog } from './dialogs/BankAccountsDialog';

// API
import {
  suppliersApi,
  currenciesApi,
  glAccountsApi,
  Supplier,
} from '../../../../lib/invoicingApi';

// Define interface for batch import response
interface BatchImportResponse {
  success: boolean;
  created: number;
  updated: number;
  errors: { row: number; message: string }[];
  row_results: { row: number; result: string; message?: string }[];
}

export function SuppliersTab() {
  const { t } = useTranslation('suppliers');
  const { t: tSettings } = useTranslation('settings');

  // State for suppliers
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // State for currencies and GL accounts
  const [currencies, setCurrencies] = useState<any[]>([]);
  const [glAccounts, setGlAccounts] = useState<any[]>([]);

  // State for supplier contacts and bank accounts
  const [supplierContacts, setSupplierContacts] = useState<any[]>([]);
  const [supplierBankAccounts, setSupplierBankAccounts] = useState<any[]>([]);
  const [loadingContacts, setLoadingContacts] = useState<boolean>(false);
  const [loadingBankAccounts, setLoadingBankAccounts] =
    useState<boolean>(false);

  // Dialog states
  const [openCreateDialog, setOpenCreateDialog] = useState<boolean>(false);
  const [openEditDialog, setOpenEditDialog] = useState<boolean>(false);
  const [openViewDialog, setOpenViewDialog] = useState<boolean>(false);
  const [openDeleteDialog, setOpenDeleteDialog] = useState<boolean>(false);

  // Dialog states for contacts and bank accounts
  const [openContactDialog, setOpenContactDialog] = useState<boolean>(false);
  const [openContactEditDialog, setOpenContactEditDialog] =
    useState<boolean>(false);
  const [openContactDeleteDialog, setOpenContactDeleteDialog] =
    useState<boolean>(false);
  const [openBankAccountDialog, setOpenBankAccountDialog] =
    useState<boolean>(false);
  const [openBankAccountEditDialog, setOpenBankAccountEditDialog] =
    useState<boolean>(false);
  const [openBankAccountDeleteDialog, setOpenBankAccountDeleteDialog] =
    useState<boolean>(false);

  // Dialog states for separate contact and bank account management
  const [openManageContactsDialog, setOpenManageContactsDialog] =
    useState<boolean>(false);
  const [openManageBankAccountsDialog, setOpenManageBankAccountsDialog] =
    useState<boolean>(false);

  // Selected items for operations
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(
    null
  );
  const [selectedContact, setSelectedContact] = useState<any | null>(null);
  const [selectedBankAccount, setSelectedBankAccount] = useState<any | null>(
    null
  );

  // Form state for create/edit
  const [formData, setFormData] = useState<Partial<Supplier>>({
    code: '',
    legal_name: '',
    vat_number: '',
    address_street: '',
    address_city: '',
    address_postal_code: '',
    address_country: '',
    currency: '',
    default_gl: '',
    payment_terms: 30,
    payment_terms_eom: false,
    is_active: true,
  });

  // Form state for contact create/edit
  const [contactFormData, setContactFormData] = useState({
    first_name: '',
    last_name: '',
    position: '',
    department: '',
    email: '',
    phone: '',
    mobile: '',
    is_primary: false,
    is_active: true,
  });

  // Form state for bank account create/edit
  const [bankAccountFormData, setBankAccountFormData] = useState({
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

  // Load suppliers, currencies and GL accounts on component mount
  useEffect(() => {
    fetchSuppliers();
    fetchCurrencies();
    fetchGLAccounts();
  }, []);

  // Fetch suppliers from API
  const fetchSuppliers = async () => {
    setLoading(true);
    try {
      const data = await suppliersApi.getAll();
      console.log('Supplier data from API:', data);
      setSuppliers(data);
    } catch (error) {
      toast.error(t('messages.load_error'));
      console.error('Error loading suppliers:', error);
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
      toast.error(t('messages.currencies_load_error'));
      console.error('Error loading currencies:', error);
    }
  };

  // Fetch GL accounts from API
  const fetchGLAccounts = async () => {
    try {
      const data = await glAccountsApi.getAll();
      setGlAccounts(data);
    } catch (error) {
      toast.error(t('messages.gl_accounts_load_error'));
      console.error('Error loading GL accounts:', error);
    }
  };

  // Handle input change for form fields
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  // Handle number input change
  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value === '' ? '' : Number(value),
    });
  };

  // Handle select change for dropdowns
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

  // Create a new supplier
  const createSupplier = async () => {
    try {
      console.log('Creating supplier with data:', formData);
      await suppliersApi.create(formData);

      toast.success(t('messages.created'));
      setOpenCreateDialog(false);

      // Reset form
      setFormData({
        code: '',
        legal_name: '',
        vat_number: '',
        address_street: '',
        address_city: '',
        address_postal_code: '',
        address_country: '',
        currency: '',
        default_gl: '',
        payment_terms: 30,
        payment_terms_eom: false,
        is_active: true,
      });

      // Refresh suppliers list
      fetchSuppliers();
    } catch (error) {
      console.error('Error creating supplier:', error);
      toast.error(t('messages.create_error'));
    }
  };

  // Update a supplier
  const updateSupplier = async () => {
    if (!selectedSupplier) return;

    try {
      console.log('Updating supplier with data:', formData);
      await suppliersApi.update(selectedSupplier.code, formData);

      toast.success(t('messages.updated'));
      setOpenEditDialog(false);
      // Refresh suppliers list
      fetchSuppliers();
    } catch (error) {
      toast.error(t('messages.update_error'));
      console.error('Error updating supplier:', error);
    }
  };

  // Delete a supplier
  const deleteSupplier = async () => {
    if (!selectedSupplier) return;

    try {
      await suppliersApi.delete(selectedSupplier.code);
      toast.success(t('messages.deleted'));
      setOpenDeleteDialog(false);
      // Refresh suppliers list
      fetchSuppliers();
    } catch (error) {
      toast.error(t('messages.delete_error'));
      console.error('Error deleting supplier:', error);
    }
  };

  // Open the view dialog with supplier details
  const handleViewSupplier = (supplier: Supplier) => {
    setSelectedSupplier(supplier);
    setOpenViewDialog(true);
    fetchSupplierContacts(supplier.code);
    fetchSupplierBankAccounts(supplier.code);
  };

  // Fetch supplier contacts
  const fetchSupplierContacts = async (supplierCode: string) => {
    setLoadingContacts(true);
    try {
      const data = await suppliersApi.getContacts(supplierCode);
      setSupplierContacts(data);
    } catch (error) {
      toast.error(t('messages.contact_load_error'));
      console.error('Error loading supplier contacts:', error);
    } finally {
      setLoadingContacts(false);
    }
  };

  // Fetch supplier bank accounts
  const fetchSupplierBankAccounts = async (supplierCode: string) => {
    setLoadingBankAccounts(true);
    try {
      const data = await suppliersApi.getBankAccounts(supplierCode);
      setSupplierBankAccounts(data);
    } catch (error) {
      toast.error(t('messages.bank_account_load_error'));
      console.error('Error loading supplier bank accounts:', error);
    } finally {
      setLoadingBankAccounts(false);
    }
  };

  // Open the edit dialog with supplier details
  const handleEditSupplier = (supplier: Supplier) => {
    console.log('Editing supplier:', supplier);
    setSelectedSupplier(supplier);
    setFormData({
      ...supplier,
    });
    setOpenEditDialog(true);
  };

  // Open the delete confirmation dialog
  const handleDeleteSupplier = (supplier: Supplier) => {
    setSelectedSupplier(supplier);
    setOpenDeleteDialog(true);
  };

  // Handle opening the create dialog
  const handleCreateSupplier = () => {
    // Reset form
    setFormData({
      code: '',
      legal_name: '',
      vat_number: '',
      address_street: '',
      address_city: '',
      address_postal_code: '',
      address_country: '',
      currency: '',
      default_gl: '',
      payment_terms: 30,
      is_active: true,
    });
    setOpenCreateDialog(true);
  };

  // Handle opening the manage contacts dialog
  const handleManageContacts = (supplier: Supplier) => {
    setSelectedSupplier(supplier);
    fetchSupplierContacts(supplier.code);
    setOpenManageContactsDialog(true);
  };

  // Handle opening the manage bank accounts dialog
  const handleManageBankAccounts = (supplier: Supplier) => {
    setSelectedSupplier(supplier);
    fetchSupplierBankAccounts(supplier.code);
    setOpenManageBankAccountsDialog(true);
  };

  // Handle contact form input change
  const handleContactInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setContactFormData({
      ...contactFormData,
      [name]: value,
    });
  };

  // Handle contact select change
  const handleContactSelectChange = (name: string, value: string) => {
    if (name === 'is_primary' || name === 'is_active') {
      setContactFormData({
        ...contactFormData,
        [name]: value === 'true',
      });
    } else {
      setContactFormData({
        ...contactFormData,
        [name]: value,
      });
    }
  };

  // Handle add contact
  const handleAddContact = () => {
    if (!selectedSupplier) return;

    setContactFormData({
      first_name: '',
      last_name: '',
      position: '',
      department: '',
      email: '',
      phone: '',
      mobile: '',
      is_primary: false,
      is_active: true,
    });
    setOpenContactDialog(true);
  };

  // Handle edit contact
  const handleEditContact = (contact: any) => {
    setSelectedContact(contact);
    setContactFormData({
      first_name: contact.first_name,
      last_name: contact.last_name,
      position: contact.position || '',
      department: contact.department || '',
      email: contact.email || '',
      phone: contact.phone || '',
      mobile: contact.mobile || '',
      is_primary: contact.is_primary,
      is_active: contact.is_active,
    });
    setOpenContactEditDialog(true);
  };

  // Handle delete contact
  const handleDeleteContact = (contact: any) => {
    setSelectedContact(contact);
    setOpenContactDeleteDialog(true);
  };

  // Create contact
  const createContact = async () => {
    if (!selectedSupplier) return;

    try {
      await suppliersApi.createContact(selectedSupplier.code, contactFormData);
      toast.success(t('messages.contact_created'));
      setOpenContactDialog(false);

      // Refresh contacts
      fetchSupplierContacts(selectedSupplier.code);
    } catch (error) {
      toast.error(t('messages.contact_create_error'));
      console.error('Error creating contact:', error);
    }
  };

  // Update contact
  const updateContact = async () => {
    if (!selectedSupplier || !selectedContact) return;

    try {
      await suppliersApi.updateContact(
        selectedSupplier.code,
        selectedContact.id,
        contactFormData
      );
      toast.success(t('messages.contact_updated'));
      setOpenContactEditDialog(false);

      // Refresh contacts
      fetchSupplierContacts(selectedSupplier.code);
    } catch (error) {
      toast.error(t('messages.contact_update_error'));
      console.error('Error updating contact:', error);
    }
  };

  // Delete contact
  const deleteContact = async () => {
    if (!selectedSupplier || !selectedContact) return;

    try {
      await suppliersApi.deleteContact(
        selectedSupplier.code,
        selectedContact.id
      );
      toast.success(t('messages.contact_deleted'));
      setOpenContactDeleteDialog(false);

      // Refresh contacts
      fetchSupplierContacts(selectedSupplier.code);
    } catch (error) {
      toast.error(t('messages.contact_delete_error'));
      console.error('Error deleting contact:', error);
    }
  };

  // Handle bank account form input change
  const handleBankAccountInputChange = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const { name, value } = e.target;
    setBankAccountFormData({
      ...bankAccountFormData,
      [name]: value,
    });
  };

  // Handle bank account select change
  const handleBankAccountSelectChange = (name: string, value: string) => {
    if (name === 'is_default' || name === 'is_active') {
      setBankAccountFormData({
        ...bankAccountFormData,
        [name]: value === 'true',
      });
    } else {
      setBankAccountFormData({
        ...bankAccountFormData,
        [name]: value,
      });
    }
  };

  // Handle add bank account
  const handleAddBankAccount = () => {
    if (!selectedSupplier) return;

    setBankAccountFormData({
      account_name: '',
      account_number: '',
      bank_name: '',
      branch: '',
      swift_code: '',
      iban: '',
      routing_number: '',
      bank_address: '',
      currency: selectedSupplier.currency, // Default to supplier's currency
      is_default: false,
      is_active: true,
    });
    setOpenBankAccountDialog(true);
  };

  // Handle edit bank account
  const handleEditBankAccount = (account: any) => {
    setSelectedBankAccount(account);
    setBankAccountFormData({
      account_name: account.account_name,
      account_number: account.account_number,
      bank_name: account.bank_name,
      branch: account.branch || '',
      swift_code: account.swift_code || '',
      iban: account.iban || '',
      routing_number: account.routing_number || '',
      bank_address: account.bank_address || '',
      currency: account.currency,
      is_default: account.is_default,
      is_active: account.is_active,
    });
    setOpenBankAccountEditDialog(true);
  };

  // Handle delete bank account
  const handleDeleteBankAccount = (account: any) => {
    setSelectedBankAccount(account);
    setOpenBankAccountDeleteDialog(true);
  };

  // Create bank account
  const createBankAccount = async () => {
    if (!selectedSupplier) return;

    try {
      await suppliersApi.createBankAccount(
        selectedSupplier.code,
        bankAccountFormData
      );
      toast.success(t('messages.bank_account_created'));
      setOpenBankAccountDialog(false);

      // Refresh bank accounts
      fetchSupplierBankAccounts(selectedSupplier.code);
    } catch (error) {
      toast.error(t('messages.bank_account_create_error'));
      console.error('Error creating bank account:', error);
    }
  };

  // Update bank account
  const updateBankAccount = async () => {
    if (!selectedSupplier || !selectedBankAccount) return;

    try {
      await suppliersApi.updateBankAccount(
        selectedSupplier.code,
        selectedBankAccount.id,
        bankAccountFormData
      );
      toast.success(t('messages.bank_account_updated'));
      setOpenBankAccountEditDialog(false);

      // Refresh bank accounts
      fetchSupplierBankAccounts(selectedSupplier.code);
    } catch (error) {
      toast.error(t('messages.bank_account_update_error'));
      console.error('Error updating bank account:', error);
    }
  };

  // Delete bank account
  const deleteBankAccount = async () => {
    if (!selectedSupplier || !selectedBankAccount) return;

    try {
      await suppliersApi.deleteBankAccount(
        selectedSupplier.code,
        selectedBankAccount.id
      );
      toast.success(t('messages.bank_account_deleted'));
      setOpenBankAccountDeleteDialog(false);

      // Refresh bank accounts
      fetchSupplierBankAccounts(selectedSupplier.code);
    } catch (error) {
      toast.error(t('messages.bank_account_delete_error'));
      console.error('Error deleting bank account:', error);
    }
  };

  return (
    <>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-bold">{t('title')}</h2>
        <div className="flex space-x-2">
          <Button
            variant="outline"
            onClick={() => {
              // Add batch import functionality
              document.getElementById('supplier-import-file')?.click();
            }}>
            <Upload className="h-4 w-4 mr-2" />
            {t('batch_import')}
          </Button>
          <input
            type="file"
            id="supplier-import-file"
            className="hidden"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => {
              // Handle file upload
              if (e.target.files && e.target.files[0]) {
                const file = e.target.files[0];

                // Create a FormData object
                const formData = new FormData();
                formData.append('file', file);

                // Show loading toast with a timeout
                const loadingToast = toast.loading(
                  tSettings('common.uploading'),
                  {
                    duration: 30000, // Maximum 30 seconds before auto-dismissing
                    id: 'import-loading',
                  }
                );

                // Use the API to upload the file
                suppliersApi
                  .batchImport(file)
                  .then((response: BatchImportResponse) => {
                    console.log('Import response:', response);
                    console.log('Errors:', response.errors);
                    console.log('Row results:', response.row_results);

                    // Always dismiss any loading toasts first
                    toast.dismiss();

                    if (response.success) {
                      toast.success(
                        tSettings('common.import_success', {
                          created: response.created,
                          updated: response.updated,
                        })
                      );
                    } else {
                      // Check for specific import errors and show helpful messages
                      if (response.errors.length > 0) {
                        const firstError = response.errors[0];
                        if (
                          firstError.message.includes('Missing required column')
                        ) {
                          toast.error(
                            tSettings('common.import_missing_column', {
                              message: firstError.message,
                            })
                          );
                        } else if (
                          firstError.message.includes('GL Account with code')
                        ) {
                          toast.error(
                            tSettings('common.import_invalid_gl', {
                              message: firstError.message,
                            })
                          );
                        } else if (
                          firstError.message.includes('Currency with code')
                        ) {
                          toast.error(
                            tSettings('common.import_invalid_currency', {
                              message: firstError.message,
                            })
                          );
                        } else {
                          toast.error(
                            tSettings('common.import_error_detail', {
                              message: firstError.message,
                            })
                          );
                        }
                      } else {
                        toast.error(
                          tSettings('common.import_failed_console')
                        );
                      }
                    }

                    fetchSuppliers();
                  })
                  .catch((error: any) => {
                    console.log('Detailed import error:', error);
                    if (error.errorDetails) {
                      console.log('Error details:', error.errorDetails);
                    }

                    // Always dismiss any loading toasts
                    toast.dismiss();

                    toast.error(tSettings('common.import_failed'));
                    console.error('Import error:', error);
                  })
                  .finally(() => {
                    // Always dismiss the specific loading toast
                    toast.dismiss(loadingToast);
                  });
              }
            }}
          />
          <a
            href="/templates/suppliers-import-template.xlsx"
            download
            className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-4 py-2">
            <FileText className="h-4 w-4 mr-2" />
            {t('download_template')}
          </a>
          <Button onClick={handleCreateSupplier}>
            <Plus className="h-4 w-4 mr-2" />
            {t('add_supplier')}
          </Button>
        </div>
      </div>

      {/* Suppliers Table with actual data */}
      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.code')}</TableHead>
              <TableHead>{t('table.legal_name')}</TableHead>
              <TableHead>{t('table.vat_number')}</TableHead>
              <TableHead>{t('table.country')}</TableHead>
              <TableHead>{t('table.currency')}</TableHead>
              <TableHead>{t('table.default_gl')}</TableHead>
              <TableHead>{t('table.status')}</TableHead>
              <TableHead className="text-right">
                {tSettings('common.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="text-center py-6">
                  <Loader />
                </TableCell>
              </TableRow>
            ) : suppliers.length > 0 ? (
              suppliers.map((supplier) => (
                <TableRow key={supplier.code}>
                  <TableCell className="font-medium">{supplier.code}</TableCell>
                  <TableCell>{supplier.legal_name}</TableCell>
                  <TableCell>{supplier.vat_number}</TableCell>
                  <TableCell>{supplier.address_country}</TableCell>
                  <TableCell>{supplier.currency}</TableCell>
                  <TableCell>{supplier.default_gl}</TableCell>
                  <TableCell>
                    {supplier.is_active ? (
                      <Badge>{tSettings('common.active')}</Badge>
                    ) : (
                      <Badge variant="outline">
                        {tSettings('common.inactive')}
                      </Badge>
                    )}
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
                          onClick={() => handleViewSupplier(supplier)}>
                          <Eye className="mr-2 h-4 w-4" />
                          {t('view_details')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleManageContacts(supplier)}>
                          <Users className="mr-2 h-4 w-4" />
                          {t('manage_contacts')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleManageBankAccounts(supplier)}>
                          <CreditCard className="mr-2 h-4 w-4" />
                          {t('manage_bank_accounts')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleEditSupplier(supplier)}>
                          <Edit className="mr-2 h-4 w-4" />
                          {t('edit_supplier')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleDeleteSupplier(supplier)}>
                          <Trash2 className="mr-2 h-4 w-4" />
                          {t('delete_supplier')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="text-center py-6">
                  <p className="mb-4">{t('no_suppliers')}</p>
                  <Button onClick={handleCreateSupplier}>
                    <Plus className="h-4 w-4 mr-2" />
                    {t('add_supplier')}
                  </Button>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Create Supplier Dialog */}
      <Dialog
        open={openCreateDialog}
        onOpenChange={setOpenCreateDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('add_supplier')}</DialogTitle>
            <DialogDescription>{t('form.enter_details')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="code">{t('form.code')} *</Label>
                <Input
                  id="code"
                  name="code"
                  value={formData.code}
                  onChange={handleInputChange}
                  placeholder={t('form.code_placeholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="is_active">{t('form.status')}</Label>
                <Select
                  value={formData.is_active ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleSelectChange('is_active', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('form.status')} />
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

            <div className="space-y-2">
              <Label htmlFor="legal_name">{t('form.legal_name')} *</Label>
              <Input
                id="legal_name"
                name="legal_name"
                value={formData.legal_name}
                onChange={handleInputChange}
                placeholder={t('form.legal_name_placeholder')}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="vat_number">{t('form.vat_number')}</Label>
              <Input
                id="vat_number"
                name="vat_number"
                value={formData.vat_number}
                onChange={handleInputChange}
                placeholder={t('form.vat_number_placeholder')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="address_street">{t('form.address_street')}</Label>
              <Input
                id="address_street"
                name="address_street"
                value={formData.address_street}
                onChange={handleInputChange}
                placeholder={t('form.address_street_placeholder')}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="address_city">{t('form.address_city')}</Label>
                <Input
                  id="address_city"
                  name="address_city"
                  value={formData.address_city}
                  onChange={handleInputChange}
                  placeholder={t('form.address_city_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="address_postal_code">
                  {t('form.address_postal_code')}
                </Label>
                <Input
                  id="address_postal_code"
                  name="address_postal_code"
                  value={formData.address_postal_code}
                  onChange={handleInputChange}
                  placeholder={t('form.address_postal_code_placeholder')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="address_country">
                {t('form.address_country')}
              </Label>
              <Input
                id="address_country"
                name="address_country"
                value={formData.address_country}
                onChange={handleInputChange}
                placeholder={t('form.address_country_placeholder')}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="currency">{t('form.currency')} *</Label>
                <Select
                  value={formData.currency as string}
                  onValueChange={(value) =>
                    handleSelectChange('currency', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('form.currency')} />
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
              <div className="space-y-2">
                <Label htmlFor="payment_terms">
                  {t('form.payment_terms')} *
                </Label>
                <Input
                  id="payment_terms"
                  name="payment_terms"
                  type="number"
                  value={formData.payment_terms}
                  onChange={handleNumberChange}
                  placeholder={t('form.payment_terms_placeholder')}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center space-x-2 mb-2">
                <Switch
                  id="payment_terms_eom"
                  checked={formData.payment_terms_eom || false}
                  onCheckedChange={(checked) =>
                    handleSelectChange('payment_terms_eom', checked.toString())
                  }
                />
                <Label htmlFor="payment_terms_eom">
                  {t('form.payment_terms_eom')}
                </Label>
              </div>
              <p className="text-sm text-muted-foreground">
                {t('form.payment_terms_eom_description')}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="default_gl">{t('form.default_gl')} *</Label>
              <Select
                value={formData.default_gl as string}
                onValueChange={(value) =>
                  handleSelectChange('default_gl', value)
                }>
                <SelectTrigger>
                  <SelectValue placeholder={t('form.default_gl')} />
                </SelectTrigger>
                <SelectContent>
                  {glAccounts.map((account) => (
                    <SelectItem
                      key={account.code}
                      value={account.code}>
                      {account.code} - {account.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpenCreateDialog(false)}>
              {tSettings('common.cancel')}
            </Button>
            <Button onClick={createSupplier}>{tSettings('common.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Supplier Dialog */}
      <Dialog
        open={openEditDialog}
        onOpenChange={setOpenEditDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('edit_supplier')}</DialogTitle>
            <DialogDescription>{t('form.enter_details')}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-code">{t('form.code')}</Label>
                <Input
                  id="edit-code"
                  name="code"
                  value={formData.code}
                  disabled
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-is_active">{t('form.status')}</Label>
                <Select
                  value={formData.is_active ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleSelectChange('is_active', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('form.status')} />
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

            <div className="space-y-2">
              <Label htmlFor="edit-legal_name">{t('form.legal_name')} *</Label>
              <Input
                id="edit-legal_name"
                name="legal_name"
                value={formData.legal_name}
                onChange={handleInputChange}
                placeholder={t('form.legal_name_placeholder')}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-vat_number">{t('form.vat_number')}</Label>
              <Input
                id="edit-vat_number"
                name="vat_number"
                value={formData.vat_number}
                onChange={handleInputChange}
                placeholder={t('form.vat_number_placeholder')}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-address_street">
                {t('form.address_street')}
              </Label>
              <Input
                id="edit-address_street"
                name="address_street"
                value={formData.address_street}
                onChange={handleInputChange}
                placeholder={t('form.address_street_placeholder')}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-address_city">
                  {t('form.address_city')}
                </Label>
                <Input
                  id="edit-address_city"
                  name="address_city"
                  value={formData.address_city}
                  onChange={handleInputChange}
                  placeholder={t('form.address_city_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-address_postal_code">
                  {t('form.address_postal_code')}
                </Label>
                <Input
                  id="edit-address_postal_code"
                  name="address_postal_code"
                  value={formData.address_postal_code}
                  onChange={handleInputChange}
                  placeholder={t('form.address_postal_code_placeholder')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-address_country">
                {t('form.address_country')}
              </Label>
              <Input
                id="edit-address_country"
                name="address_country"
                value={formData.address_country}
                onChange={handleInputChange}
                placeholder={t('form.address_country_placeholder')}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-currency">{t('form.currency')} *</Label>
                <Select
                  value={formData.currency as string}
                  onValueChange={(value) =>
                    handleSelectChange('currency', value)
                  }>
                  <SelectTrigger>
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
              <div className="space-y-2">
                <Label htmlFor="edit-payment_terms">
                  {t('form.payment_terms')} *
                </Label>
                <Input
                  id="edit-payment_terms"
                  name="payment_terms"
                  type="number"
                  value={formData.payment_terms}
                  onChange={handleNumberChange}
                  placeholder={t('form.payment_terms_placeholder')}
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center space-x-2 mb-2">
                <Switch
                  id="edit-payment_terms_eom"
                  checked={formData.payment_terms_eom || false}
                  onCheckedChange={(checked) =>
                    handleSelectChange('payment_terms_eom', checked.toString())
                  }
                />
                <Label htmlFor="edit-payment_terms_eom">
                  {t('form.payment_terms_eom')}
                </Label>
              </div>
              <p className="text-sm text-muted-foreground">
                {t('form.payment_terms_eom_description')}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-default_gl">{t('form.default_gl')}</Label>
              <Select
                value={formData.default_gl as string}
                onValueChange={(value) =>
                  handleSelectChange('default_gl', value)
                }>
                <SelectTrigger>
                  <SelectValue placeholder={t('form.default_gl_placeholder')} />
                </SelectTrigger>
                <SelectContent>
                  {glAccounts.map((account) => (
                    <SelectItem
                      key={account.code}
                      value={account.code}>
                      {account.code} - {account.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpenEditDialog(false)}>
              {tSettings('common.cancel')}
            </Button>
            <Button onClick={updateSupplier}>{tSettings('common.save')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* View Supplier Dialog */}
      <Dialog
        open={openViewDialog}
        onOpenChange={setOpenViewDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('view_details')}</DialogTitle>
            <DialogDescription>
              {tSettings('common.view_details_for')}{' '}
              {selectedSupplier?.legal_name}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <h3 className="font-semibold">{t('table.code')}:</h3>
                <p>{selectedSupplier?.code}</p>
              </div>
              <div>
                <h3 className="font-semibold">{t('table.status')}:</h3>
                <p>
                  {selectedSupplier?.is_active
                    ? tSettings('common.active')
                    : tSettings('common.inactive')}
                </p>
              </div>
            </div>

            <div>
              <h3 className="font-semibold">{t('table.legal_name')}:</h3>
              <p>{selectedSupplier?.legal_name}</p>
            </div>

            {selectedSupplier?.vat_number && (
              <div>
                <h3 className="font-semibold">{t('table.vat_number')}:</h3>
                <p>{selectedSupplier.vat_number}</p>
              </div>
            )}

            <div>
              <h3 className="font-semibold">{t('table.address')}:</h3>
              {selectedSupplier?.address_street && (
                <p>{selectedSupplier.address_street}</p>
              )}
              {(selectedSupplier?.address_city ||
                selectedSupplier?.address_postal_code) && (
                <p>
                  {selectedSupplier.address_city}
                  {selectedSupplier.address_city &&
                    selectedSupplier.address_postal_code &&
                    ', '}
                  {selectedSupplier.address_postal_code}
                </p>
              )}
              {selectedSupplier?.address_country && (
                <p>{selectedSupplier.address_country}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <h3 className="font-semibold">{t('table.currency')}:</h3>
                <p>{selectedSupplier?.currency}</p>
              </div>
              <div>
                <h3 className="font-semibold">{t('form.payment_terms')}:</h3>
                <p>
                  {selectedSupplier?.payment_terms} {tSettings('common.days')}
                  {selectedSupplier?.payment_terms_eom &&
                    ` (${t('form.end_of_month')})`}
                </p>
              </div>
            </div>

            {selectedSupplier?.default_gl && (
              <div>
                <h3 className="font-semibold">{t('table.default_gl')}:</h3>
                <p>{selectedSupplier.default_gl}</p>
              </div>
            )}

            <div className="pt-2 flex space-x-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setOpenViewDialog(false);
                  handleManageContacts(selectedSupplier!);
                }}>
                <Users className="h-4 w-4 mr-1" />
                {t('manage_contacts')}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  setOpenViewDialog(false);
                  handleManageBankAccounts(selectedSupplier!);
                }}>
                <CreditCard className="h-4 w-4 mr-1" />
                {t('manage_bank_accounts')}
              </Button>
            </div>
          </div>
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
                name: `${selectedSupplier?.code} - ${selectedSupplier?.legal_name}`,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tSettings('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={deleteSupplier}>
              {t('delete_supplier')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Create Contact Dialog */}
      <Dialog
        open={openContactDialog}
        onOpenChange={setOpenContactDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('contact.add_title')}</DialogTitle>
            <DialogDescription>
              {t('contact.add_description')} {selectedSupplier?.legal_name}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="first_name">{t('contact.first_name')} *</Label>
                <Input
                  id="first_name"
                  name="first_name"
                  value={contactFormData.first_name}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.first_name_placeholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="last_name">{t('contact.last_name')} *</Label>
                <Input
                  id="last_name"
                  name="last_name"
                  value={contactFormData.last_name}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.last_name_placeholder')}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="position">{t('contact.position')}</Label>
                <Input
                  id="position"
                  name="position"
                  value={contactFormData.position}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.position_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="department">{t('contact.department')}</Label>
                <Input
                  id="department"
                  name="department"
                  value={contactFormData.department}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.department_placeholder')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">{t('contact.email')}</Label>
              <Input
                id="email"
                name="email"
                type="email"
                value={contactFormData.email}
                onChange={handleContactInputChange}
                placeholder={t('contact.email_placeholder')}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="phone">{t('contact.phone')}</Label>
                <Input
                  id="phone"
                  name="phone"
                  value={contactFormData.phone}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.phone_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="mobile">{t('contact.mobile')}</Label>
                <Input
                  id="mobile"
                  name="mobile"
                  value={contactFormData.mobile}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.mobile_placeholder')}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="is_primary">{t('contact.is_primary')}</Label>
                <Select
                  value={contactFormData.is_primary ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleContactSelectChange('is_primary', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('contact.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{tSettings('common.yes')}</SelectItem>
                    <SelectItem value="false">{tSettings('common.no')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="is_active">{tSettings('common.status')}</Label>
                <Select
                  value={contactFormData.is_active ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleContactSelectChange('is_active', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('contact.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{tSettings('common.active')}</SelectItem>
                    <SelectItem value="false">{tSettings('common.inactive')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenContactDialog(false)}>
              {tSettings('common.cancel')}
            </Button>
            <Button onClick={createContact}>{t('contact.create')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Contact Dialog */}
      <Dialog
        open={openContactEditDialog}
        onOpenChange={setOpenContactEditDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('contact.edit_title')}</DialogTitle>
            <DialogDescription>
              {t('contact.edit_description')} {selectedSupplier?.legal_name}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-first_name">{t('contact.first_name')} *</Label>
                <Input
                  id="edit-first_name"
                  name="first_name"
                  value={contactFormData.first_name}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.first_name_placeholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-last_name">{t('contact.last_name')} *</Label>
                <Input
                  id="edit-last_name"
                  name="last_name"
                  value={contactFormData.last_name}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.last_name_placeholder')}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-position">{t('contact.position')}</Label>
                <Input
                  id="edit-position"
                  name="position"
                  value={contactFormData.position}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.position_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-department">{t('contact.department')}</Label>
                <Input
                  id="edit-department"
                  name="department"
                  value={contactFormData.department}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.department_placeholder')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-email">{t('contact.email')}</Label>
              <Input
                id="edit-email"
                name="email"
                type="email"
                value={contactFormData.email}
                onChange={handleContactInputChange}
                placeholder={t('contact.email_placeholder')}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-phone">{t('contact.phone')}</Label>
                <Input
                  id="edit-phone"
                  name="phone"
                  value={contactFormData.phone}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.phone_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-mobile">{t('contact.mobile')}</Label>
                <Input
                  id="edit-mobile"
                  name="mobile"
                  value={contactFormData.mobile}
                  onChange={handleContactInputChange}
                  placeholder={t('contact.mobile_placeholder')}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-is_primary">{t('contact.is_primary')}</Label>
                <Select
                  value={contactFormData.is_primary ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleContactSelectChange('is_primary', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('contact.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{tSettings('common.yes')}</SelectItem>
                    <SelectItem value="false">{tSettings('common.no')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-is_active">{tSettings('common.status')}</Label>
                <Select
                  value={contactFormData.is_active ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleContactSelectChange('is_active', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('contact.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{tSettings('common.active')}</SelectItem>
                    <SelectItem value="false">{tSettings('common.inactive')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenContactEditDialog(false)}>
              {tSettings('common.cancel')}
            </Button>
            <Button onClick={updateContact}>{tSettings('common.save_changes')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Contact Confirmation */}
      <AlertDialog
        open={openContactDeleteDialog}
        onOpenChange={setOpenContactDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('contact.confirm_delete_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('contact.confirm_delete_description', {
                name: `${selectedContact?.first_name ?? ''} ${selectedContact?.last_name ?? ''}`.trim(),
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tSettings('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={deleteContact}>
              {tSettings('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Create Bank Account Dialog */}
      <Dialog
        open={openBankAccountDialog}
        onOpenChange={setOpenBankAccountDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('bank.add_title')}</DialogTitle>
            <DialogDescription>
              {t('bank.add_description')} {selectedSupplier?.legal_name}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="account_name">{t('bank.account_name')} *</Label>
              <Input
                id="account_name"
                name="account_name"
                value={bankAccountFormData.account_name}
                onChange={handleBankAccountInputChange}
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
                  value={bankAccountFormData.bank_name}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.bank_name_placeholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="branch">{t('bank.branch')}</Label>
                <Input
                  id="branch"
                  name="branch"
                  value={bankAccountFormData.branch}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.branch_placeholder')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="account_number">{t('bank.account_number')} *</Label>
              <Input
                id="account_number"
                name="account_number"
                value={bankAccountFormData.account_number}
                onChange={handleBankAccountInputChange}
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
                  value={bankAccountFormData.swift_code}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.swift_code_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="iban">{t('bank.iban')}</Label>
                <Input
                  id="iban"
                  name="iban"
                  value={bankAccountFormData.iban}
                  onChange={handleBankAccountInputChange}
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
                  value={bankAccountFormData.routing_number}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.routing_number_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="currency">{t('bank.currency')} *</Label>
                <Select
                  value={bankAccountFormData.currency as string}
                  onValueChange={(value) =>
                    handleBankAccountSelectChange('currency', value)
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
                value={bankAccountFormData.bank_address}
                onChange={handleBankAccountInputChange}
                placeholder={t('bank.bank_address_placeholder')}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="is_default">{t('bank.is_default')}</Label>
                <Select
                  value={bankAccountFormData.is_default ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleBankAccountSelectChange('is_default', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('contact.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{tSettings('common.yes')}</SelectItem>
                    <SelectItem value="false">{tSettings('common.no')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="is_active">{tSettings('common.status')}</Label>
                <Select
                  value={bankAccountFormData.is_active ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleBankAccountSelectChange('is_active', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('contact.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{tSettings('common.active')}</SelectItem>
                    <SelectItem value="false">{tSettings('common.inactive')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenBankAccountDialog(false)}>
              {tSettings('common.cancel')}
            </Button>
            <Button onClick={createBankAccount}>{t('bank.create')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Bank Account Dialog */}
      <Dialog
        open={openBankAccountEditDialog}
        onOpenChange={setOpenBankAccountEditDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t('bank.edit_title')}</DialogTitle>
            <DialogDescription>
              {t('bank.edit_description')} {selectedSupplier?.legal_name}.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="edit-account_name">{t('bank.account_name')} *</Label>
              <Input
                id="edit-account_name"
                name="account_name"
                value={bankAccountFormData.account_name}
                onChange={handleBankAccountInputChange}
                placeholder={t('bank.account_name_placeholder')}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-bank_name">{t('bank.bank_name')} *</Label>
                <Input
                  id="edit-bank_name"
                  name="bank_name"
                  value={bankAccountFormData.bank_name}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.bank_name_placeholder')}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-branch">{t('bank.branch')}</Label>
                <Input
                  id="edit-branch"
                  name="branch"
                  value={bankAccountFormData.branch}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.branch_placeholder')}
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="edit-account_number">{t('bank.account_number')} *</Label>
              <Input
                id="edit-account_number"
                name="account_number"
                value={bankAccountFormData.account_number}
                onChange={handleBankAccountInputChange}
                placeholder={t('bank.account_number_placeholder')}
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-swift_code">{t('bank.swift_code')}</Label>
                <Input
                  id="edit-swift_code"
                  name="swift_code"
                  value={bankAccountFormData.swift_code}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.swift_code_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-iban">{t('bank.iban')}</Label>
                <Input
                  id="edit-iban"
                  name="iban"
                  value={bankAccountFormData.iban}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.iban_placeholder')}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-routing_number">{t('bank.routing_number')}</Label>
                <Input
                  id="edit-routing_number"
                  name="routing_number"
                  value={bankAccountFormData.routing_number}
                  onChange={handleBankAccountInputChange}
                  placeholder={t('bank.routing_number_placeholder')}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-currency">{t('bank.currency')} *</Label>
                <Select
                  value={bankAccountFormData.currency as string}
                  onValueChange={(value) =>
                    handleBankAccountSelectChange('currency', value)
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
              <Label htmlFor="edit-bank_address">{t('bank.bank_address')}</Label>
              <Input
                id="edit-bank_address"
                name="bank_address"
                value={bankAccountFormData.bank_address}
                onChange={handleBankAccountInputChange}
                placeholder={t('bank.bank_address_placeholder')}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="edit-is_default">{t('bank.is_default')}</Label>
                <Select
                  value={bankAccountFormData.is_default ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleBankAccountSelectChange('is_default', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('contact.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{tSettings('common.yes')}</SelectItem>
                    <SelectItem value="false">{tSettings('common.no')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="edit-is_active">{tSettings('common.status')}</Label>
                <Select
                  value={bankAccountFormData.is_active ? 'true' : 'false'}
                  onValueChange={(value) =>
                    handleBankAccountSelectChange('is_active', value)
                  }>
                  <SelectTrigger>
                    <SelectValue placeholder={t('contact.select')} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="true">{tSettings('common.active')}</SelectItem>
                    <SelectItem value="false">{tSettings('common.inactive')}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setOpenBankAccountEditDialog(false)}>
              {tSettings('common.cancel')}
            </Button>
            <Button onClick={updateBankAccount}>{tSettings('common.save_changes')}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Bank Account Confirmation */}
      <AlertDialog
        open={openBankAccountDeleteDialog}
        onOpenChange={setOpenBankAccountDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('bank.confirm_delete_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('bank.confirm_delete_description', {
                name: selectedBankAccount?.account_name ?? '',
                supplier: selectedSupplier?.legal_name ?? '',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{tSettings('common.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={deleteBankAccount}>
              {tSettings('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Manage Contacts Dialog - Use the extracted component */}
      <ManageContactsDialog
        supplier={selectedSupplier}
        isOpen={openManageContactsDialog}
        onOpenChange={setOpenManageContactsDialog}
      />

      {/* Manage Bank Accounts Dialog - Use the extracted component */}
      <ManageBankAccountsDialog
        supplier={selectedSupplier}
        currencies={currencies}
        isOpen={openManageBankAccountsDialog}
        onOpenChange={setOpenManageBankAccountsDialog}
      />
    </>
  );
}
