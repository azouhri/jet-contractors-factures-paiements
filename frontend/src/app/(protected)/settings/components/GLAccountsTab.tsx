import { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import '@/app/i18n';
import { useTranslation } from 'react-i18next';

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
  Eye,
  Upload,
  FileText,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

// Forms
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';

// API
import { glAccountsApi, GLAccount } from '../../../../lib/invoicingApi';

// Form interface for GL Account creation/editing
interface GLAccountFormData {
  code: string;
  name: string;
  description: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  account_class: string;
  subclass: string;
  is_active: boolean;
  allow_posting: boolean;
  parent_account: string;
  level: number;
}

// Convert form data to API format
const formToApiData = (formData: GLAccountFormData): Partial<GLAccount> => {
  // Create a new object to avoid modifying the input
  const apiData: any = {
    code: formData.code,
    name: formData.name,
    description: formData.description || '',
    type: formData.type,
    account_class: formData.account_class,
    subclass: formData.subclass,
    is_active: formData.is_active,
    allow_posting: formData.allow_posting,
    level: formData.level,
  };

  // Handle parent_account based on its value
  if (formData.parent_account && formData.parent_account !== 'none') {
    apiData.parent_account_code = formData.parent_account;
  }

  return apiData;
};

// Convert API data to form format
const apiToFormData = (apiData: GLAccount): GLAccountFormData => {
  return {
    code: apiData.code,
    name: apiData.name,
    description: apiData.description || '', // Ensure description is never null
    type: apiData.type,
    account_class: apiData.account_class,
    subclass: apiData.subclass || '',
    is_active: apiData.is_active,
    allow_posting: apiData.allow_posting,
    parent_account: apiData.parent_account_code || 'none', // Use 'none' instead of empty string
    level: apiData.level,
  };
};

// GL Account form schema (messages resolved through i18n)
type TranslateFn = (key: string) => string;

const createGLAccountSchema = (t: TranslateFn) =>
  z.object({
  code: z.string().min(1, t('form.code_required')),
  name: z.string().min(1, t('form.name_required')),
  description: z.string().default(''),
  type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']),
  account_class: z.string().min(1, t('form.account_class_required')),
  subclass: z.string().default(''),
  is_active: z.boolean().default(true),
  allow_posting: z.boolean().default(false),
  parent_account: z.string().default('none'),
  level: z.number().int().min(1).default(3),
  });

// Define interface for batch import response
interface BatchImportResponse {
  success: boolean;
  created: number;
  updated: number;
  errors: { row: number; message: string }[];
  row_results: { row: number; status: string; message?: string }[];
}

export function GLAccountsTab() {
  // Translation hooks
  const { t } = useTranslation('gl-accounts');
  const { t: tSettings } = useTranslation('settings');
  const glAccountSchema = useMemo(() => createGLAccountSchema(t), [t]);

  // State for GL accounts
  const [glAccounts, setGLAccounts] = useState<GLAccount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [selectedAccount, setSelectedAccount] = useState<GLAccount | null>(
    null
  );

  // State for dialogs
  const [addDialogOpen, setAddDialogOpen] = useState<boolean>(false);
  const [editDialogOpen, setEditDialogOpen] = useState<boolean>(false);
  const [viewDialogOpen, setViewDialogOpen] = useState<boolean>(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Forms for add and edit - specify type as GLAccountFormData
  const addForm = useForm<GLAccountFormData>({
    resolver: zodResolver(glAccountSchema) as any,
    defaultValues: {
      code: '',
      name: '',
      description: '',
      type: 'asset',
      account_class: '',
      subclass: '',
      is_active: true,
      allow_posting: false,
      parent_account: 'none',
      level: 3,
    },
  });

  const editForm = useForm<GLAccountFormData>({
    resolver: zodResolver(glAccountSchema) as any,
    defaultValues: {
      code: '',
      name: '',
      description: '',
      type: 'asset',
      account_class: '',
      subclass: '',
      is_active: true,
      allow_posting: false,
      parent_account: 'none',
      level: 3,
    },
  });

  // Load GL accounts on component mount
  useEffect(() => {
    fetchGLAccounts();
  }, []);

  // Fetch GL accounts from API
  const fetchGLAccounts = async () => {
    setLoading(true);
    try {
      const data = await glAccountsApi.getAll();
      setGLAccounts(data);
    } catch (error) {
      toast.error(t('messages.load_error'));
      console.error('Error loading GL accounts:', error);
    } finally {
      setLoading(false);
    }
  };

  // Handle form submission for adding a new GL account
  const handleAddSubmit = async (formData: GLAccountFormData) => {
    setIsSubmitting(true);
    try {
      const apiData = formToApiData(formData);
      await glAccountsApi.create(apiData as any);
      toast.success(t('messages.created'));
      setAddDialogOpen(false);
      fetchGLAccounts();
      addForm.reset();
    } catch (error: any) {
      toast.error(t('messages.create_failed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle form submission for editing a GL account
  const handleEditSubmit = async (formData: GLAccountFormData) => {
    setIsSubmitting(true);
    try {
      const apiData = formToApiData(formData);
      await glAccountsApi.update(formData.code, apiData as any);
      toast.success(t('messages.updated'));
      setEditDialogOpen(false);
      fetchGLAccounts();
    } catch (error: any) {
      toast.error(t('messages.update_failed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle delete GL account
  const handleDelete = async () => {
    if (!selectedAccount) return;

    setIsSubmitting(true);
    try {
      await glAccountsApi.delete(selectedAccount.code);
      toast.success(t('messages.deleted'));
      setDeleteDialogOpen(false);
      setSelectedAccount(null);
      fetchGLAccounts();
    } catch (error: any) {
      toast.error(t('messages.delete_failed'));
    } finally {
      setIsSubmitting(false);
    }
  };

  // Open view dialog with account details
  const handleViewAccount = async (account: GLAccount) => {
    try {
      // Fetch the full details if needed
      const detailedAccount = await glAccountsApi.getOne(account.code);
      setSelectedAccount(detailedAccount);
      setViewDialogOpen(true);
    } catch (error) {
      toast.error(t('messages.load_details_error'));
    }
  };

  // Open edit dialog with account details
  const handleEditAccount = async (account: GLAccount) => {
    try {
      // Fetch the full details if needed
      const detailedAccount = await glAccountsApi.getOne(account.code);
      setSelectedAccount(detailedAccount);

      // Convert API data to form format
      const formData = apiToFormData(detailedAccount);

      // Set form values
      editForm.reset(formData);

      setEditDialogOpen(true);
    } catch (error) {
      toast.error(t('messages.load_edit_error'));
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
              document.getElementById('gl-account-import-file')?.click();
            }}>
            <Upload className="h-4 w-4 mr-2" />
            {t('batch_import')}
          </Button>
          <input
            type="file"
            id="gl-account-import-file"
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
                glAccountsApi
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
                          firstError.message.includes(
                            'Parent account with code'
                          )
                        ) {
                          toast.error(
                            tSettings('common.import_invalid_parent', {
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

                    fetchGLAccounts();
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
            href="/templates/gl_accounts_template.xlsx"
            download
            className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-4 py-2">
            <FileText className="h-4 w-4 mr-2" />
            {t('download_template')}
          </a>
          <Button onClick={() => setAddDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            {t('add_account')}
          </Button>
        </div>
      </div>

      {/* GL Accounts Table with actual data */}
      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.code')}</TableHead>
              <TableHead>{t('table.name')}</TableHead>
              <TableHead>{t('table.type')}</TableHead>
              <TableHead>{t('table.class')}</TableHead>
              <TableHead>{t('table.level')}</TableHead>
              <TableHead>{t('table.posting')}</TableHead>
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
            ) : glAccounts.length > 0 ? (
              glAccounts.map((account) => (
                <TableRow key={account.code}>
                  <TableCell className="font-medium">{account.code}</TableCell>
                  <TableCell>{account.name}</TableCell>
                  <TableCell>{t(`account_types.${account.type}`)}</TableCell>
                  <TableCell>{account.account_class}</TableCell>
                  <TableCell>{account.level}</TableCell>
                  <TableCell>
                    {account.allow_posting
                      ? t('status.posting_allowed')
                      : t('status.posting_not_allowed')}
                  </TableCell>
                  <TableCell>
                    {account.is_active ? (
                      <Badge>{t('status.active')}</Badge>
                    ) : (
                      <Badge variant="outline">{t('status.inactive')}</Badge>
                    )}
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
                          onClick={() => handleViewAccount(account)}>
                          <Eye className="mr-2 h-4 w-4" />
                          {t('view_details')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleEditAccount(account)}>
                          <Edit className="mr-2 h-4 w-4" />
                          {t('edit_account')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => {
                            setSelectedAccount(account);
                            setDeleteDialogOpen(true);
                          }}>
                          <Trash2 className="mr-2 h-4 w-4" />
                          {tSettings('common.delete')}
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
                  <p className="mb-4">{t('no_accounts')}</p>
                  <Button onClick={() => setAddDialogOpen(true)}>
                    <Plus className="h-4 w-4 mr-2" />
                    {t('add_account')}
                  </Button>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Add GL Account Dialog */}
      <Dialog
        open={addDialogOpen}
        onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-[625px]">
          <DialogHeader>
            <DialogTitle>{t('dialogs.add_title')}</DialogTitle>
            <DialogDescription>
              {t('dialogs.add_description')}
            </DialogDescription>
          </DialogHeader>
          <Form {...addForm}>
            <form onSubmit={addForm.handleSubmit(handleAddSubmit as any)}>
              <div className="grid grid-cols-2 gap-4 py-4">
                <FormField
                  control={addForm.control}
                  name="code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.code')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.code_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.name')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.name_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="col-span-2">
                      <FormLabel>{t('form.description')}</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder={t('form.description_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.type')}</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={t('form.type_placeholder')}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="asset">
                            {t('account_types.asset')}
                          </SelectItem>
                          <SelectItem value="liability">
                            {t('account_types.liability')}
                          </SelectItem>
                          <SelectItem value="equity">
                            {t('account_types.equity')}
                          </SelectItem>
                          <SelectItem value="revenue">
                            {t('account_types.revenue')}
                          </SelectItem>
                          <SelectItem value="expense">
                            {t('account_types.expense')}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="account_class"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.account_class')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.account_class_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="subclass"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.subclass')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.subclass_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="level"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.level')}</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          placeholder={t('form.level_placeholder')}
                          {...field}
                          onChange={(e) =>
                            field.onChange(parseInt(e.target.value) || 3)
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="parent_account"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.parent_account')}</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={t('form.parent_account_placeholder')}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">{t('form.none')}</SelectItem>
                          {glAccounts.map((account) => (
                            <SelectItem
                              key={account.code}
                              value={account.code}>
                              {account.code} - {account.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="is_active"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel>{t('form.is_active')}</FormLabel>
                      </div>
                    </FormItem>
                  )}
                />
                <FormField
                  control={addForm.control}
                  name="allow_posting"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel>{t('form.allow_posting')}</FormLabel>
                      </div>
                    </FormItem>
                  )}
                />
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setAddDialogOpen(false)}
                  type="button">
                  {tSettings('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}>
                  {isSubmitting ? <Loader className="mr-2 h-4 w-4" /> : null}
                  {tSettings('common.save')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Edit GL Account Dialog */}
      <Dialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[625px]">
          <DialogHeader>
            <DialogTitle>{t('dialogs.edit_title')}</DialogTitle>
            <DialogDescription>
              {t('dialogs.edit_description')}
            </DialogDescription>
          </DialogHeader>
          <Form {...editForm}>
            <form onSubmit={editForm.handleSubmit(handleEditSubmit as any)}>
              <div className="grid grid-cols-2 gap-4 py-4">
                <FormField
                  control={editForm.control}
                  name="code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.code')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.code_placeholder')}
                          {...field}
                          readOnly
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.name')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.name_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem className="col-span-2">
                      <FormLabel>{t('form.description')}</FormLabel>
                      <FormControl>
                        <Textarea
                          placeholder={t('form.description_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.type')}</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={t('form.type_placeholder')}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="asset">
                            {t('account_types.asset')}
                          </SelectItem>
                          <SelectItem value="liability">
                            {t('account_types.liability')}
                          </SelectItem>
                          <SelectItem value="equity">
                            {t('account_types.equity')}
                          </SelectItem>
                          <SelectItem value="revenue">
                            {t('account_types.revenue')}
                          </SelectItem>
                          <SelectItem value="expense">
                            {t('account_types.expense')}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="account_class"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.account_class')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.account_class_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="subclass"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.subclass')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.subclass_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="level"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.level')}</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          placeholder={t('form.level_placeholder')}
                          {...field}
                          onChange={(e) =>
                            field.onChange(parseInt(e.target.value) || 3)
                          }
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="parent_account"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.parent_account')}</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={t('form.parent_account_placeholder')}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="none">{t('form.none')}</SelectItem>
                          {glAccounts
                            .filter(
                              (account) =>
                                account.code !== selectedAccount?.code
                            ) // Filter out current account
                            .map((account) => (
                              <SelectItem
                                key={account.code}
                                value={account.code}>
                                {account.code} - {account.name}
                              </SelectItem>
                            ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="is_active"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel>{t('form.is_active')}</FormLabel>
                      </div>
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="allow_posting"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0 rounded-md border p-4">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <div className="space-y-1 leading-none">
                        <FormLabel>{t('form.allow_posting')}</FormLabel>
                      </div>
                    </FormItem>
                  )}
                />
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setEditDialogOpen(false)}
                  type="button">
                  {tSettings('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting}>
                  {isSubmitting ? <Loader className="mr-2 h-4 w-4" /> : null}
                  {tSettings('common.save')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* View GL Account Dialog */}
      <Dialog
        open={viewDialogOpen}
        onOpenChange={setViewDialogOpen}>
        <DialogContent className="sm:max-w-[625px]">
          <DialogHeader>
            <DialogTitle>{t('dialogs.view_title')}</DialogTitle>
          </DialogHeader>
          {selectedAccount && (
            <div>
              <Card>
                <CardHeader>
                  <CardTitle>
                    {selectedAccount.code} - {selectedAccount.name}
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-2 gap-4">
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('table.code')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {selectedAccount.code}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('table.name')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {selectedAccount.name}
                      </dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('form.description')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {selectedAccount.description ||
                          tSettings('common.not_applicable')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('table.type')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground capitalize">
                        {t(`account_types.${selectedAccount.type}`)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('table.class')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {selectedAccount.account_class}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('form.subclass')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {selectedAccount.subclass ||
                          tSettings('common.not_applicable')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('table.level')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {selectedAccount.level}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('form.parent_account')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        {selectedAccount.parent_account
                          ? `${selectedAccount.parent_account.code} - ${selectedAccount.parent_account.name}`
                          : t('form.none')}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('table.status')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        <Badge
                          variant={
                            selectedAccount.is_active ? 'default' : 'outline'
                          }>
                          {selectedAccount.is_active
                            ? t('status.active')
                            : t('status.inactive')}
                        </Badge>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-sm font-medium text-muted-foreground">
                        {t('table.posting')}
                      </dt>
                      <dd className="mt-1 text-sm text-foreground">
                        <Badge
                          variant={
                            selectedAccount.allow_posting
                              ? 'default'
                              : 'outline'
                          }>
                          {selectedAccount.allow_posting
                            ? t('status.posting_allowed')
                            : t('status.posting_not_allowed')}
                        </Badge>
                      </dd>
                    </div>
                  </dl>
                </CardContent>
              </Card>
              <DialogFooter className="mt-4">
                <Button
                  variant="outline"
                  onClick={() => setViewDialogOpen(false)}>
                  {tSettings('common.close')}
                </Button>
                <Button
                  onClick={() => {
                    setViewDialogOpen(false);
                    handleEditAccount(selectedAccount);
                  }}>
                  {t('edit_account')}
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('dialogs.delete_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('dialogs.delete_description', {
                code: selectedAccount?.code,
                name: selectedAccount?.name,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isSubmitting}>
              {tSettings('common.cancel')}
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={isSubmitting}
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}>
              {isSubmitting ? <Loader className="mr-2 h-4 w-4" /> : null}
              {tSettings('common.delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
