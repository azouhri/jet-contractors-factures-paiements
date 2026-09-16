import { useState, useEffect } from 'react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { toast } from 'sonner';
import '@/app/i18n';
import { useTranslation } from 'react-i18next';

// UI Components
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
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Calendar } from '@/components/ui/calendar';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { CalendarIcon } from 'lucide-react';
import { format } from 'date-fns';

import { dateFnsLocale } from '@/lib/utils';
// API
import {
  vatRatesApi,
  VATRate,
  GLAccount,
} from '../../../../../lib/invoicingApi';

// Form schemas (messages resolved through i18n)
type TranslateFn = (key: string) => string;

const createVATRateSchema = (t: TranslateFn) =>
  z.object({
  code: z.string().min(1, t('form.code_required')),
  name: z.string().min(1, t('form.name_required')),
  description: z.string().optional(),
  rate: z.coerce.number().min(0, t('form.rate_required')),
  gl_account: z.string().optional(),
  is_active: z.boolean(),
  country: z.string().optional(),
  applicable_for_sales: z.boolean(),
  applicable_for_purchases: z.boolean(),
  is_default: z.boolean(),
  is_reduced: z.boolean(),
  is_exempt: z.boolean(),
  is_zero_rated: z.boolean(),
  effective_date: z.date().optional().nullable(),
  expiry_date: z.date().optional().nullable(),
  });

const editVATRateSchema = createVATRateSchema;

// Types
type CreateVATRateFormValues = z.infer<ReturnType<typeof createVATRateSchema>>;
type EditVATRateFormValues = z.infer<ReturnType<typeof editVATRateSchema>>;

// Create dialog component
interface CreateVATRateDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onVATRatesChange: () => void;
  glAccounts: GLAccount[];
}

export function CreateVATRateDialog({
  isOpen,
  onOpenChange,
  onVATRatesChange,
  glAccounts,
}: CreateVATRateDialogProps) {
  const [loading, setLoading] = useState(false);
  // Translation hooks
  const { t } = useTranslation('vat-rates');
  const { t: tSettings } = useTranslation('settings');

  // Form setup with translation-friendly validation messages
  const form = useForm<CreateVATRateFormValues>({
    resolver: zodResolver(
      z.object({
        code: z.string().min(1, t('form.code_required')),
        name: z.string().min(1, t('form.name_required')),
        description: z.string().optional(),
        rate: z.coerce.number().min(0, t('form.rate_required')),
        gl_account: z.string().optional(),
        is_active: z.boolean(),
        country: z.string().optional(),
        applicable_for_sales: z.boolean(),
        applicable_for_purchases: z.boolean(),
        is_default: z.boolean(),
        is_reduced: z.boolean(),
        is_exempt: z.boolean(),
        is_zero_rated: z.boolean(),
        effective_date: z.date().optional().nullable(),
        expiry_date: z.date().optional().nullable(),
      })
    ),
    defaultValues: {
      code: '',
      name: '',
      description: '',
      rate: 0,
      gl_account: undefined,
      is_active: true,
      country: '',
      applicable_for_sales: true,
      applicable_for_purchases: true,
      is_default: false,
      is_reduced: false,
      is_exempt: false,
      is_zero_rated: false,
      effective_date: null,
      expiry_date: null,
    },
  });

  // Reset form when dialog closes
  useEffect(() => {
    if (!isOpen) {
      form.reset();
    }
  }, [isOpen, form]);

  // Handle form submission
  const onSubmit = async (data: CreateVATRateFormValues) => {
    setLoading(true);
    try {
      // Convert Date objects to ISO strings for the API
      const apiData = {
        ...data,
        effective_date: data.effective_date
          ? data.effective_date.toISOString().split('T')[0]
          : undefined,
        expiry_date: data.expiry_date
          ? data.expiry_date.toISOString().split('T')[0]
          : undefined,
      };

      await vatRatesApi.create(apiData);
      toast.success(t('messages.created'));
      onOpenChange(false);
      onVATRatesChange(); // Refresh the list
    } catch (error) {
      toast.error(t('messages.create_error'));
      console.error('Error creating VAT rate:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[550px]">
        <DialogHeader>
          <DialogTitle>{t('dialogs.create_title')}</DialogTitle>
          <DialogDescription>
            {t('dialogs.create_description')}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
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
                control={form.control}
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
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="rate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.rate')}*</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder={t('form.rate_placeholder')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="gl_account"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.gl_account')}</FormLabel>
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
            </div>

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.description')}</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t('form.description_placeholder')}
                      {...field}
                      value={field.value || ''}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="country"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.country')}</FormLabel>
                  <FormControl>
                    <Input
                      placeholder={t('form.country_placeholder')}
                      {...field}
                      value={field.value || ''}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="effective_date"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t('form.effective_date')}</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            className={`w-full pl-3 text-left font-normal ${
                              !field.value ? 'text-muted-foreground' : ''
                            }`}>
                            {field.value ? (
                              format(field.value, 'PPP', { locale: dateFnsLocale() })
                            ) : (
                              <span>{t('form.pick_date')}</span>
                            )}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-auto p-0"
                        align="start">
                        <Calendar
                          mode="single"
                          selected={field.value || undefined}
                          onSelect={field.onChange}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="expiry_date"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t('form.expiry_date')}</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            className={`w-full pl-3 text-left font-normal ${
                              !field.value ? 'text-muted-foreground' : ''
                            }`}>
                            {field.value ? (
                              format(field.value, 'PPP', { locale: dateFnsLocale() })
                            ) : (
                              <span>{t('form.pick_date')}</span>
                            )}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-auto p-0"
                        align="start">
                        <Calendar
                          mode="single"
                          selected={field.value || undefined}
                          onSelect={field.onChange}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <FormField
                  control={form.control}
                  name="is_active"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_active')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="applicable_for_sales"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.applicable_for_sales')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="applicable_for_purchases"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.applicable_for_purchases')}</FormLabel>
                    </FormItem>
                  )}
                />
              </div>

              <div className="space-y-2">
                <FormField
                  control={form.control}
                  name="is_default"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_default')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="is_reduced"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_reduced')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="is_exempt"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_exempt')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="is_zero_rated"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_zero_rated')}</FormLabel>
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}>
                {tSettings('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={loading}>
                {loading
                  ? tSettings('common.creating')
                  : tSettings('common.create')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// Edit dialog component
interface EditVATRateDialogProps {
  vatRate: VATRate | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onVATRatesChange: () => void;
  glAccounts: GLAccount[];
}

export function EditVATRateDialog({
  vatRate,
  isOpen,
  onOpenChange,
  onVATRatesChange,
  glAccounts,
}: EditVATRateDialogProps) {
  const [loading, setLoading] = useState(false);
  // Translation hooks
  const { t } = useTranslation('vat-rates');
  const { t: tSettings } = useTranslation('settings');

  // Form setup with translation-friendly validation messages
  const form = useForm<EditVATRateFormValues>({
    resolver: zodResolver(
      z.object({
        code: z.string().min(1, t('form.code_required')),
        name: z.string().min(1, t('form.name_required')),
        description: z.string().optional(),
        rate: z.coerce.number().min(0, t('form.rate_required')),
        gl_account: z.string().optional(),
        is_active: z.boolean(),
        country: z.string().optional(),
        applicable_for_sales: z.boolean(),
        applicable_for_purchases: z.boolean(),
        is_default: z.boolean(),
        is_reduced: z.boolean(),
        is_exempt: z.boolean(),
        is_zero_rated: z.boolean(),
        effective_date: z.date().optional().nullable(),
        expiry_date: z.date().optional().nullable(),
      })
    ),
    defaultValues: {
      code: '',
      name: '',
      description: '',
      rate: 0,
      gl_account: undefined,
      is_active: true,
      country: '',
      applicable_for_sales: true,
      applicable_for_purchases: true,
      is_default: false,
      is_reduced: false,
      is_exempt: false,
      is_zero_rated: false,
      effective_date: null,
      expiry_date: null,
    },
  });

  // Update form when VAT rate changes
  useEffect(() => {
    if (vatRate) {
      // Convert string dates to Date objects if they exist
      const effectiveDate = vatRate.effective_date
        ? new Date(vatRate.effective_date)
        : null;
      const expiryDate = vatRate.expiry_date
        ? new Date(vatRate.expiry_date)
        : null;

      form.reset({
        ...vatRate,
        effective_date: effectiveDate,
        expiry_date: expiryDate,
      });
    }
  }, [vatRate, form]);

  // Handle form submission
  const onSubmit = async (data: EditVATRateFormValues) => {
    if (!vatRate) return;

    setLoading(true);
    try {
      // Convert Date objects to ISO strings for the API
      const apiData = {
        ...data,
        effective_date: data.effective_date
          ? data.effective_date.toISOString().split('T')[0]
          : undefined,
        expiry_date: data.expiry_date
          ? data.expiry_date.toISOString().split('T')[0]
          : undefined,
      };

      await vatRatesApi.update(vatRate.code, apiData);
      toast.success(t('messages.updated'));
      onOpenChange(false);
      onVATRatesChange(); // Refresh the list
    } catch (error) {
      toast.error(t('messages.update_error'));
      console.error('Error updating VAT rate:', error);
    } finally {
      setLoading(false);
    }
  };

  if (!vatRate) return null;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[550px]">
        <DialogHeader>
          <DialogTitle>{t('dialogs.edit_title')}</DialogTitle>
          <DialogDescription>{t('dialogs.edit_description')}</DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.code')}*</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('form.code_placeholder')}
                        {...field}
                        disabled={true} // Code can't be changed
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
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
            </div>

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="rate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.rate')}*</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        step="0.01"
                        placeholder={t('form.rate_placeholder')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="gl_account"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('form.gl_account')}</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue
                            placeholder={t('form.gl_account_placeholder')}
                          />
                        </SelectTrigger>
                      </FormControl>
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
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.description')}</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder={t('form.description_placeholder')}
                      {...field}
                      value={field.value || ''}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="country"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.country')}</FormLabel>
                  <FormControl>
                    <Input
                      placeholder={t('form.country_placeholder')}
                      {...field}
                      value={field.value || ''}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="effective_date"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t('form.effective_date')}</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            className={`w-full pl-3 text-left font-normal ${
                              !field.value ? 'text-muted-foreground' : ''
                            }`}>
                            {field.value ? (
                              format(field.value, 'PPP', { locale: dateFnsLocale() })
                            ) : (
                              <span>{t('form.pick_date')}</span>
                            )}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-auto p-0"
                        align="start">
                        <Calendar
                          mode="single"
                          selected={field.value || undefined}
                          onSelect={field.onChange}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="expiry_date"
                render={({ field }) => (
                  <FormItem className="flex flex-col">
                    <FormLabel>{t('form.expiry_date')}</FormLabel>
                    <Popover>
                      <PopoverTrigger asChild>
                        <FormControl>
                          <Button
                            variant="outline"
                            className={`w-full pl-3 text-left font-normal ${
                              !field.value ? 'text-muted-foreground' : ''
                            }`}>
                            {field.value ? (
                              format(field.value, 'PPP', { locale: dateFnsLocale() })
                            ) : (
                              <span>{t('form.pick_date')}</span>
                            )}
                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                          </Button>
                        </FormControl>
                      </PopoverTrigger>
                      <PopoverContent
                        className="w-auto p-0"
                        align="start">
                        <Calendar
                          mode="single"
                          selected={field.value || undefined}
                          onSelect={field.onChange}
                          initialFocus
                        />
                      </PopoverContent>
                    </Popover>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <FormField
                  control={form.control}
                  name="is_active"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_active')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="applicable_for_sales"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.applicable_for_sales')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="applicable_for_purchases"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.applicable_for_purchases')}</FormLabel>
                    </FormItem>
                  )}
                />
              </div>

              <div className="space-y-2">
                <FormField
                  control={form.control}
                  name="is_default"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_default')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="is_reduced"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_reduced')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="is_exempt"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_exempt')}</FormLabel>
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="is_zero_rated"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                      <FormControl>
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                      <FormLabel>{t('form.is_zero_rated')}</FormLabel>
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}>
                {tSettings('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={loading}>
                {loading
                  ? tSettings('common.updating')
                  : tSettings('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// Delete dialog component
interface DeleteVATRateDialogProps {
  vatRate: VATRate | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onVATRatesChange: () => void;
}

export function DeleteVATRateDialog({
  vatRate,
  isOpen,
  onOpenChange,
  onVATRatesChange,
}: DeleteVATRateDialogProps) {
  const [loading, setLoading] = useState(false);
  // Translation hooks
  const { t } = useTranslation('vat-rates');
  const { t: tSettings } = useTranslation('settings');

  // Handle delete
  const handleDelete = async () => {
    if (!vatRate) return;

    setLoading(true);
    try {
      await vatRatesApi.delete(vatRate.code);
      toast.success(t('messages.deleted'));
      onOpenChange(false);
      onVATRatesChange(); // Refresh the list
    } catch (error) {
      toast.error(t('messages.delete_error'));
      console.error('Error deleting VAT rate:', error);
    } finally {
      setLoading(false);
    }
  };

  if (!vatRate) return null;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>{t('dialogs.delete_title')}</DialogTitle>
          <DialogDescription>
            {t('dialogs.delete_description', { code: vatRate.code })}
          </DialogDescription>
        </DialogHeader>

        <div className="py-4">
          <p className="text-sm text-destructive">
            {tSettings('common.warning_delete_reference')}
          </p>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}>
            {tSettings('common.cancel')}
          </Button>
          <Button
            onClick={handleDelete}
            disabled={loading}>
            {loading ? tSettings('common.deleting') : t('delete_rate')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
