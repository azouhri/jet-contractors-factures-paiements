'use client';
import { useState, useEffect, useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { toast } from 'sonner';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';

// Custom hooks
import { useRole, useProtectedRoute } from '@/hooks/useRole';

// API imports
import {
  Currency,
  suppliersApi,
  currenciesApi,
  advancesApi,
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
import { Textarea } from '@/components/ui/textarea';
import { PageLoader } from '@/components/ui/loader';
import { ArrowLeft, Save, RefreshCw } from 'lucide-react';

// Define interfaces
interface Supplier {
  code: string;
  legal_name: string;
  currency: string;
}

// Form schema (messages resolved through i18n)
type TranslateFn = (key: string) => string;

const buildAdvanceSchema = (t: TranslateFn) =>
  z.object({
    code_tiers: z.string().min(1, t('creation.validation.supplier_required')),
    currency: z.string().min(1, t('creation.validation.currency_required')),
    fx_rate: z
      .number()
      .min(0.000001, t('creation.validation.fx_rate_positive')),
    amount: z.number().min(0.01, t('creation.validation.amount_positive')),
    payment_date: z.date(),
    reference: z.string().min(1, t('creation.validation.reference_required')),
    notes: z.string().min(1, t('creation.validation.notes_required')),
  });

type AdvanceFormValues = z.infer<ReturnType<typeof buildAdvanceSchema>>;

export default function NewAdvancePage() {
  const { t } = useTranslation('advances');
  const advanceSchema = useMemo(() => buildAdvanceSchema(t), [t]);
  const { isLoading, hasAccess } = useProtectedRoute(['assistant', 'treasury', 'admin']);
  const { isAssistant, isAdmin } = useRole();
  const router = useRouter();

  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedSupplier, setSelectedSupplier] = useState<Supplier | null>(
    null
  );
  const [localCurrency, setLocalCurrency] = useState<string>('XOF'); // Default local currency

  const form = useForm<AdvanceFormValues>({
    resolver: zodResolver(advanceSchema),
    defaultValues: {
      code_tiers: '',
      currency: localCurrency,
      fx_rate: 1,
      amount: 0,
      payment_date: new Date(),
      reference: '',
      notes: '',
    },
  });

  // Load currencies and suppliers
  useEffect(() => {
    const loadData = async () => {
      try {
        const [currenciesData, suppliersData] = await Promise.all([
          currenciesApi.getAll(),
          suppliersApi.getAll(),
        ]);

        setCurrencies(currenciesData);
        setSuppliers(suppliersData);

        // Find local currency
        const local = currenciesData.find((c) => c.code === 'XOF');
        if (local) {
          setLocalCurrency(local.code);
          form.setValue('currency', local.code);
        }
      } catch (error) {
        console.error('Error loading data:', error);
        toast.error(t('toast.currencies_load_failed'));
      }
    };

    loadData();
  }, [form, t]);

  // Handle supplier change
  const handleSupplierChange = (code: string) => {
    const supplier = suppliers.find((s) => s.code === code);
    if (supplier) {
      setSelectedSupplier(supplier);
      form.setValue('currency', supplier.currency);
    }
  };

  // Handle form submission
  const onSubmit = async (data: AdvanceFormValues) => {
    setLoading(true);
    try {
      // Convert Date object to string format (YYYY-MM-DD)
      const paymentDateString = data.payment_date.toISOString().split('T')[0];

      await advancesApi.create({
        ...data,
        supplier: data.code_tiers, // Add supplier field with same value as code_tiers
        payment_date: paymentDateString, // Convert Date to string format
        status: 'draft', // Set initial status as draft
      });
      toast.success(t('creation.success'));
      router.push('/advances');
    } catch (error) {
      console.error('Error creating advance:', error);
      toast.error(t('application.error'));
    } finally {
      setLoading(false);
    }
  };

  if (isLoading) {
    return <PageLoader />;
  }

  if (!hasAccess) {
    return (
      <div className="flex items-center justify-center h-full p-4">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle>{t('common.access_denied')}</CardTitle>
            <CardDescription>{t('common.no_permission')}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="container py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center">
          <Button
            variant="ghost"
            onClick={() => router.back()}
            className="mr-4">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('detail.back')}
          </Button>
        </div>
      </div>

      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle>{t('detail.sections.details.title')}</CardTitle>
              <CardDescription>{t('creation.description')}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <FormField
                  control={form.control}
                  name="code_tiers"
                  render={({ field }) => (
                    <FormItem className="w-full">
                      <FormLabel>
                        {t('detail.sections.details.supplier')}
                      </FormLabel>
                      <Select
                        onValueChange={(value) => {
                          field.onChange(value);
                          handleSupplierChange(value);
                        }}
                        defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue
                              placeholder={t('application.supplier')}
                            />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {suppliers.map((supplier) => (
                            <SelectItem
                              key={supplier.code}
                              value={supplier.code}>
                              {supplier.legal_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="reference"
                  render={({ field }) => (
                    <FormItem className="w-full">
                      <FormLabel>
                        {t('detail.sections.details.reference')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          {...field}
                          placeholder={t('list.reference')}
                          className="w-full"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="currency"
                  render={({ field }) => (
                    <FormItem className="w-full">
                      <FormLabel>
                        {t('detail.sections.amount.currency')}
                      </FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        defaultValue={field.value}>
                        <FormControl>
                          <SelectTrigger className="w-full">
                            <SelectValue
                              placeholder={t('application.currency')}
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
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="fx_rate"
                  render={({ field }) => (
                    <FormItem className="w-full">
                      <FormLabel>
                        {t('detail.sections.amount.fx_rate')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.000001"
                          {...field}
                          onChange={(e) =>
                            field.onChange(parseFloat(e.target.value))
                          }
                          disabled={form.watch('currency') === localCurrency}
                          className="w-full"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="amount"
                  render={({ field }) => (
                    <FormItem className="w-full">
                      <FormLabel>
                        {t('detail.sections.amount.amount')}
                      </FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.01"
                          {...field}
                          onChange={(e) =>
                            field.onChange(parseFloat(e.target.value))
                          }
                          className="w-full"
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="payment_date"
                  render={({ field }) => (
                    <FormItem className="w-full">
                      <FormLabel>
                        {t('detail.sections.details.payment_date')}
                      </FormLabel>
                      <FormControl>
                        <DatePicker
                          value={field.value}
                          onChange={field.onChange}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              <FormField
                control={form.control}
                name="notes"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('application.notes')} *</FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        placeholder={t('application.notes_placeholder')}
                        className="w-full"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => router.back()}
              className="mr-2">
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={loading}
              className="bg-primary text-primary-foreground">
              {loading ? (
                <>
                  <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                  {t('common.processing')}
                </>
              ) : (
                <>
                  <Save className="mr-2 h-4 w-4" />
                  {t('common.create')}
                </>
              )}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}
