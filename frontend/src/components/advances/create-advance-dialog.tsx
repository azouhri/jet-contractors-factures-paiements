'use client';
import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

// UI Components
import { Button } from '@/components/ui/button';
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
import { Textarea } from '@/components/ui/textarea';
import { DatePicker } from '@/components/ui/date-picker';
import { Loader } from '@/components/ui/loader';
import { API_BASE } from '@/lib/config';

// Define interfaces
interface Supplier {
  code: string;
  legal_name: string;
  currency: string;
}

interface Currency {
  code: string;
  name: string;
}

// API functions
const API_URL = API_BASE;

const fetchApi = async (endpoint: string, options: RequestInit = {}) => {
  const response = await fetch(`${API_URL}/api${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
    credentials: 'include',
  });

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`API Error: ${errorText}`);
    throw new Error(errorText);
  }

  return response.json();
};

// API functions
const suppliersApi = {
  getAll: async (): Promise<Supplier[]> => {
    return fetchApi('/invoicing/suppliers/');
  },
};

const currenciesApi = {
  getAll: async (active: boolean = true): Promise<Currency[]> => {
    const queryParams = active ? '?active=true' : '';
    return fetchApi(`/invoicing/currencies/${queryParams}`);
  },
};

// Advance API functions
const advancesApi = {
  create: async (advanceData: any): Promise<any> => {
    return fetchApi('/invoicing/advances/', {
      method: 'POST',
      body: JSON.stringify(advanceData),
    });
  },
};

interface CreateAdvanceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess?: () => void;
}

export function CreateAdvanceDialog({
  open,
  onOpenChange,
  onSuccess,
}: CreateAdvanceDialogProps) {
  const { t } = useTranslation('advances');
  const [loading, setLoading] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [supplierCurrency, setSupplierCurrency] = useState<string>('');

  // Form state
  const [formData, setFormData] = useState({
    code_tiers: '',
    currency: '',
    fx_rate: 1,
    amount: '',
    reference: '',
    payment_date: new Date().toISOString().split('T')[0],
    notes: '',
  });

  useEffect(() => {
    const loadSuppliers = async () => {
      try {
        const data = await suppliersApi.getAll();
        setSuppliers(data);
      } catch (error) {
        console.error('Error loading suppliers:', error);
        toast.error(t('toast.suppliers_load_failed'));
      }
    };

    const loadCurrencies = async () => {
      try {
        const data = await currenciesApi.getAll(true);
        setCurrencies(data);
      } catch (error) {
        console.error('Error loading currencies:', error);
        toast.error(t('toast.currencies_load_failed'));
      }
    };

    if (open) {
      loadSuppliers();
      loadCurrencies();
    }
  }, [open]);

  const handleSupplierChange = (code: string) => {
    setFormData({
      ...formData,
      code_tiers: code,
    });

    // Find supplier's default currency
    const supplier = suppliers.find((s) => s.code === code);
    if (supplier) {
      setSupplierCurrency(supplier.currency);
      setFormData((prev) => ({
        ...prev,
        currency: supplier.currency,
      }));
    }
  };

  const handleCurrencyChange = (code: string) => {
    setFormData({
      ...formData,
      currency: code,
    });

    // Set default FX rate
    if (code === 'XOF') {
      setFormData((prev) => ({
        ...prev,
        fx_rate: 1,
      }));
    }
  };

  const handleDateChange = (date: Date | null | undefined) => {
    if (date) {
      setFormData({
        ...formData,
        payment_date: date.toISOString().split('T')[0],
      });
    }
  };

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const resetForm = () => {
    setFormData({
      code_tiers: '',
      currency: '',
      fx_rate: 1,
      amount: '',
      reference: '',
      payment_date: new Date().toISOString().split('T')[0],
      notes: '',
    });
    setSupplierCurrency('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Convert string values to numbers where needed
      const submitData = {
        ...formData,
        supplier: formData.code_tiers, // Add supplier field with same value as code_tiers
        amount: parseFloat(formData.amount),
        fx_rate: parseFloat(formData.fx_rate.toString()),
      };

      await advancesApi.create(submitData);
      toast.success(t('creation.success'));
      onOpenChange(false);
      resetForm();
      if (onSuccess) onSuccess();
    } catch (error) {
      console.error('Error creating advance:', error);
      toast.error(t('application.error'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('creation.modal_title')}</DialogTitle>
          <DialogDescription>{t('creation.description')}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit}>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="code_tiers">
                {t('detail.sections.details.supplier')} *
              </Label>
              <Select
                value={formData.code_tiers}
                onValueChange={handleSupplierChange}
                required>
                <SelectTrigger>
                  <SelectValue placeholder={t('application.supplier')} />
                </SelectTrigger>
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
            </div>

            <div className="space-y-2">
              <Label htmlFor="reference">
                {t('detail.sections.details.reference')} *
              </Label>
              <Input
                id="reference"
                name="reference"
                value={formData.reference}
                onChange={handleInputChange}
                placeholder={t('list.reference')}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="currency">
                {t('detail.sections.amount.currency')} *
              </Label>
              <Select
                value={formData.currency}
                onValueChange={handleCurrencyChange}
                required>
                <SelectTrigger>
                  <SelectValue placeholder={t('application.currency')} />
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
              {supplierCurrency && formData.currency !== supplierCurrency && (
                <p className="text-yellow-500 text-xs mt-1">
                  Note: Supplier's default currency is {supplierCurrency}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">
                {t('detail.sections.amount.amount')} *
              </Label>
              <Input
                id="amount"
                name="amount"
                type="number"
                step="0.01"
                value={formData.amount}
                onChange={handleInputChange}
                placeholder="0.00"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="payment_date">
                {t('detail.sections.details.payment_date')} *
              </Label>
              <DatePicker
                date={
                  formData.payment_date
                    ? new Date(formData.payment_date)
                    : undefined
                }
                setDate={handleDateChange}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="fx_rate">
                {t('detail.sections.amount.fx_rate')} *
              </Label>
              <Input
                id="fx_rate"
                name="fx_rate"
                type="number"
                step="0.000001"
                value={formData.fx_rate}
                onChange={handleInputChange}
                placeholder="1"
                disabled={formData.currency === 'XOF'}
                required
              />
              {formData.currency === 'XOF' && (
                <p className="text-muted-foreground text-xs mt-1">
                  Exchange rate is fixed at 1.0 for XOF
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2 py-4">
            <Label htmlFor="notes">{t('application.notes')} *</Label>
            <Textarea
              id="notes"
              name="notes"
              value={formData.notes}
              onChange={handleInputChange}
              placeholder={t('application.notes_placeholder')}
              rows={4}
            />
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={loading}>
              {t('common.cancel')}
            </Button>
            <Button
              type="submit"
              disabled={loading}>
              {loading ? (
                <>
                  <Loader className="mr-2 h-4 w-4 animate-spin" />
                  {t('common.processing')}
                </>
              ) : (
                t('common.create')
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
