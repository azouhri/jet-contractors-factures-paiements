'use client';
import { useState, useEffect } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

// UI Components
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';
import { PageLoader } from '@/components/ui/loader';
import { ArrowLeft, Save } from 'lucide-react';

// Utilities
import { formatAmount } from '@/lib/utils';
import { formatDate } from '@/lib/utils';
import { API_BASE } from '@/lib/config';

// Define interfaces
interface Advance {
  id: string;
  code_tiers: string;
  supplier_details?: {
    code: string;
    legal_name: string;
  };
  currency: string;
  currency_details?: any;
  fx_rate: number;
  amount: number;
  remaining_amount: number;
  status: string;
  status_display?: string;
  created_by: number;
  created_by_name?: string;
  created_at: string;
  reference: string;
  payment_date: string;
  notes?: string;
}

interface Invoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  total_amount: number;
  remaining_amount: number;
  currency: string;
  status: string;
}

interface InvoiceApplication {
  invoice_id: string;
  advance_id: string;
  amount_applied: number;
  selected: boolean;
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
const advancesApi = {
  getById: async (id: string): Promise<Advance> => {
    return fetchApi(`/invoicing/advances/${id}/`);
  },

  applyToInvoice: async (id: string, data: any): Promise<any> => {
    return fetchApi(`/invoicing/advances/${id}/apply_to_invoice/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
};

const invoicesApi = {
  // Invoices of the same supplier/currency that can still receive a payment
  getEligibleInvoices: async (advanceId: string): Promise<Invoice[]> => {
    const data = await fetchApi(
      `/invoicing/advances/${advanceId}/eligible_invoices/`
    );
    return (data as any[]).map((inv) => ({
      ...inv,
      total_amount: Number(inv.total_amount),
      remaining_amount: Number(inv.remaining_amount),
    }));
  },
};

export default function ApplyAdvanceToInvoicePage() {
  const params = useParams<{ id: string }>();
  const { t } = useTranslation('advances');
  const router = useRouter();
  const [advance, setAdvance] = useState<Advance | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [applications, setApplications] = useState<InvoiceApplication[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [remainingAmount, setRemainingAmount] = useState<number>(0);

  const loadAdvance = async () => {
    setLoading(true);
    try {
      const data = await advancesApi.getById(params.id);
      data.amount = Number(data.amount);
      data.remaining_amount = Number(data.remaining_amount);
      setAdvance(data);
      setRemainingAmount(data.remaining_amount);

      const invoicesData = await invoicesApi.getEligibleInvoices(params.id);
      setInvoices(invoicesData);

      // Initialize applications with 0 amounts
      setApplications(
        invoicesData.map((invoice) => ({
          invoice_id: invoice.id,
          advance_id: params.id,
          amount_applied: 0,
          selected: false,
        }))
      );
    } catch (error) {
      console.error('Error loading data:', error);
      toast.error(t('application.error_loading'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAdvance();
  }, [params.id]);

  const handleCheckboxChange = (index: number, checked: boolean) => {
    setApplications((prev) => {
      const updated = [...prev];
      updated[index].selected = checked;
      if (advance) {
        const totalApplied = updated.reduce(
          (sum, app) => sum + (app.selected ? app.amount_applied : 0),
          0
        );
        setRemainingAmount(advance.remaining_amount - totalApplied);
      }
      return updated;
    });
  };

  const handleAmountChange = (index: number, value: string) => {
    const numValue = parseFloat(value) || 0;

    setApplications((prev) => {
      const updated = [...prev];
      updated[index].amount_applied = numValue;

      // Calculate the total applied amount across all invoices
      const totalApplied = updated.reduce(
        (sum, app) => sum + (app.selected ? app.amount_applied : 0),
        0
      );

      // Update the remaining amount
      if (advance) {
        setRemainingAmount(advance.remaining_amount - totalApplied);
      }

      return updated;
    });
  };

  const handleSubmit = async () => {
    // Filter selected applications with non-zero amounts
    const selectedApplications = applications.filter(
      (app) => app.selected && app.amount_applied > 0
    );

    if (selectedApplications.length === 0) {
      toast.error(t('application.error_select'));
      return;
    }

    // Ensure we're not exceeding the available amount
    if (remainingAmount < 0) {
      toast.error(t('application.error_exceed'));
      return;
    }

    setSubmitting(true);
    try {
      // The API applies one invoice per call
      for (const app of selectedApplications) {
        await advancesApi.applyToInvoice(params.id, {
          invoice_id: app.invoice_id,
          amount_applied: app.amount_applied.toFixed(2),
        });
      }

      toast.success(t('application.success'));
      router.push(`/advances/${params.id}`);
    } catch (error) {
      console.error('Error applying advance to invoices:', error);
      toast.error(t('application.error'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <PageLoader />;
  }

  if (!advance) {
    return (
      <div className="container py-6">
        <div className="flex items-center mb-6">
          <Button
            variant="ghost"
            onClick={() => router.back()}
            className="mr-4">
            <ArrowLeft className="mr-2 h-4 w-4" />
            {t('detail.back')}
          </Button>
          <h1 className="text-3xl font-bold">{t('detail.not_found')}</h1>
        </div>
        <Card>
          <CardContent className="py-12">
            <p className="text-center text-muted-foreground">
              {t('detail.not_found_message')}
            </p>
          </CardContent>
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
          <h1 className="text-3xl font-bold">{t('application.title')}</h1>
        </div>
        <Button
          onClick={handleSubmit}
          disabled={submitting || remainingAmount < 0}
          className="bg-primary text-primary-foreground">
          <Save className="mr-2 h-4 w-4" />
          {t('application.save')}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {t('detail.advance')} {advance.reference}
          </CardTitle>
          <CardDescription>
            {t('detail.sections.details.supplier')}:{' '}
            {advance.supplier_details?.legal_name || advance.code_tiers}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <p className="text-sm text-muted-foreground">
                {t('detail.sections.amount.amount')}
              </p>
              <p className="text-xl font-semibold">
                {formatAmount(advance.amount, { currency: advance.currency })}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                {t('application.available')}
              </p>
              <p className="text-xl font-semibold">
                {formatAmount(advance.remaining_amount, {
                  currency: advance.currency,
                })}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">
                {t('application.remaining')}
              </p>
              <p
                className={`text-xl font-semibold ${
                  remainingAmount < 0 ? 'text-destructive' : ''
                }`}>
                {formatAmount(remainingAmount, { currency: advance.currency })}
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t('application.select_invoices')}</CardTitle>
          <CardDescription>{t('application.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <p className="text-center text-muted-foreground py-8">
              {t('application.no_invoices')}
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[50px]">
                    {t('application.select')}
                  </TableHead>
                  <TableHead>{t('application.invoice_number')}</TableHead>
                  <TableHead>{t('application.invoice_date')}</TableHead>
                  <TableHead className="text-right">
                    {t('application.invoice_amount')}
                  </TableHead>
                  <TableHead className="text-right">
                    {t('application.invoice_remaining')}
                  </TableHead>
                  <TableHead className="text-right">
                    {t('application.amount')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {invoices.map((invoice, index) => (
                  <TableRow key={invoice.id}>
                    <TableCell>
                      <Checkbox
                        checked={applications[index]?.selected || false}
                        onCheckedChange={(checked) =>
                          handleCheckboxChange(index, checked === true)
                        }
                      />
                    </TableCell>
                    <TableCell>{invoice.invoice_number}</TableCell>
                    <TableCell>{formatDate(invoice.invoice_date)}</TableCell>
                    <TableCell className="text-right">
                      {formatAmount(invoice.total_amount, {
                        currency: invoice.currency,
                      })}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatAmount(invoice.remaining_amount, {
                        currency: invoice.currency,
                      })}
                    </TableCell>
                    <TableCell className="text-right">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        max={Math.min(
                          invoice.remaining_amount,
                          advance.remaining_amount
                        )}
                        disabled={!applications[index]?.selected}
                        value={applications[index]?.amount_applied || ''}
                        onChange={(e) =>
                          handleAmountChange(index, e.target.value)
                        }
                        className="w-[120px] ml-auto"
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
        <CardFooter className="flex justify-end">
          <Button
            onClick={handleSubmit}
            disabled={submitting || remainingAmount < 0}
            className="bg-primary text-primary-foreground">
            <Save className="mr-2 h-4 w-4" />
            {t('application.save')}
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}
