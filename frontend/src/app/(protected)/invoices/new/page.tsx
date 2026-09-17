'use client';
// TODO: Backend Issue: The remaining_amount field is not being automatically set
// in the backend as expected. The serializer marks it as read-only, and the model's
// save() method should set it to total_ttc, but this isn't working.
//
// Backend Fix Needed:
// 1. Check InvoiceSerializer to make sure read-only fields are processed correctly
// 2. Ensure the Invoice.save() method is properly setting remaining_amount
// 3. Verify the invoice creation view is handling FormData correctly
//
// Until the backend is fixed, invoices can't be created through this form.

import { readableSpaces } from '@/lib/utils';
import { useState, useEffect, useMemo, useCallback } from 'react';
import { useForm, useFieldArray } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { ApiError } from '@/lib/api';
import { useTranslation } from 'react-i18next';

// Custom hooks
import { useRole, useProtectedRoute } from '@/hooks/useRole';

// API imports
import {
  Currency,
  suppliersApi,
  articlesApi,
  currenciesApi,
  vatRatesApi,
  glAccountsApi,
  invoicesApi,
} from '../../../../lib/invoicingApi';

// UI Components
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
import { DatePicker } from '@/components/ui/date-picker';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Trash2, Plus, File } from 'lucide-react';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { PageLoader } from '@/components/ui/loader';

// Define interfaces
interface Supplier {
  code: string;
  legal_name: string;
  currency: string;
  default_gl?: string;
  is_active?: boolean;
}

interface Article {
  code: string;
  name: string;
  default_gl: string | { code: string };
  default_vat: number;
  unit_price: number;
  purchase_price?: number;
}

interface VATRate {
  code: string;
  rate: number;
  description?: string;
  is_active: boolean;
}

// Define an interface for the GL account
interface GLAccount {
  code: string;
  name: string;
  description?: string;
  is_active: boolean;
}

// Validation schema (messages resolved through i18n)
type TranslateFn = (key: string) => string;

const buildInvoiceLineSchema = (t: TranslateFn) =>
  z.object({
    line_no: z.number().positive(),
    code_art: z.string().min(1, t('new.validation.article_code_required')),
    article_name: z.string().optional(),
    gl_account: z.string().min(1, t('new.validation.gl_account_required')),
    qty: z.number().positive(t('new.validation.qty_positive')),
    unit_price: z.number().positive(t('new.validation.unit_price_positive')),
    tva: z.number().min(0, t('new.validation.vat_rate_non_negative')),
    amount_ht: z.number().positive(t('new.validation.amount_positive')),
  });

const buildInvoiceSchema = (t: TranslateFn) =>
  z.object({
    type: z.literal('F'), // Hard-coded to 'F' for supplier invoices
    code_tiers: z.string().min(1, t('new.validation.supplier_code_required')),
    supplier_name: z.string().optional(),
    currency: z.string().min(1, t('new.validation.currency_required')),
    fx_rate: z.number().positive(t('new.validation.fx_rate_positive')),
    invoice_date: z.date(),
    invoice_number: z
      .string()
      .min(1, t('new.validation.invoice_number_required')),
    total_ht: z.number().min(0),
    total_ttc: z.number().min(0),
    status: z.literal('0'), // Hard-coded to '0' for draft
    lines: z
      .array(buildInvoiceLineSchema(t))
      .min(1, t('new.items_section.min_one_line')),
    document_type: z
      .string()
      .min(1, t('new.validation.document_type_required')),
    document_uploaded: z.boolean().refine((value) => value === true, {
      message: t('new.validation.document_upload_required'),
    }),
  });

type InvoiceFormValues = z.infer<ReturnType<typeof buildInvoiceSchema>>;

// Add a debounce utility
const debounce = (fn: Function, ms = 300) => {
  let timeoutId: ReturnType<typeof setTimeout>;
  return function (this: any, ...args: any[]) {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn.apply(this, args), ms);
  };
};

export default function NewInvoicePage() {
  const { t } = useTranslation('invoices');
  const invoiceSchema = useMemo(() => buildInvoiceSchema(t), [t]);
  const { isLoading, hasAccess } = useProtectedRoute(['assistant', 'admin']);
  const { isAssistant, isAdmin } = useRole();
  const router = useRouter();

  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [articles, setArticles] = useState<Article[]>([]);
  const [vatRates, setVatRates] = useState<VATRate[]>([]);
  const [expenseAccounts, setExpenseAccounts] = useState<GLAccount[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(
    null
  );
  const [localCurrency, setLocalCurrency] = useState<string>('XOF'); // Default local currency
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const form = useForm<InvoiceFormValues>({
    resolver: zodResolver(invoiceSchema),
    defaultValues: {
      type: 'F', // Hard-coded to 'F' for supplier invoices
      code_tiers: '',
      supplier_name: '',
      currency: localCurrency, // Set default to localCurrency
      fx_rate: 1,
      invoice_date: new Date(),
      invoice_number: '',
      total_ht: 0,
      total_ttc: 0,
      status: '0', // Hard-coded to '0' for draft
      document_type: 'invoice', // Default document type
      document_uploaded: false, // Document upload validation
      lines: [
        {
          line_no: 1,
          code_art: '',
          article_name: '',
          gl_account: '',
          qty: 1,
          unit_price: 0,
          tva: 18, // Ensure this is a number (18%)
          amount_ht: 0,
        },
      ],
    },
  });

  const { fields, append, remove, update } = useFieldArray({
    control: form.control,
    name: 'lines',
  });

  // Watch the currency value for exchange rate disabling logic
  const currentCurrency = form.watch('currency');

  // Format number as currency
  const formatCurrency = useCallback(
    (
      value: number,
      currencyCode: string = form.getValues('currency') || 'XOF'
    ) => {
      return readableSpaces(
        new Intl.NumberFormat('fr-FR', {
          style: 'currency',
          currency: currencyCode,
          minimumFractionDigits: 2,
        }).format(value)
      );
    },
    [form]
  );

  // Calculate total excluding tax
  const calculateTotalHT = useCallback(() => {
    const lines = form.getValues('lines');
    return lines.reduce((sum, line) => sum + (line.amount_ht || 0), 0);
  }, [form]);

  // Calculate total including tax
  const calculateTotalTTC = useCallback(() => {
    const lines = form.getValues('lines');
    return lines.reduce((sum, line) => {
      const lineAmount = line.amount_ht || 0;
      const vatRate = line.tva || 0;
      const vatAmount = lineAmount * (vatRate / 100);

      // Debug log to check VAT calculation
      console.log(
        `Line: ${line.line_no}, Amount: ${lineAmount}, VAT Rate: ${vatRate}%, VAT Amount: ${vatAmount}`
      );

      return sum + lineAmount + vatAmount;
    }, 0);
  }, [form]);

  // Calculate both totals and update the form
  const calculateTotals = useCallback(() => {
    const totalHT = calculateTotalHT();
    const totalTTC = calculateTotalTTC();

    form.setValue('total_ht', totalHT);
    form.setValue('total_ttc', totalTTC);
  }, [form, calculateTotalHT, calculateTotalTTC]);

  // Calculate line amount when quantity or unit price changes
  const calculateLineAmount = useCallback(
    (index: number) => {
      const lines = form.getValues('lines');
      const line = lines[index];

      if (line.qty && line.unit_price) {
        const newAmount = line.qty * line.unit_price;

        // Update the line with the new amount
        update(index, {
          ...line,
          amount_ht: newAmount,
        });

        // Recalculate totals
        calculateTotals();
      }
    },
    [form, update, calculateTotals]
  );

  // Debounced version of calculateLineAmount
  const debouncedCalculateLineAmount = useMemo(
    () => debounce(calculateLineAmount, 300),
    [calculateLineAmount]
  );

  // Add a new line
  const addLine = useCallback(() => {
    const lines = form.getValues('lines');
    const newLineNo =
      lines.length > 0 ? Math.max(...lines.map((l) => l.line_no)) + 1 : 1;

    append({
      line_no: newLineNo,
      code_art: '',
      article_name: '',
      gl_account: '',
      qty: 1,
      unit_price: 0,
      tva: 18, // Ensure this is a number, not a string
      amount_ht: 0,
    });
  }, [form, append]);

  // Recalculate all line amounts and totals
  const recalculateAllAmounts = useCallback(() => {
    const lines = form.getValues('lines');
    lines.forEach((_, index) => calculateLineAmount(index));
    calculateTotals();
  }, [form, calculateLineAmount, calculateTotals]);

  // Handle supplier selection
  const handleSupplierChange = async (supplierCode: string) => {
    try {
      // Fetch supplier details from API
      const supplier = await suppliersApi.get(supplierCode);

      if (supplier) {
        setSelectedSupplier(supplier);

        // Update form with supplier details
        form.setValue('supplier_name', supplier.legal_name);
        form.setValue('currency', supplier.currency);

        // Set exchange rate to 1 if currency is local, otherwise leave as is
        if (supplier.currency === localCurrency) {
          form.setValue('fx_rate', 1);
        }

        // Recalculate amounts when supplier changes
        recalculateAllAmounts();
      }
    } catch (error) {
      console.error('Error fetching supplier details:', error);
      toast.error(t('toast.suppliers_load_failed'));
    }
  };

  // Handle article selection - updated to use local state instead of API call
  const handleArticleChange = (articleCode: string, index: number) => {
    try {
      // Find article in local state instead of making API call
      const article = articles.find((art) => art.code === articleCode);

      console.log('Selected article:', article); // Debug log

      if (article) {
        const lines = form.getValues('lines');
        const line = lines[index];

        console.log('Current line before update:', line); // Debug log
        console.log('Article purchase_price:', article.purchase_price); // Debug purchase price

        // Get the VAT rate as a number
        const vatRate =
          article.default_vat !== undefined &&
          article.default_vat !== null &&
          !isNaN(Number(article.default_vat))
            ? Number(article.default_vat)
            : 18; // Default to 18% if invalid

        // Ensure unit_price is a valid number, with a fallback to 0
        const unitPrice =
          // First try to use purchase_price (preferred for supplier invoices)
          article.purchase_price !== undefined &&
          article.purchase_price !== null &&
          !isNaN(Number(article.purchase_price))
            ? Number(article.purchase_price)
            : // Fall back to unit_price if purchase_price is not available
            article.unit_price !== undefined &&
              article.unit_price !== null &&
              !isNaN(Number(article.unit_price))
            ? Number(article.unit_price)
            : 0;

        console.log('Article purchase_price:', article.purchase_price); // Debug purchase price
        console.log('Calculated unit price to use:', unitPrice); // Debug calculated unit price

        // Update line with article details
        update(index, {
          ...line,
          code_art: article.code,
          article_name: article.name,
          gl_account:
            typeof article.default_gl === 'object' &&
            article.default_gl &&
            'code' in article.default_gl
              ? article.default_gl.code
              : article.default_gl,
          tva: vatRate,
          unit_price: unitPrice, // Always use the calculated unit price
        });

        console.log('Article default_gl:', article.default_gl); // Debug gl account
        console.log('Updated line with unit price:', unitPrice); // Debug log

        // Recalculate the line amount
        calculateLineAmount(index);
      } else {
        // Article not found in local state
        toast.error(t('toast.article_not_found', { code: articleCode }));

        // Reset article code but keep other line data
        const lines = form.getValues('lines');
        const line = lines[index];

        update(index, {
          ...line,
          code_art: '', // Reset article code
          article_name: '', // Clear article name
        });
      }
    } catch (error) {
      console.error('Error processing article selection:', error);
      toast.error(
        t('toast.action_failed', {
          action: t('new.items_section.item_selection'),
        })
      );
    }
  };

  // Handle file selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setSelectedFile(file);
      form.setValue('document_uploaded', true);
      form.clearErrors('document_uploaded');
    }
  };

  // Handle form submission
  const onSubmit = async (data: InvoiceFormValues) => {
    try {
      setLoading(true);

      // Basic validation checks
      if (!selectedFile) {
        toast.error(t('detail.file_required'));
        setLoading(false);
        return;
      }

      if (data.lines.length === 0) {
        toast.error(t('new.items_section.min_one_line'));
        setLoading(false);
        return;
      }

      // Force recalculation of all line amounts and totals before submission
      data.lines.forEach((_, index) => calculateLineAmount(index));

      // Calculate totals before submission to ensure they're up to date
      const totalHT = calculateTotalHT();
      const totalTTC = calculateTotalTTC();
      data.total_ht = totalHT;
      data.total_ttc = totalTTC;

      // Create FormData object
      const formData = new FormData();

      // Add all required fields
      formData.append('document_url', selectedFile as File);
      formData.append('document_type', data.document_type);
      formData.append('type', 'F');
      formData.append('code_tiers', data.code_tiers);
      formData.append('currency', data.currency);
      formData.append('fx_rate', data.fx_rate.toString());
      formData.append(
        'invoice_date',
        data.invoice_date.toISOString().split('T')[0]
      );
      formData.append('invoice_number', data.invoice_number);
      formData.append('total_ht', data.total_ht.toString());
      formData.append('total_ttc', data.total_ttc.toString());
      formData.append('status', 'draft');

      // Process lines to match expected format for DRF nested serializers
      // Ensure we have a clean, properly formatted array of lines
      const lines = data.lines.map((line) => ({
        line_no: line.line_no,
        code_art: line.code_art,
        article_name: line.article_name || '',
        gl_account: line.gl_account,
        qty: line.qty,
        unit_price: line.unit_price,
        tva: line.tva,
        // Always derive the line amount from quantity x unit price (the debounced
        // recalculation may not have run yet when the user submits quickly)
        amount_ht: Number(line.qty) * Number(line.unit_price),
      }));

      // Convert to JSON and add to FormData
      formData.append('lines', JSON.stringify(lines));

      // Debug the form data
      console.log('FormData being sent:');
      for (const pair of formData.entries()) {
        console.log(
          pair[0] +
            ': ' +
            (typeof pair[1] === 'object' && 'name' in pair[1]
              ? pair[1].name
              : pair[1])
        );
      }

      // Send the request
      const result = await invoicesApi.create(formData);

      // Success handling
      toast.success(t('toast.invoice_created'), {
        description: t('toast.invoice_created_message', {
          number: result.invoice_number,
        }),
        duration: 5000,
        position: 'top-center',
      });

      router.push('/invoices');
    } catch (error) {
      console.error('Error creating invoice:', error);

      let errorMessage = t('toast.action_failed', {
        action: t('new.form_actions.create'),
      });

      // Custom error handling for our ApiError class
      if (error instanceof ApiError && error.errorDetails) {
        const errorDetails = error.errorDetails;

        // Check for invoice_number error specifically
        if (
          errorDetails.invoice_number &&
          Array.isArray(errorDetails.invoice_number) &&
          errorDetails.invoice_number.length > 0
        ) {
          errorMessage = errorDetails.invoice_number[0];
        }
        // If not invoice_number, check if it's another field error
        else {
          // Try to format the error details into a readable message
          const formattedErrors = Object.entries(errorDetails)
            .map(([field, msgs]) => {
              if (Array.isArray(msgs) && msgs.length > 0) {
                return `${field}: ${msgs[0]}`;
              }
              return `${field}: ${JSON.stringify(msgs)}`;
            })
            .join(', ');

          if (formattedErrors) {
            errorMessage = t('toast.validation_error', {
              errors: formattedErrors,
            });
          }
        }
      }

      toast.error(errorMessage, {
        duration: 7000,
        position: 'top-center',
      });
    } finally {
      setLoading(false);
    }
  };

  // Load currencies, suppliers, articles, VAT rates, and expense accounts when component mounts
  useEffect(() => {
    const loadData = async () => {
      try {
        // Get currency data from the API
        const currencyData = await currenciesApi.getAll(true);
        setCurrencies(currencyData);

        // Get supplier data from the API
        const supplierData = await suppliersApi.getAll();
        // Filter active suppliers client-side
        const activeSuppliers = supplierData.filter(
          (supplier) => supplier.is_active === true
        );
        setSuppliers(activeSuppliers);

        // Get article data from the API with expanded=true to get full details
        const articleData = await articlesApi.getAll({
          is_active: true,
          expanded: true,
        });
        setArticles(articleData);

        // Get VAT rate data from the API
        const vatRateData = await vatRatesApi.getAll({ is_active: true });
        setVatRates(vatRateData);

        // Get expense accounts from the API with fallback to client-side filtering
        try {
          const expenseAccountsData = await glAccountsApi.getExpenseAccounts();
          setExpenseAccounts(expenseAccountsData);
        } catch (error) {
          console.warn(
            'Failed to load expense accounts from API, using client-side filtering',
            error
          );
          // Fallback: Get all GL accounts and filter client-side
          const allGLAccounts = await glAccountsApi.getAll();
          const filteredAccounts = allGLAccounts.filter(
            (account) =>
              account.account_class === '6' && account.allow_posting === true
          );
          setExpenseAccounts(filteredAccounts);
        }
      } catch (error) {
        toast.error(t('toast.load_failed'));
        console.error('Error loading data:', error);
      }
    };

    loadData();
  }, []);

  // Watch for supplier code changes and update supplier data
  useEffect(() => {
    const subscription = form.watch((value, { name }) => {
      if (name === 'code_tiers' && value.code_tiers) {
        handleSupplierChange(value.code_tiers);
      }
    });

    return () => subscription.unsubscribe();
  }, [form, handleSupplierChange]);

  if (isLoading) {
    return <PageLoader />;
  }

  if (!hasAccess) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>{t('common.access_denied')}</CardTitle>
            <CardDescription>{t('toast.no_permission')}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="container mx-auto py-4">
      <Card className="shadow-sm">
        <CardHeader className="pb-4">
          <CardTitle>{t('new.title')}</CardTitle>
          <CardDescription>{t('new.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form
              onSubmit={form.handleSubmit(onSubmit)}
              className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* Supplier */}
                <FormField
                  control={form.control}
                  name="code_tiers"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('new.details_section.supplier')}</FormLabel>
                      <FormControl>
                        <Select
                          onValueChange={(value) => {
                            field.onChange(value);
                            handleSupplierChange(value);
                          }}
                          value={field.value}>
                          <SelectTrigger className="w-full">
                            <SelectValue
                              placeholder={t(
                                'new.details_section.supplier_description'
                              )}
                            />
                          </SelectTrigger>
                          <SelectContent>
                            {suppliers.map((supplier) => (
                              <SelectItem
                                key={supplier.code}
                                value={supplier.code}>
                                {supplier.code} - {supplier.legal_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Supplier Name (read-only, auto-filled) */}
                <FormField
                  control={form.control}
                  name="supplier_name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('new.details_section.supplier_name')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          readOnly
                          {...field}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                {/* Invoice Number */}
                <FormField
                  control={form.control}
                  name="invoice_number"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('new.details_section.invoice_number')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t(
                            'new.details_section.invoice_number_description'
                          )}
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Invoice Date */}
                <FormField
                  control={form.control}
                  name="invoice_date"
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                      <FormLabel>
                        {t('new.details_section.invoice_date')}
                      </FormLabel>
                      <DatePicker
                        value={field.value}
                        onChange={field.onChange}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Currency */}
                <FormField
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('new.details_section.currency')}</FormLabel>
                      <Select
                        onValueChange={(value) => {
                          field.onChange(value);
                          // Update exchange rate to 1 for local currency
                          if (value === localCurrency) {
                            form.setValue('fx_rate', 1);
                          }
                          // Force re-render to update disabled state
                          form.trigger('currency');
                          // Recalculate amounts when currency changes
                          recalculateAllAmounts();
                        }}
                        value={field.value}>
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue
                              placeholder={t(
                                'new.details_section.currency_description'
                              )}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {currencies.map((currency) => (
                            <SelectItem
                              key={currency.code}
                              value={currency.code}>
                              {currency.code} - {currency.symbol}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {/* Exchange Rate */}
                <FormField
                  control={form.control}
                  name="fx_rate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('new.details_section.exchange_rate')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.0001"
                          min="0.0001"
                          {...field}
                          onChange={(e) =>
                            field.onChange(parseFloat(e.target.value))
                          }
                          disabled={currentCurrency === localCurrency}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <div className="flex justify-end space-x-4 mt-2">
                <FormField
                  control={form.control}
                  name="total_ht"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('new.summary_section.subtotal')}</FormLabel>
                      <FormControl>
                        <Input
                          readOnly
                          value={formatCurrency(field.value)}
                          className="w-40"
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="total_ttc"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>
                        {t('new.summary_section.total_amount')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          readOnly
                          value={formatCurrency(field.value)}
                          className="w-40"
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>

              <Separator className="my-4" />

              {/* Document Upload Section */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <h3 className="text-md font-medium mb-2">
                    {t('detail.invoice_document')}
                  </h3>
                  <p className="text-xs text-muted-foreground mb-2">
                    {t('detail.document_required')}
                  </p>

                  {/* Document Type */}
                  <FormField
                    control={form.control}
                    name="document_type"
                    render={({ field }) => (
                      <FormItem className="space-y-2">
                        <FormLabel>{t('detail.document_type')}</FormLabel>
                        <FormControl>
                          <RadioGroup
                            onValueChange={field.onChange}
                            value={field.value}
                            className="grid grid-cols-2 gap-2">
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem
                                value="invoice"
                                id="invoice"
                              />
                              <Label htmlFor="invoice">{t('title')}</Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem
                                value="purchase_order"
                                id="purchase_order"
                              />
                              <Label htmlFor="purchase_order">
                                {t('detail.purchase_order')}
                              </Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem
                                value="delivery_note"
                                id="delivery_note"
                              />
                              <Label htmlFor="delivery_note">
                                {t('detail.delivery_note')}
                              </Label>
                            </div>
                            <div className="flex items-center space-x-2">
                              <RadioGroupItem
                                value="other"
                                id="other"
                              />
                              <Label htmlFor="other">
                                {t('detail.other_document')}
                              </Label>
                            </div>
                          </RadioGroup>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>

                {/* Document Upload */}
                <div>
                  <FormField
                    control={form.control}
                    name="document_uploaded"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel
                          className={`mb-2 block ${
                            form.formState.errors.document_uploaded
                              ? 'text-destructive'
                              : ''
                          }`}>
                          {t('detail.upload_document')}{' '}
                          <span className="text-destructive">*</span>
                        </FormLabel>
                        <FormControl>
                          <div
                            className={`border border-dashed rounded-md p-4 flex flex-col items-center justify-center bg-muted/50 h-[140px] ${
                              form.formState.errors.document_uploaded
                                ? 'border-destructive'
                                : 'border-border'
                            }`}>
                            {!selectedFile ? (
                              <div className="space-y-2 text-center">
                                <div className="mx-auto h-10 w-10 text-muted-foreground flex items-center justify-center">
                                  <File
                                    className={`h-6 w-6 ${
                                      form.formState.errors.document_uploaded
                                        ? 'text-destructive'
                                        : ''
                                    }`}
                                  />
                                </div>
                                <div className="flex text-sm text-muted-foreground">
                                  <label
                                    htmlFor="file-upload"
                                    className={`relative cursor-pointer bg-card rounded-md font-medium ${
                                      form.formState.errors.document_uploaded
                                        ? 'text-destructive hover:text-destructive/80'
                                        : 'text-primary hover:text-primary-600'
                                    } focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-primary-500`}>
                                    <span>{t('detail.upload_file')}</span>
                                    <input
                                      id="file-upload"
                                      name="file-upload"
                                      type="file"
                                      className="sr-only"
                                      onChange={(e) => {
                                        handleFileChange(e);
                                        field.onChange(
                                          e.target.files &&
                                            e.target.files.length > 0
                                        );
                                      }}
                                      accept=".pdf,.jpeg,.jpg,.png,.doc,.docx"
                                    />
                                  </label>
                                  <p className="pl-1">
                                    {t('detail.drag_drop')}
                                  </p>
                                </div>
                                <p
                                  className={`text-xs ${
                                    form.formState.errors.document_uploaded
                                      ? 'text-destructive'
                                      : 'text-muted-foreground'
                                  }`}>
                                  {t('detail.file_format')}
                                </p>
                              </div>
                            ) : (
                              <div className="text-center">
                                <p className="text-sm font-medium">
                                  {selectedFile.name}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {(selectedFile.size / 1024).toFixed(1)} KB
                                </p>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedFile(null);
                                    field.onChange(false);
                                  }}
                                  className="mt-2">
                                  {t('detail.remove_file')}
                                </Button>
                              </div>
                            )}
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                </div>
              </div>

              <Separator className="my-4" />

              {/* Invoice Lines Section */}
              <div>
                <h3 className="text-md font-medium mb-2">
                  {t('new.items_section.title')}
                </h3>
                <div className="border rounded-md overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="w-16">
                          {t('new.items_section.line_number')}
                        </TableHead>
                        <TableHead className="w-36">
                          {t('new.items_section.item')}
                        </TableHead>
                        <TableHead>
                          {t('new.items_section.description')}
                        </TableHead>
                        <TableHead className="w-36">
                          {t('new.items_section.gl_account')}
                        </TableHead>
                        <TableHead className="w-20">
                          {t('new.items_section.quantity')}
                        </TableHead>
                        <TableHead className="w-28">
                          {t('new.items_section.unit_price')}
                        </TableHead>
                        <TableHead className="w-24">
                          {t('new.items_section.vat_rate')}
                        </TableHead>
                        <TableHead className="w-28">
                          {t('list.total_ht')}
                        </TableHead>
                        <TableHead className="w-12"></TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fields.length === 0 ? (
                        <TableRow>
                          <TableCell
                            colSpan={9}
                            className="text-center py-4">
                            {t('new.items_section.no_items')}
                          </TableCell>
                        </TableRow>
                      ) : (
                        fields.map((field, index) => (
                          <TableRow key={field.id}>
                            {/* Line Number */}
                            <TableCell>
                              <Input
                                type="number"
                                value={field.line_no}
                                disabled
                                className="w-full"
                              />
                            </TableCell>

                            {/* Article Code */}
                            <TableCell>
                              <FormField
                                control={form.control}
                                name={`lines.${index}.code_art`}
                                render={({ field }) => (
                                  <FormItem>
                                    <Select
                                      onValueChange={(value) => {
                                        field.onChange(value);
                                        handleArticleChange(value, index);
                                      }}
                                      value={field.value}>
                                      <FormControl>
                                        <SelectTrigger className="w-full">
                                          <SelectValue placeholder={t('new.items_section.select_article')} />
                                        </SelectTrigger>
                                      </FormControl>
                                      <SelectContent>
                                        {articles.map((article) => (
                                          <SelectItem
                                            key={article.code}
                                            value={article.code}>
                                            {article.code}
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </TableCell>

                            {/* Article Description */}
                            <TableCell>
                              <FormField
                                control={form.control}
                                name={`lines.${index}.article_name`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormControl>
                                      <Input
                                        readOnly
                                        {...field}
                                      />
                                    </FormControl>
                                  </FormItem>
                                )}
                              />
                            </TableCell>

                            {/* GL Account */}
                            <TableCell>
                              <FormField
                                control={form.control}
                                name={`lines.${index}.gl_account`}
                                render={({ field }) => (
                                  <FormItem>
                                    <Select
                                      onValueChange={field.onChange}
                                      value={field.value}>
                                      <FormControl>
                                        <SelectTrigger className="w-full">
                                          <SelectValue placeholder={t('new.items_section.select_gl')} />
                                        </SelectTrigger>
                                      </FormControl>
                                      <SelectContent>
                                        {expenseAccounts.map(
                                          (account: GLAccount) => (
                                            <SelectItem
                                              key={account.code}
                                              value={account.code}>
                                              {account.code} - {account.name}
                                            </SelectItem>
                                          )
                                        )}
                                      </SelectContent>
                                    </Select>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </TableCell>

                            {/* Quantity */}
                            <TableCell>
                              <FormField
                                control={form.control}
                                name={`lines.${index}.qty`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormControl>
                                      <Input
                                        type="number"
                                        min="1"
                                        step="1"
                                        {...field}
                                        onChange={(e) => {
                                          // Just update the value without immediate calculation
                                          field.onChange(
                                            parseFloat(e.target.value) || 1
                                          );
                                        }}
                                        // Add onBlur to calculate only when leaving the field
                                        onBlur={() =>
                                          debouncedCalculateLineAmount(index)
                                        }
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </TableCell>

                            {/* Unit Price */}
                            <TableCell>
                              <FormField
                                control={form.control}
                                name={`lines.${index}.unit_price`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormControl>
                                      <Input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        {...field}
                                        onChange={(e) => {
                                          // Just update the value without immediate calculation
                                          field.onChange(
                                            parseFloat(e.target.value) || 0
                                          );
                                        }}
                                        // Add onBlur to calculate only when leaving the field
                                        onBlur={() =>
                                          debouncedCalculateLineAmount(index)
                                        }
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </TableCell>

                            {/* VAT Rate */}
                            <TableCell>
                              <FormField
                                control={form.control}
                                name={`lines.${index}.tva`}
                                render={({ field }) => (
                                  <FormItem>
                                    <Select
                                      onValueChange={(value) => {
                                        const numValue = parseFloat(value);
                                        field.onChange(numValue);
                                        // Update the line with the new VAT rate
                                        const lines = form.getValues('lines');
                                        const line = lines[index];
                                        update(index, {
                                          ...line,
                                          tva: numValue,
                                        });
                                        calculateTotals();
                                      }}
                                      value={field.value?.toString()}>
                                      <FormControl>
                                        <SelectTrigger className="w-full">
                                          <SelectValue>
                                            {field.value !== undefined &&
                                            field.value !== null &&
                                            !isNaN(field.value)
                                              ? `${field.value}%`
                                              : '18%'}
                                          </SelectValue>
                                        </SelectTrigger>
                                      </FormControl>
                                      <SelectContent>
                                        {vatRates.map((rate) => (
                                          <SelectItem
                                            key={rate.code}
                                            value={rate.rate.toString()}>
                                            {rate.rate}%
                                          </SelectItem>
                                        ))}
                                      </SelectContent>
                                    </Select>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </TableCell>

                            {/* Line Amount (Read-only) */}
                            <TableCell>
                              <FormField
                                control={form.control}
                                name={`lines.${index}.amount_ht`}
                                render={({ field }) => (
                                  <FormItem>
                                    <FormControl>
                                      <Input
                                        type="text"
                                        value={formatCurrency(field.value)}
                                        readOnly
                                      />
                                    </FormControl>
                                    <FormMessage />
                                  </FormItem>
                                )}
                              />
                            </TableCell>

                            {/* Delete Button */}
                            <TableCell>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => {
                                  if (fields.length > 1) {
                                    remove(index);
                                    calculateTotals();
                                  } else {
                                    toast.error(
                                      t('new.items_section.min_one_line')
                                    );
                                  }
                                }}>
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Add Line Button */}
                <div className="mt-2 flex justify-start">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={addLine}
                    className="flex items-center gap-2">
                    <Plus className="h-4 w-4" />{' '}
                    {t('new.items_section.add_item')}
                  </Button>
                </div>
              </div>

              <Separator className="my-4" />

              <div className="flex justify-between items-center">
                <div className="space-y-1">
                  <p className="text-sm font-medium text-muted-foreground">
                    {t('new.summary_section.title')}
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-0">
                    <span className="text-sm">
                      {t('new.summary_section.subtotal')}:
                    </span>
                    <span className="text-sm font-medium">
                      {formatCurrency(form.getValues('total_ht'))}
                    </span>
                    <span className="text-sm">
                      {t('new.summary_section.vat_amount')}:
                    </span>
                    <span className="text-sm font-medium">
                      {formatCurrency(
                        form.getValues('total_ttc') - form.getValues('total_ht')
                      )}
                    </span>
                    <span className="text-sm font-bold">
                      {t('new.summary_section.total_amount')}:
                    </span>
                    <span className="text-sm font-bold">
                      {formatCurrency(form.getValues('total_ttc'))}
                    </span>
                  </div>
                </div>

                <div className="flex justify-end space-x-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => router.push('/invoices')}
                    disabled={loading}>
                    {t('common.cancel')}
                  </Button>
                  <Button
                    type="submit"
                    disabled={loading}
                    className="min-w-[120px]">
                    {loading
                      ? t('common.processing')
                      : t('new.form_actions.create')}
                  </Button>
                </div>
              </div>
            </form>
          </Form>
        </CardContent>
      </Card>
    </div>
  );
}
