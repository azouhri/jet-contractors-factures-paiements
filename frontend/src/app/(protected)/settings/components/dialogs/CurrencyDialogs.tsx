import { useState, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';

// UI Components
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';

// API
import { currenciesApi, Currency } from '../../../../../lib/invoicingApi';
import { apiErrorText } from '@/lib/api';

// Define form schema for currency (messages resolved through i18n)
type TranslateFn = (key: string) => string;

const createCurrencyFormSchema = (t: TranslateFn) =>
  z.object({
    code: z.string().regex(/^[A-Za-z]{3}$/, { message: t('form.code_length') }),
    name: z.string().min(2, { message: t('form.name_min_length') }),
    symbol: z.string().min(1, { message: t('form.symbol_required') }).max(10),
    decimal_places: z.coerce.number().int().min(0).max(4),
    active: z.boolean(),
  });

// Define the form values type explicitly to ensure required fields
type CurrencyFormValues = {
  code: string;
  name: string;
  symbol: string;
  decimal_places: number;
  active: boolean;
};

// Create Currency Dialog
interface CreateCurrencyDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onCurrenciesChange: () => void;
}

export function CreateCurrencyDialog({
  isOpen,
  onOpenChange,
  onCurrenciesChange,
}: CreateCurrencyDialogProps) {
  const { t } = useTranslation('currencies');
  const { t: tSettings } = useTranslation('settings');
  const currencyFormSchema = useMemo(() => createCurrencyFormSchema(t), [t]);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const form = useForm<CurrencyFormValues>({
    resolver: zodResolver(currencyFormSchema),
    defaultValues: {
      code: '',
      name: '',
      symbol: '',
      decimal_places: 2,
      active: true,
    },
  });

  const onSubmitCreate = async (data: CurrencyFormValues) => {
    setSubmitting(true);
    try {
      const currencyData: Currency = {
        code: data.code,
        name: data.name,
        symbol: data.symbol,
        decimal_places: data.decimal_places,
        active: data.active,
      };
      await currenciesApi.create(currencyData);
      toast.success(t('messages.created'));
      onCurrenciesChange();
      onOpenChange(false);
      form.reset();
    } catch (error) {
      toast.error(apiErrorText(error, t('messages.create_error')));
      console.error('Error creating currency:', error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('add_currency')}</DialogTitle>
          <DialogDescription>{t('form.code_placeholder')}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmitCreate)}
            className="space-y-4">
            <FormField
              control={form.control}
              name="code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.code')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                      placeholder={t('form.code_placeholder')}
                      maxLength={3}
                    />
                  </FormControl>
                  <FormDescription>
                    {t('form.code_help', { defaultValue: 'Code ISO à 3 lettres (EUR, USD, GBP...).' })}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.name')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder={t('form.name_placeholder')}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="symbol"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.symbol')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder={t('form.symbol_placeholder')}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="decimal_places"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.decimal_places')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="number"
                      min="0"
                      max="4"
                      placeholder={t('form.decimal_places_placeholder')}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="active"
              render={({ field }) => (
                <FormItem className="flex items-start space-x-3 space-y-0 rounded-md border p-4">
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
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}>
                {tSettings('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={submitting}>
                {submitting
                  ? tSettings('common.loading')
                  : tSettings('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// Edit Currency Dialog
interface EditCurrencyDialogProps {
  currency: Currency | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onCurrenciesChange: () => void;
}

export function EditCurrencyDialog({
  currency,
  isOpen,
  onOpenChange,
  onCurrenciesChange,
}: EditCurrencyDialogProps) {
  const { t } = useTranslation('currencies');
  const { t: tSettings } = useTranslation('settings');
  const currencyFormSchema = useMemo(() => createCurrencyFormSchema(t), [t]);
  const [submitting, setSubmitting] = useState<boolean>(false);

  const editForm = useForm<CurrencyFormValues>({
    resolver: zodResolver(currencyFormSchema),
    defaultValues: {
      code: '',
      name: '',
      symbol: '',
      decimal_places: 2,
      active: true,
    },
  });

  // Update form when currency changes
  useEffect(() => {
    if (currency) {
      editForm.reset({
        code: currency.code,
        name: currency.name,
        symbol: currency.symbol,
        decimal_places: currency.decimal_places,
        active: currency.active,
      });
    }
  }, [currency, editForm]);

  const onSubmitEdit = async (data: CurrencyFormValues) => {
    if (!currency) return;

    setSubmitting(true);
    try {
      const currencyData: Partial<Currency> = {
        name: data.name,
        symbol: data.symbol,
        decimal_places: data.decimal_places,
        active: data.active,
      };
      await currenciesApi.update(currency.code, currencyData);
      toast.success(t('messages.updated'));
      onCurrenciesChange();
      onOpenChange(false);
    } catch (error) {
      toast.error(apiErrorText(error, t('messages.update_error')));
      console.error('Error updating currency:', error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('edit_currency')}</DialogTitle>
          <DialogDescription>{t('form.edit_description')}</DialogDescription>
        </DialogHeader>
        <Form {...editForm}>
          <form
            onSubmit={editForm.handleSubmit(onSubmitEdit)}
            className="space-y-4">
            <FormField
              control={editForm.control}
              name="code"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.code')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      disabled
                    />
                  </FormControl>
                  <FormDescription>{t('form.code_immutable')}</FormDescription>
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
                      {...field}
                      placeholder={t('form.name_placeholder')}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="symbol"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.symbol')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      placeholder={t('form.symbol_placeholder')}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="decimal_places"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('form.decimal_places')}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      type="number"
                      min="0"
                      max="4"
                      placeholder={t('form.decimal_places_placeholder')}
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={editForm.control}
              name="active"
              render={({ field }) => (
                <FormItem className="flex items-start space-x-3 space-y-0 rounded-md border p-4">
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
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}>
                {tSettings('common.cancel')}
              </Button>
              <Button
                type="submit"
                disabled={submitting}>
                {submitting
                  ? tSettings('common.loading')
                  : tSettings('common.save')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

// Delete Currency Dialog
interface DeleteCurrencyDialogProps {
  currency: Currency | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onCurrenciesChange: () => void;
}

export function DeleteCurrencyDialog({
  currency,
  isOpen,
  onOpenChange,
  onCurrenciesChange,
}: DeleteCurrencyDialogProps) {
  const { t } = useTranslation('currencies');
  const { t: tSettings } = useTranslation('settings');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleDelete = async () => {
    if (!currency) return;

    setSubmitting(true);
    try {
      await currenciesApi.delete(currency.code);
      toast.success(t('messages.deleted'));
      onCurrenciesChange();
      onOpenChange(false);
    } catch (error) {
      toast.error(apiErrorText(error, t('messages.delete_error')));
      console.error('Error deleting currency:', error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('delete_currency')}</DialogTitle>
          <DialogDescription>
            {t('messages.confirm_delete', { code: currency?.code })}
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          {currency && (
            <div className="space-y-2">
              <div className="grid grid-cols-2">
                <p className="font-medium">{t('table.code')}:</p>
                <p>{currency.code}</p>
              </div>
              <div className="grid grid-cols-2">
                <p className="font-medium">{t('table.name')}:</p>
                <p>{currency.name}</p>
              </div>
              <div className="grid grid-cols-2">
                <p className="font-medium">{t('table.symbol')}:</p>
                <p>{currency.symbol}</p>
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}>
            {tSettings('common.cancel')}
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleDelete}
            disabled={submitting}>
            {submitting ? tSettings('common.loading') : t('delete_currency')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
