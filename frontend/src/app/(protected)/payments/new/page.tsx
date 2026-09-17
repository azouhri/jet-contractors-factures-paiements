'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import '@/app/i18n'; // Import i18n initialization

// Custom hooks
import { useRole } from '@/hooks/useRole';

// API
import {
  paymentsApi,
  invoicesApi,
  currenciesApi,
  Invoice,
  Currency,
  BankAccount,
  CreatePaymentBatchData,
  PaymentBatch,
} from '../../../../lib/invoicingApi';

// UI Components
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { DatePicker } from '@/components/ui/date-picker';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { formatDate, appLocale } from '@/lib/utils';
import {
  ArrowLeft,
  CreditCard,
  RefreshCw,
  Save,
  AlertTriangle,
} from 'lucide-react';

export default function NewPaymentBatchPage() {
  const router = useRouter();
  const { isTreasury, isAdmin, canCreatePayment, isLoading: rolesLoading } = useRole();
  const { t } = useTranslation('payments');

  // Define the form schema with translations
  const formSchema = z.object({
    batch_number: z
      .string()
      .min(1, { message: t('new.details_section.batch_number_required') }),
    payment_date: z.date({
      required_error: t('new.details_section.payment_date_required'),
    }),
    currency: z
      .string()
      .min(1, { message: t('new.details_section.currency_required') }),
    description: z.string().optional(),
    selected_invoices: z
      .array(z.string())
      .min(1, { message: t('new.invoice_section.select_at_least_one') }),
  });

  type FormValues = z.infer<typeof formSchema>;

  // Redirect if user doesn't have permission
  useEffect(() => {
    // Wait for the roles to be known before deciding (otherwise every visit is redirected)
    if (rolesLoading) return;
    if (!canCreatePayment && !isTreasury && !isAdmin) {
      toast.error(t('toast.no_permission'));
      router.push('/payments');
    }
  }, [rolesLoading, canCreatePayment, isTreasury, isAdmin, router, t]);

  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [bankAccounts, setBankAccounts] = useState<BankAccount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [selectedCurrency, setSelectedCurrency] = useState<string>('');
  const [filteredInvoices, setFilteredInvoices] = useState<Invoice[]>([]);

  // Setup the form
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      batch_number: '',
      payment_date: new Date(),
      currency: '',
      description: '',
      selected_invoices: [],
    },
  });

  // Load currencies and invoices
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      try {
        // Fetch currencies
        const currenciesData = await currenciesApi.getAll();
        setCurrencies(currenciesData);

        // Invoices ready for payment: liability posted, or partially paid
        const [posted, partial] = await Promise.all([
          invoicesApi.getAll({ status: 'liability_posted' }),
          invoicesApi.getAll({ status: 'paid_partial' }),
        ]);
        setInvoices([...posted, ...partial]);

        // Fetch bank accounts
        const bankAccountsData = await paymentsApi.getCompanyBankAccounts();
        setBankAccounts(bankAccountsData);

        // Generate a new batch number (e.g., PB-YYYY-MM-NNNN)
        const today = new Date();
        const year = today.getFullYear();
        const month = String(today.getMonth() + 1).padStart(2, '0');
        const random = Math.floor(1000 + Math.random() * 9000); // 4-digit random number
        const batchNumber = `PB-${year}-${month}-${random}`;

        form.setValue('batch_number', batchNumber);
        form.setValue('payment_date', today);
      } catch (error) {
        toast.error(t('toast.currencies_load_failed'));
        console.error('Error loading data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [form, t]);

  // Filter invoices by selected currency
  useEffect(() => {
    if (selectedCurrency) {
      const filtered = invoices.filter(
        (invoice) => invoice.currency === selectedCurrency
      );
      setFilteredInvoices(filtered);

      // Clear selected invoices if currency changes
      form.setValue('selected_invoices', []);
    } else {
      setFilteredInvoices([]);
    }
  }, [selectedCurrency, invoices, form]);

  // Handle currency selection
  const handleCurrencyChange = (value: string) => {
    setSelectedCurrency(value);
    form.setValue('currency', value);
  };

  // Handle invoice selection
  const toggleInvoiceSelection = (invoiceId: string) => {
    const currentSelected = form.getValues('selected_invoices');
    if (currentSelected.includes(invoiceId)) {
      const updated = currentSelected.filter((id) => id !== invoiceId);
      form.setValue('selected_invoices', updated);
    } else {
      form.setValue('selected_invoices', [...currentSelected, invoiceId]);
    }
  };

  // Get the estimated total amount for selected invoices
  const calculateTotalAmount = () => {
    const selectedIds = form.getValues('selected_invoices');
    return filteredInvoices
      .filter((invoice) => selectedIds.includes(invoice.id))
      .reduce((sum, invoice) => sum + invoice.remaining_amount, 0);
  };

  // Handle form submission
  const onSubmit = async (data: FormValues) => {
    setSubmitting(true);

    try {
      // Get the code_tiers (supplier code) from the first selected invoice
      const selectedInvoices = filteredInvoices.filter((inv) =>
        data.selected_invoices.includes(inv.id)
      );

      // Check if all selected invoices have the same supplier
      const supplierCodes = [
        ...new Set(selectedInvoices.map((inv) => inv.code_tiers)),
      ];
      if (supplierCodes.length !== 1) {
        toast.error(t('new.form_actions.same_supplier_error'));
        setSubmitting(false);
        return;
      }

      const codeTiers = supplierCodes[0];

      // Pay from the company account held in the selected currency
      const sameCurrency = bankAccounts.filter(
        (acc) => acc.currency === data.currency && acc.is_active !== false
      );
      const bankAccount =
        sameCurrency.find((acc) => acc.is_default_account) || sameCurrency[0];
      if (!bankAccount) {
        toast.error(
          t('new.form_actions.no_bank_account', { currency: data.currency })
        );
        setSubmitting(false);
        return;
      }

      // Step 1: Create the payment batch with required fields
      const paymentBatchData: CreatePaymentBatchData = {
        code_tiers: codeTiers,
        currency: data.currency,
        fx_rate: Number(selectedInvoices[0]?.fx_rate) || 1,
        bank_account: bankAccount.code || '',
        company_bank_account: bankAccount.code || '',
        payment_date: data.payment_date.toISOString().split('T')[0],
        type: 'batch',
      };

      const response = await paymentsApi.create(paymentBatchData);

      // Step 2: Update the batch with description and batch number if needed
      if (data.batch_number || data.description) {
        await paymentsApi.update(response.id, {
          batch_number: data.batch_number,
          description: data.description || '',
        } as Partial<PaymentBatch>);
      }

      // Step 3: Add invoices to the payment batch
      for (const invoiceId of data.selected_invoices) {
        const invoice = filteredInvoices.find((inv) => inv.id === invoiceId);
        if (invoice) {
          await paymentsApi.addInvoice(response.id, {
            invoice_id: invoiceId,
            amount_applied: invoice.remaining_amount,
          });
        }
      }

      toast.success(t('toast.payment_created'));
      router.push(`/payments/${response.id}`);
    } catch (error) {
      toast.error(t('toast.payment_created_error'));
      console.error('Error creating payment batch:', error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="container mx-auto py-8">
      <div className="flex items-center mb-6">
        <Button
          variant="outline"
          className="mr-4"
          onClick={() => router.push('/payments')}>
          <ArrowLeft className="h-4 w-4 mr-2" />
          {t('new.back')}
        </Button>
        <h1 className="text-3xl font-bold">{t('new.title')}</h1>
      </div>

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-6">
          <div className="grid md:grid-cols-2 gap-6">
            <Card>
              <CardHeader>
                <CardTitle>{t('new.details_section.title')}</CardTitle>
                <CardDescription>
                  {t('new.details_section.description')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control}
                  name="batch_number"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('new.details_section.batch_number')}
                      </FormLabel>
                      <FormControl>
                        <Input {...field} />
                      </FormControl>
                      <FormDescription>
                        {t('new.details_section.batch_number_description')}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="payment_date"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>
                        {t('new.details_section.payment_date')}
                      </FormLabel>
                      <DatePicker
                        date={field.value}
                        setDate={field.onChange}
                      />
                      <FormDescription>
                        {t('new.details_section.payment_date_description')}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('new.details_section.currency')}</FormLabel>
                      <Select
                        onValueChange={(value) => handleCurrencyChange(value)}
                        defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger>
                            <SelectValue
                              placeholder={t(
                                'new.details_section.select_currency'
                              )}
                            />
                          </SelectTrigger>
                        </FormControl>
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
                      <FormDescription>
                        {t('new.details_section.currency_description')}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="description"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('new.details_section.description')}
                      </FormLabel>
                      <FormControl>
                        <Textarea
                          {...field}
                          placeholder={t(
                            'new.details_section.description_placeholder'
                          )}
                          rows={3}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>{t('new.summary_section.title')}</CardTitle>
                <CardDescription>
                  {t('new.summary_section.description')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {selectedCurrency ? (
                  <>
                    <div className="bg-muted/50 p-4 rounded-md">
                      <h3 className="font-semibold mb-2">
                        {t('new.summary_section.overview')}
                      </h3>
                      <dl className="grid grid-cols-2 gap-4">
                        <div>
                          <dt className="text-sm font-medium text-muted-foreground">
                            {t('new.summary_section.currency')}
                          </dt>
                          <dd className="text-lg font-semibold">
                            {selectedCurrency} (
                            {
                              currencies.find(
                                (c) => c.code === selectedCurrency
                              )?.name
                            }
                            )
                          </dd>
                        </div>
                        <div>
                          <dt className="text-sm font-medium text-muted-foreground">
                            {t('new.summary_section.total_amount')}
                          </dt>
                          <dd className="text-lg font-semibold">
                            {
                              currencies.find(
                                (c) => c.code === selectedCurrency
                              )?.symbol
                            }{' '}
                            {calculateTotalAmount().toLocaleString(appLocale()).replace(/ /g, ' ')}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-sm font-medium text-muted-foreground">
                            {t('new.summary_section.invoices_selected')}
                          </dt>
                          <dd className="text-lg font-semibold">
                            {form.getValues('selected_invoices').length}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="flex justify-end">
                      <Button
                        type="submit"
                        disabled={submitting}>
                        {submitting ? (
                          <>
                            <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                            {t('new.summary_section.processing')}
                          </>
                        ) : (
                          <>
                            <Save className="h-4 w-4 mr-2" />
                            {t('new.summary_section.create_payment_batch')}
                          </>
                        )}
                      </Button>
                    </div>
                  </>
                ) : (
                  <Alert>
                    <AlertTriangle className="h-4 w-4" />
                    <AlertTitle>
                      {t('new.summary_section.select_currency')}
                    </AlertTitle>
                    <AlertDescription>
                      {t('new.summary_section.currency_required')}
                    </AlertDescription>
                  </Alert>
                )}
              </CardContent>
            </Card>
          </div>

          <FormField
            control={form.control}
            name="selected_invoices"
            render={() => (
              <FormItem>
                <FormLabel>{t('new.invoice_section.title')}</FormLabel>
                <FormControl>
                  <Card>
                    <CardContent className="pt-6">
                      {loading ? (
                        <div className="flex justify-center py-8">
                          <p>{t('new.invoice_section.loading_invoices')}</p>
                        </div>
                      ) : !selectedCurrency ? (
                        <Alert>
                          <AlertTriangle className="h-4 w-4" />
                          <AlertTitle>
                            {t('new.invoice_section.no_currency')}
                          </AlertTitle>
                          <AlertDescription>
                            {t('new.invoice_section.select_currency_message')}
                          </AlertDescription>
                        </Alert>
                      ) : filteredInvoices.length === 0 ? (
                        <Alert>
                          <AlertTriangle className="h-4 w-4" />
                          <AlertTitle>
                            {t('new.invoice_section.no_invoices')}
                          </AlertTitle>
                          <AlertDescription>
                            {t('new.invoice_section.no_invoices_currency', {
                              currency: selectedCurrency,
                            })}
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-12"></TableHead>
                              <TableHead>
                                {t('new.invoice_section.invoice_number')}
                              </TableHead>
                              <TableHead>
                                {t('new.invoice_section.supplier')}
                              </TableHead>
                              <TableHead>
                                {t('new.invoice_section.date')}
                              </TableHead>
                              <TableHead>
                                {t('new.invoice_section.remaining_amount')}
                              </TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredInvoices.map((invoice) => (
                              <TableRow key={invoice.id}>
                                <TableCell>
                                  <Checkbox
                                    checked={form
                                      .getValues('selected_invoices')
                                      .includes(invoice.id)}
                                    onCheckedChange={() =>
                                      toggleInvoiceSelection(invoice.id)
                                    }
                                  />
                                </TableCell>
                                <TableCell className="font-medium">
                                  {invoice.invoice_number}
                                </TableCell>
                                <TableCell>{invoice.code_tiers}</TableCell>
                                <TableCell>
                                  {formatDate(invoice.invoice_date)}
                                </TableCell>
                                <TableCell>
                                  {
                                    currencies.find(
                                      (c) => c.code === selectedCurrency
                                    )?.symbol
                                  }{' '}
                                  {invoice.remaining_amount.toLocaleString(appLocale()).replace(/ /g, ' ')}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      )}
                    </CardContent>
                  </Card>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              className="mr-2"
              onClick={() => router.push('/payments')}>
              {t('new.form_actions.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={submitting}>
              {submitting ? (
                <>
                  <RefreshCw className="h-4 w-4 mr-2 animate-spin" />
                  {t('new.form_actions.processing')}
                </>
              ) : (
                <>
                  <CreditCard className="h-4 w-4 mr-2" />
                  {t('new.form_actions.create')}
                </>
              )}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
