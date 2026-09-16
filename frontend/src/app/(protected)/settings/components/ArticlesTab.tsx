import { useState, useEffect, useMemo } from 'react';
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
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';

// API
import {
  articlesApi,
  vatRatesApi,
  glAccountsApi,
} from '../../../../lib/invoicingApi';

// Define schemas for article form validation (messages resolved through i18n)
type TranslateFn = (key: string) => string;

const createArticleFormSchema = (t: TranslateFn) =>
  z.object({
    code: z.string().min(1, t('form.code_required')),
    name: z.string().min(1, t('form.name_required')),
    description: z.string().optional(),
    type: z.enum(['product', 'service', 'asset']),
    default_gl: z.string().min(1, t('form.gl_account_required')),
    default_vat: z.string().min(1, t('form.vat_rate_required')),
    purchase_price: z.string().optional(),
    currency: z.string().min(1, t('form.currency_required')),
    unit_of_measure: z.string().min(1, t('form.unit_of_measure_required')),
    is_active: z.boolean(),
  });

type ArticleFormValues = z.infer<ReturnType<typeof createArticleFormSchema>>;

export function ArticlesTab() {
  const { t } = useTranslation('articles');
  const { t: tSettings } = useTranslation('settings');
  const articleFormSchema = useMemo(() => createArticleFormSchema(t), [t]);

  // State for articles
  const [articles, setArticles] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  // State for VAT rates and GL accounts
  const [vatRates, setVatRates] = useState<any[]>([]);
  const [glAccounts, setGlAccounts] = useState<any[]>([]);
  const [currencies, setCurrencies] = useState<any[]>([
    { code: 'XOF', name: 'CFA Franc' },
    { code: 'EUR', name: 'Euro' },
    { code: 'USD', name: 'US Dollar' },
  ]);
  const [loadingOptions, setLoadingOptions] = useState<boolean>(false);

  // State for dialogs
  const [createDialogOpen, setCreateDialogOpen] = useState<boolean>(false);
  const [editDialogOpen, setEditDialogOpen] = useState<boolean>(false);
  const [viewDialogOpen, setViewDialogOpen] = useState<boolean>(false);
  const [currentArticle, setCurrentArticle] = useState<any>(null);

  // Create form
  const createForm = useForm<ArticleFormValues>({
    resolver: zodResolver(articleFormSchema),
    defaultValues: {
      code: '',
      name: '',
      description: '',
      type: 'product',
      default_gl: '',
      default_vat: '',
      purchase_price: '',
      currency: 'XOF',
      unit_of_measure: '',
      is_active: true,
    },
  });

  // Edit form
  const editForm = useForm<ArticleFormValues>({
    resolver: zodResolver(articleFormSchema),
    defaultValues: {
      code: '',
      name: '',
      description: '',
      type: 'product',
      default_gl: '',
      default_vat: '',
      purchase_price: '',
      currency: 'XOF',
      unit_of_measure: '',
      is_active: true,
    },
  });

  // Helper functions to get names from codes
  const getGLAccountName = (code: string) => {
    const account = glAccounts.find((acc) => acc.code === code);
    return account ? `${account.code} - ${account.name}` : code;
  };

  const getVATRateName = (code: string) => {
    const rate = vatRates.find((r) => r.code === code);
    return rate ? `${rate.code} - ${rate.name} (${rate.rate}%)` : code;
  };

  // Load articles on component mount
  useEffect(() => {
    fetchArticles();
    fetchOptions();
  }, []);

  // Fetch VAT rates and GL accounts
  const fetchOptions = async () => {
    setLoadingOptions(true);
    try {
      const [vatRatesData, glAccountsData] = await Promise.all([
        vatRatesApi.getAll({ is_active: true }),
        glAccountsApi.getAll({ is_active: true, type: 'expense' }),
      ]);
      setVatRates(vatRatesData);
      setGlAccounts(glAccountsData);
    } catch (error) {
      console.error('Error loading options:', error);
      toast.error(t('messages.load_error'));
    } finally {
      setLoadingOptions(false);
    }
  };

  // Fetch articles from API
  const fetchArticles = async () => {
    setLoading(true);
    try {
      const data = await articlesApi.getAll();
      console.log('Articles data from API:', data);
      setArticles(data);
    } catch (error) {
      toast.error(t('messages.load_error'));
      console.error('Error loading articles:', error);
    } finally {
      setLoading(false);
    }
  };

  // Open create dialog
  const handleCreateArticle = () => {
    createForm.reset();
    setCreateDialogOpen(true);
  };

  // Open edit dialog
  const handleEditArticle = (article: any) => {
    setCurrentArticle(article);
    editForm.reset({
      code: article.code,
      name: article.name,
      description: article.description || '',
      type: article.type,
      default_gl: article.default_gl,
      default_vat: article.default_vat,
      purchase_price: article.purchase_price || '',
      currency: article.currency,
      unit_of_measure: article.unit_of_measure,
      is_active: article.is_active,
    });
    setEditDialogOpen(true);
  };

  // Open view dialog
  const handleViewArticle = (article: any) => {
    setCurrentArticle(article);
    setViewDialogOpen(true);
  };

  // Submit create form
  const onCreateSubmit = async (values: ArticleFormValues) => {
    try {
      console.log('Form values being submitted:', values);

      // Send to API
      await articlesApi.create(values);
      toast.success(t('messages.created'));
      setCreateDialogOpen(false);
      fetchArticles(); // Refresh the list from backend
    } catch (error) {
      console.error('Error creating article:', error);

      // Display detailed error message if available
      if (error instanceof Error) {
        const apiError = error as any;
        if (apiError.errorDetails) {
          console.log('Detailed API error:', apiError.errorDetails);

          // Create a readable error message from the error details
          const errorMessages = Object.entries(apiError.errorDetails)
            .map(([key, value]) => `${key}: ${value}`)
            .join(', ');

          toast.error(`${t('messages.create_error')}: ${errorMessages}`);
          return;
        }
      }

      toast.error(t('messages.create_error'));
    }
  };

  // Submit edit form
  const onEditSubmit = async (values: ArticleFormValues) => {
    try {
      // Send to API
      await articlesApi.update(currentArticle.code, values);
      toast.success(t('messages.updated'));
      setEditDialogOpen(false);
      fetchArticles(); // Refresh the list from backend
    } catch (error) {
      console.error('Error updating article:', error);

      // Display detailed error message if available
      if (error instanceof Error) {
        const apiError = error as any;
        if (apiError.errorDetails) {
          console.log('Detailed API error:', apiError.errorDetails);

          // Create a readable error message from the error details
          const errorMessages = Object.entries(apiError.errorDetails)
            .map(([key, value]) => `${key}: ${value}`)
            .join(', ');

          toast.error(`${t('messages.update_error')}: ${errorMessages}`);
          return;
        }
      }

      toast.error(t('messages.update_error'));
    }
  };

  // Handle delete article
  const handleDeleteArticle = async (article: any) => {
    try {
      // Send to API
      await articlesApi.delete(article.code);
      toast.success(t('messages.deleted'));
      fetchArticles(); // Refresh the list from backend
    } catch (error) {
      console.error('Error deleting article:', error);
      toast.error(t('messages.delete_error'));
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
              document.getElementById('article-import-file')?.click();
            }}>
            <Upload className="h-4 w-4 mr-2" />
            {t('form.batch_import')}
          </Button>
          <input
            type="file"
            id="article-import-file"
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
                articlesApi
                  .batchImport(file)
                  .then((response) => {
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
                          firstError.message.includes('VAT Rate with code')
                        ) {
                          toast.error(
                            tSettings('common.import_invalid_vat', {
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

                    fetchArticles();
                  })
                  .catch((error) => {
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
            href="/templates/articles-import-template.xlsx"
            download
            className="inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 border border-input bg-background hover:bg-accent hover:text-accent-foreground h-10 px-4 py-2">
            <FileText className="h-4 w-4 mr-2" />
            {t('form.download_template')}
          </a>
          <Button onClick={handleCreateArticle}>
            <Plus className="h-4 w-4 mr-2" />
            {t('add_article')}
          </Button>
        </div>
      </div>

      {/* Articles Table with actual data */}
      <div className="border rounded-md">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.code')}</TableHead>
              <TableHead>{t('table.name')}</TableHead>
              <TableHead>{t('table.description')}</TableHead>
              <TableHead>{t('table.type')}</TableHead>
              <TableHead>{t('table.price')}</TableHead>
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
                  colSpan={9}
                  className="text-center py-6">
                  <Loader />
                </TableCell>
              </TableRow>
            ) : articles.length > 0 ? (
              articles.map((article) => (
                <TableRow key={article.code}>
                  <TableCell className="font-medium">{article.code}</TableCell>
                  <TableCell>{article.name}</TableCell>
                  <TableCell>
                    {article.description
                      ? article.description.substring(0, 20) +
                        (article.description.length > 20 ? '...' : '')
                      : '-'}
                  </TableCell>
                  <TableCell>
                    {t(`types.${article.type}`, {
                      defaultValue: article.type,
                    })}
                  </TableCell>
                  <TableCell>
                    {article.purchase_price
                      ? `${article.purchase_price} ${article.currency}`
                      : '-'}
                  </TableCell>
                  <TableCell>
                    {article.is_active ? (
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
                          onClick={() => handleViewArticle(article)}>
                          <Eye className="mr-2 h-4 w-4" />
                          {t('messages.view_details')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleEditArticle(article)}>
                          <Edit className="mr-2 h-4 w-4" />
                          {t('edit_article')}
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          onClick={() => handleDeleteArticle(article)}>
                          <Trash2 className="mr-2 h-4 w-4" />
                          {t('delete_article')}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="text-center py-6">
                  <p className="mb-4">{t('no_articles')}</p>
                  <Button onClick={handleCreateArticle}>
                    <Plus className="h-4 w-4 mr-2" />
                    {t('add_article')}
                  </Button>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {/* Create Article Dialog */}
      <Dialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle>{t('add_article')}</DialogTitle>
            <DialogDescription>{t('form.name_placeholder')}</DialogDescription>
          </DialogHeader>
          <Form {...createForm}>
            <form
              onSubmit={createForm.handleSubmit(onCreateSubmit)}
              className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={createForm.control}
                  name="code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.code')}*</FormLabel>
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
                  control={createForm.control}
                  name="type"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.type')}*</FormLabel>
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
                          <SelectItem value="product">
                            {t('types.product')}
                          </SelectItem>
                          <SelectItem value="service">
                            {t('types.service')}
                          </SelectItem>
                          <SelectItem value="asset">
                            {t('types.asset')}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={createForm.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.name')}*</FormLabel>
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
                control={createForm.control}
                name="description"
                render={({ field }) => (
                  <FormItem>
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

              {/* GL Account - Full width */}
              <FormField
                control={createForm.control}
                name="default_gl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.gl_account')}*</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={t('form.gl_account_placeholder')}
                          />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {loadingOptions ? (
                          <div className="flex justify-center p-2">
                            <Loader size="sm" />
                          </div>
                        ) : glAccounts.length > 0 ? (
                          glAccounts.map((account) => (
                            <SelectItem
                              key={account.code}
                              value={account.code}>
                              {account.code} - {account.name}
                            </SelectItem>
                          ))
                        ) : (
                          <SelectItem
                            value=""
                            disabled>
                            {t('form.no_gl_accounts')}
                          </SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* VAT Rate - Full width */}
              <FormField
                control={createForm.control}
                name="default_vat"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.vat_rate')}*</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={t('form.vat_rate_placeholder')}
                          />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {loadingOptions ? (
                          <div className="flex justify-center p-2">
                            <Loader size="sm" />
                          </div>
                        ) : vatRates.length > 0 ? (
                          vatRates.map((rate) => (
                            <SelectItem
                              key={rate.code}
                              value={rate.code}>
                              {rate.code} - {rate.name} ({rate.rate}%)
                            </SelectItem>
                          ))
                        ) : (
                          <SelectItem
                            value=""
                            disabled>
                            {t('form.no_vat_rates')}
                          </SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={createForm.control}
                  name="purchase_price"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.purchase_price')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.purchase_price_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={createForm.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.currency')}*</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={t('form.currency_placeholder')}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {currencies.map((currency) => (
                            <SelectItem
                              key={currency.code}
                              value={currency.code}>
                              {currency.code} ({currency.name})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={createForm.control}
                name="unit_of_measure"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.unit_of_measure')}*</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('form.unit_of_measure_placeholder')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={createForm.control}
                name="is_active"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3">
                    <div className="space-y-0.5">
                      <FormLabel>{t('form.is_active')}</FormLabel>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateDialogOpen(false)}>
                  {tSettings('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={createForm.formState.isSubmitting}>
                  {createForm.formState.isSubmitting
                    ? tSettings('common.loading')
                    : tSettings('common.save')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Edit Article Dialog */}
      <Dialog
        open={editDialogOpen}
        onOpenChange={setEditDialogOpen}>
        <DialogContent className="sm:max-w-[550px]">
          <DialogHeader>
            <DialogTitle>{t('edit_article')}</DialogTitle>
            <DialogDescription>{t('form.edit_description')}</DialogDescription>
          </DialogHeader>
          <Form {...editForm}>
            <form
              onSubmit={editForm.handleSubmit(onEditSubmit)}
              className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={editForm.control}
                  name="code"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.code')}*</FormLabel>
                      <FormControl>
                        <Input
                          disabled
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
                      <FormLabel>{t('form.type')}*</FormLabel>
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
                          <SelectItem value="product">
                            {t('types.product')}
                          </SelectItem>
                          <SelectItem value="service">
                            {t('types.service')}
                          </SelectItem>
                          <SelectItem value="asset">
                            {t('types.asset')}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={editForm.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.name')}*</FormLabel>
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
                  <FormItem>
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

              {/* GL Account - Full width */}
              <FormField
                control={editForm.control}
                name="default_gl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.gl_account')}*</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={t('form.gl_account_placeholder')}
                          />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {loadingOptions ? (
                          <div className="flex justify-center p-2">
                            <Loader size="sm" />
                          </div>
                        ) : glAccounts.length > 0 ? (
                          glAccounts.map((account) => (
                            <SelectItem
                              key={account.code}
                              value={account.code}>
                              {account.code} - {account.name}
                            </SelectItem>
                          ))
                        ) : (
                          <SelectItem
                            value=""
                            disabled>
                            {t('form.no_gl_accounts')}
                          </SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* VAT Rate - Full width */}
              <FormField
                control={editForm.control}
                name="default_vat"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.vat_rate')}*</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={t('form.vat_rate_placeholder')}
                          />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {loadingOptions ? (
                          <div className="flex justify-center p-2">
                            <Loader size="sm" />
                          </div>
                        ) : vatRates.length > 0 ? (
                          vatRates.map((rate) => (
                            <SelectItem
                              key={rate.code}
                              value={rate.code}>
                              {rate.code} - {rate.name} ({rate.rate}%)
                            </SelectItem>
                          ))
                        ) : (
                          <SelectItem
                            value=""
                            disabled>
                            {t('form.no_vat_rates')}
                          </SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={editForm.control}
                  name="purchase_price"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.purchase_price')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('form.purchase_price_placeholder')}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editForm.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('form.currency')}*</FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={t('form.currency_placeholder')}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {currencies.map((currency) => (
                            <SelectItem
                              key={currency.code}
                              value={currency.code}>
                              {currency.code} ({currency.name})
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              <FormField
                control={editForm.control}
                name="unit_of_measure"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.unit_of_measure')}*</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('form.unit_of_measure_placeholder')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={editForm.control}
                name="is_active"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3">
                    <div className="space-y-0.5">
                      <FormLabel>{t('form.is_active')}</FormLabel>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditDialogOpen(false)}>
                  {tSettings('common.cancel')}
                </Button>
                <Button
                  type="submit"
                  disabled={editForm.formState.isSubmitting}>
                  {editForm.formState.isSubmitting
                    ? tSettings('common.loading')
                    : tSettings('common.save')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* View Article Dialog */}
      {currentArticle && (
        <Dialog
          open={viewDialogOpen}
          onOpenChange={setViewDialogOpen}>
          <DialogContent className="sm:max-w-[550px]">
            <DialogHeader>
              <DialogTitle>
                {t('table.name')}: {currentArticle?.name}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <h4 className="font-semibold text-sm">{t('table.code')}</h4>
                  <p>{currentArticle.code}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-sm">{t('table.type')}</h4>
                  <p>
                    {t(`types.${currentArticle.type}`, {
                      defaultValue: currentArticle.type,
                    })}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="font-semibold text-sm">
                  {t('table.description')}
                </h4>
                <p>{currentArticle.description || '-'}</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <h4 className="font-semibold text-sm">
                    {t('form.gl_account')}
                  </h4>
                  <p>{getGLAccountName(currentArticle.default_gl) || '-'}</p>
                </div>
                <div>
                  <h4 className="font-semibold text-sm">
                    {t('form.vat_rate')}
                  </h4>
                  <p>{getVATRateName(currentArticle.default_vat) || '-'}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <h4 className="font-semibold text-sm">{t('table.price')}</h4>
                  <p>
                    {currentArticle.purchase_price
                      ? `${currentArticle.purchase_price} ${currentArticle.currency}`
                      : '-'}
                  </p>
                </div>
                <div>
                  <h4 className="font-semibold text-sm">
                    {t('form.unit_of_measure')}
                  </h4>
                  <p>{currentArticle.unit_of_measure || '-'}</p>
                </div>
              </div>

              <div>
                <h4 className="font-semibold text-sm">
                  {tSettings('common.status')}
                </h4>
                <p>
                  {currentArticle.is_active
                    ? tSettings('common.active')
                    : tSettings('common.inactive')}
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => setViewDialogOpen(false)}>
                {tSettings('common.close')}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
