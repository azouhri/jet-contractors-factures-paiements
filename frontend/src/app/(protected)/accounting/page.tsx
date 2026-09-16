'use client';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { DatePicker } from '@/components/ui/date-picker';
import {
  accountingApi,
  suppliersApi,
  Supplier,
} from '../../../lib/invoicingApi';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatNumber, formatDate } from '@/lib/utils';
import { toast } from 'sonner';
import { LoadingIndicator } from '@/components/LoadingIndicator';
import { FileSpreadsheet } from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

// Define interfaces for the data
interface DoubleEntryTransactionLine {
  gl_account: string;
  debit: number;
  credit: number;
  description: string;
  currency?: string;
  amount_currency?: number;
  exchange_rate?: number;
}

interface DoubleEntryTransaction {
  date: string;
  description: string;
  reference: string;
  transaction_type: string;
  total_debit: number;
  total_credit: number;
  is_balanced: boolean;
  lines: DoubleEntryTransactionLine[];
}

interface DoubleEntryTransactionsResponse {
  transactions: DoubleEntryTransaction[];
  summary: {
    transaction_count: number;
    total_debit: number;
    total_credit: number;
    is_balanced: boolean;
  };
}

export default function DoubleEntryTransactionsPage() {
  const { t } = useTranslation(['accounting', 'common']);

  // State for filter params
  const [invoiceDateFrom, setInvoiceDateFrom] = useState<Date | null>(null);
  const [invoiceDateTo, setInvoiceDateTo] = useState<Date | null>(null);
  const [paymentDateFrom, setPaymentDateFrom] = useState<Date | null>(null);
  const [paymentDateTo, setPaymentDateTo] = useState<Date | null>(null);
  const [supplierCode, setSupplierCode] = useState('');
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loadingSuppliers, setLoadingSuppliers] = useState(false);

  // State for transactions data
  const [response, setResponse] =
    useState<DoubleEntryTransactionsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState('all');

  // Fetch suppliers for dropdown
  useEffect(() => {
    const fetchSuppliers = async () => {
      setLoadingSuppliers(true);
      try {
        const data = await suppliersApi.getAll();
        setSuppliers(data);
      } catch (error) {
        console.error('Error fetching suppliers:', error);
        toast.error(t('common:error_fetching_suppliers'));
      } finally {
        setLoadingSuppliers(false);
      }
    };

    fetchSuppliers();
  }, [t]);

  // Format date for API request
  const formatDateParam = (date: Date | null): string | undefined => {
    if (!date) return undefined;
    return date.toISOString().split('T')[0]; // YYYY-MM-DD
  };

  // Generate API params with defined values only
  const getFilteredApiParams = () => {
    const params: Record<string, string> = {};

    if (invoiceDateFrom)
      params.invoice_date_from = formatDateParam(invoiceDateFrom)!;
    if (invoiceDateTo) params.invoice_date_to = formatDateParam(invoiceDateTo)!;
    if (paymentDateFrom)
      params.payment_date_from = formatDateParam(paymentDateFrom)!;
    if (paymentDateTo) params.payment_date_to = formatDateParam(paymentDateTo)!;
    if (supplierCode && supplierCode !== '_all')
      params.supplier_code = supplierCode;

    return params;
  };

  // Fetch transactions
  const fetchTransactions = async () => {
    setLoading(true);
    try {
      const params = getFilteredApiParams();
      const data = await accountingApi.getDoubleEntryTransactions(params);
      setResponse(data);
    } catch (error) {
      console.error('Error fetching transactions:', error);
      toast.error(t('accounting:error_fetching_transactions'));
    } finally {
      setLoading(false);
    }
  };

  // Handle Excel export
  const handleExcelExport = async () => {
    setLoading(true);
    try {
      // Build the filter criteria
      const filter_criteria: Record<string, string> = {};

      if (invoiceDateFrom)
        filter_criteria.invoice_date_from = formatDateParam(invoiceDateFrom)!;
      if (invoiceDateTo)
        filter_criteria.invoice_date_to = formatDateParam(invoiceDateTo)!;
      if (paymentDateFrom)
        filter_criteria.payment_date_from = formatDateParam(paymentDateFrom)!;
      if (paymentDateTo)
        filter_criteria.payment_date_to = formatDateParam(paymentDateTo)!;
      if (supplierCode && supplierCode !== '_all')
        filter_criteria.supplier_code = supplierCode;

      // Use the API helper to get the correct URL with the full API_URL base path
      const exportUrl =
        accountingApi.getAccountingExportExcelUrl(filter_criteria);

      console.log('Attempting to download Excel file from:', exportUrl);

      // Use fetch to get the file as a blob
      const response = await fetch(exportUrl, {
        method: 'GET',
        credentials: 'include', // Include cookies for auth
      });

      console.log('Response status:', response.status);
      console.log(
        'Response headers:',
        Object.fromEntries([...response.headers.entries()])
      );

      if (!response.ok) {
        throw new Error(
          `Server responded with ${response.status}: ${response.statusText}`
        );
      }

      // Get the filename from the Content-Disposition header, if available
      let filename = 'accounting_export.xlsx';
      const contentDisposition = response.headers.get('Content-Disposition');
      if (contentDisposition) {
        const filenameMatch = contentDisposition.match(
          /filename[^;=\n]*=((['"]).*?\2|[^;\n]*)/
        );
        if (filenameMatch && filenameMatch[1]) {
          filename = filenameMatch[1].replace(/['"]/g, '');
        }
      }

      // Get the blob from the response
      const blob = await response.blob();

      // Create a blob URL and use it for the download
      const blobUrl = window.URL.createObjectURL(blob);
      const downloadLink = document.createElement('a');
      downloadLink.href = blobUrl;
      downloadLink.download = filename;
      downloadLink.style.display = 'none';

      // Trigger download and cleanup
      document.body.appendChild(downloadLink);
      downloadLink.click();
      window.URL.revokeObjectURL(blobUrl);
      document.body.removeChild(downloadLink);

      toast.success(t('accounting:export_successful'));
    } catch (error) {
      console.error('Error exporting accounting data to Excel:', error);
      toast.error(t('accounting:export_failed'));
    } finally {
      setLoading(false);
    }
  };

  // Filter transactions by type
  const filteredTransactions =
    response?.transactions.filter((transaction) => {
      if (activeTab === 'all') return true;
      return transaction.transaction_type === activeTab;
    }) || [];

  // Calculate totals for the filtered transactions
  const filteredTotals = {
    count: filteredTransactions.length,
    totalDebit: filteredTransactions.reduce((sum, t) => sum + t.total_debit, 0),
    totalCredit: filteredTransactions.reduce(
      (sum, t) => sum + t.total_credit,
      0
    ),
  };

  // Group transactions by date
  const transactionsByDate = filteredTransactions.reduce<
    Record<string, DoubleEntryTransaction[]>
  >((groups, transaction) => {
    const date = transaction.date;
    if (!groups[date]) {
      groups[date] = [];
    }
    groups[date].push(transaction);
    return groups;
  }, {});

  // Sort dates
  const sortedDates = Object.keys(transactionsByDate).sort(
    (a, b) => new Date(a).getTime() - new Date(b).getTime()
  );

  return (
    <div className="space-y-6 p-6">
      {/* Filters */}
      <Card>
        <CardHeader>
          <CardTitle>{t('accounting:filters')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <label className="text-sm font-medium">
                {t('accounting:invoice_date_range')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-xs mb-1 text-muted-foreground">
                    {t('accounting:date_from')}
                  </p>
                  <DatePicker
                    value={invoiceDateFrom}
                    onChange={setInvoiceDateFrom}
                    placeholder={t('accounting:select_date')}
                  />
                </div>
                <div>
                  <p className="text-xs mb-1 text-muted-foreground">
                    {t('accounting:date_to')}
                  </p>
                  <DatePicker
                    value={invoiceDateTo}
                    onChange={setInvoiceDateTo}
                    placeholder={t('accounting:select_date')}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">
                {t('accounting:payment_date_range')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <p className="text-xs mb-1 text-muted-foreground">
                    {t('accounting:date_from')}
                  </p>
                  <DatePicker
                    value={paymentDateFrom}
                    onChange={setPaymentDateFrom}
                    placeholder={t('accounting:select_date')}
                  />
                </div>
                <div>
                  <p className="text-xs mb-1 text-muted-foreground">
                    {t('accounting:date_to')}
                  </p>
                  <DatePicker
                    value={paymentDateTo}
                    onChange={setPaymentDateTo}
                    placeholder={t('accounting:select_date')}
                  />
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">
                {t('accounting:supplier_code')}
              </label>
              <Select
                value={supplierCode}
                onValueChange={setSupplierCode}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={t('accounting:select_supplier')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="_all">
                    {t('accounting:all_suppliers')}
                  </SelectItem>
                  {suppliers
                    .filter(
                      (supplier) => supplier.code && supplier.code.trim() !== ''
                    )
                    .map((supplier) => (
                      <SelectItem
                        key={supplier.code}
                        value={supplier.code}>
                        {supplier.code} - {supplier.legal_name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2 flex items-end">
              <div className="flex gap-2">
                <Button
                  onClick={fetchTransactions}
                  disabled={loading}
                  className="flex-1">
                  {loading ? <LoadingIndicator /> : t('common:search')}
                </Button>
                <Button
                  onClick={handleExcelExport}
                  disabled={loading}
                  variant="outline"
                  className="flex items-center gap-2">
                  {loading ? (
                    <LoadingIndicator />
                  ) : (
                    <FileSpreadsheet className="h-4 w-4" />
                  )}
                  {t('accounting:export_excel')}
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      {response && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{t('accounting:summary')}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-muted p-4 rounded-lg">
                  <div className="text-sm text-muted-foreground">
                    {t('accounting:transaction_count')}
                  </div>
                  <div className="text-2xl font-bold">
                    {response.summary.transaction_count}
                  </div>
                </div>
                <div className="bg-muted p-4 rounded-lg">
                  <div className="text-sm text-muted-foreground">
                    {t('accounting:total_debit')}
                  </div>
                  <div className="text-2xl font-bold">
                    {formatNumber(response.summary.total_debit)}
                  </div>
                </div>
                <div className="bg-muted p-4 rounded-lg">
                  <div className="text-sm text-muted-foreground">
                    {t('accounting:total_credit')}
                  </div>
                  <div className="text-2xl font-bold">
                    {formatNumber(response.summary.total_credit)}
                  </div>
                </div>
                <div className="bg-muted p-4 rounded-lg">
                  <div className="text-sm text-muted-foreground">
                    {t('accounting:balanced')}
                  </div>
                  <div className="text-2xl font-bold">
                    {response.summary.is_balanced ? (
                      <Badge className="bg-green-500">
                        {t('accounting:yes')}
                      </Badge>
                    ) : (
                      <Badge className="bg-red-500">{t('accounting:no')}</Badge>
                    )}
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <CardTitle>{t('accounting:transactions')}</CardTitle>
                <Tabs
                  value={activeTab}
                  onValueChange={setActiveTab}>
                  <TabsList>
                    <TabsTrigger value="all">
                      {t('accounting:all_transactions')}
                    </TabsTrigger>
                    <TabsTrigger value="invoice">
                      {t('accounting:invoices')}
                    </TabsTrigger>
                    <TabsTrigger value="payment">
                      {t('accounting:payments')}
                    </TabsTrigger>
                    <TabsTrigger value="advance">
                      {t('accounting:advances')}
                    </TabsTrigger>
                    <TabsTrigger value="advance_application">
                      {t('accounting:advance_applications')}
                    </TabsTrigger>
                    <TabsTrigger value="exchange_difference">
                      {t('accounting:exchange_differences')}
                    </TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
            </CardHeader>
            <CardContent>
              {filteredTransactions.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  {t('accounting:no_transactions_found')}
                </div>
              ) : (
                <div className="space-y-8">
                  {/* Summary for filtered transactions */}
                  <div className="p-4 bg-muted rounded-lg">
                    <div className="flex flex-col md:flex-row justify-between gap-4">
                      <div>
                        <span className="text-sm text-muted-foreground">
                          {t('accounting:filtered_transactions')}:
                        </span>
                        <span className="ml-2 font-medium">
                          {filteredTotals.count}
                        </span>
                      </div>
                      <div>
                        <span className="text-sm text-muted-foreground">
                          {t('accounting:total_debit')}:
                        </span>
                        <span className="ml-2 font-medium">
                          {formatNumber(filteredTotals.totalDebit)}
                        </span>
                      </div>
                      <div>
                        <span className="text-sm text-muted-foreground">
                          {t('accounting:total_credit')}:
                        </span>
                        <span className="ml-2 font-medium">
                          {formatNumber(filteredTotals.totalCredit)}
                        </span>
                      </div>
                      <div>
                        <span className="text-sm text-muted-foreground">
                          {t('accounting:difference')}:
                        </span>
                        <span className="ml-2 font-medium">
                          {formatNumber(
                            filteredTotals.totalDebit -
                              filteredTotals.totalCredit
                          )}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Transactions grouped by date */}
                  <Accordion
                    type="multiple"
                    className="w-full">
                    {sortedDates.map((date) => (
                      <AccordionItem
                        key={date}
                        value={date}>
                        <AccordionTrigger className="hover:bg-muted px-4">
                          <div className="flex flex-1 items-center justify-between">
                            <div>
                              <span className="font-medium">
                                {formatDate(date)}
                              </span>
                              <span className="text-sm text-muted-foreground ml-4">
                                {transactionsByDate[date].length}{' '}
                                {t('accounting:transactions')}
                              </span>
                            </div>
                            <div className="flex gap-8">
                              <span className="text-sm">
                                {t('accounting:debit')}:{' '}
                                {formatNumber(
                                  transactionsByDate[date].reduce(
                                    (sum: number, t: DoubleEntryTransaction) =>
                                      sum + t.total_debit,
                                    0
                                  )
                                )}
                              </span>
                              <span className="text-sm">
                                {t('accounting:credit')}:{' '}
                                {formatNumber(
                                  transactionsByDate[date].reduce(
                                    (sum: number, t: DoubleEntryTransaction) =>
                                      sum + t.total_credit,
                                    0
                                  )
                                )}
                              </span>
                            </div>
                          </div>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="space-y-6 p-4">
                            {transactionsByDate[date].map(
                              (transaction, idx) => (
                                <div
                                  key={`${transaction.reference}-${idx}`}
                                  className="border rounded-lg overflow-hidden">
                                  <div className="bg-muted p-4">
                                    <div className="flex flex-col md:flex-row justify-between gap-2">
                                      <div className="space-y-1">
                                        <h4 className="font-medium">
                                          {transaction.description}
                                        </h4>
                                        <div className="text-sm text-muted-foreground">
                                          {t('accounting:reference')}:{' '}
                                          {transaction.reference}
                                        </div>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <Badge
                                          variant={
                                            transaction.is_balanced
                                              ? 'default'
                                              : 'destructive'
                                          }>
                                          {transaction.is_balanced
                                            ? t('accounting:balanced')
                                            : t('accounting:unbalanced')}
                                        </Badge>
                                        <Badge
                                          variant="outline"
                                          className="capitalize">
                                          {t(
                                            `accounting:types.${transaction.transaction_type}`,
                                            {
                                              defaultValue:
                                                transaction.transaction_type.replace('_', ' '),
                                            }
                                          )}
                                        </Badge>
                                      </div>
                                    </div>
                                  </div>

                                  <Table>
                                    <TableHeader>
                                      <TableRow>
                                        <TableHead className="w-[100px]">
                                          {t('accounting:account')}
                                        </TableHead>
                                        <TableHead>
                                          {t('accounting:description')}
                                        </TableHead>
                                        <TableHead className="text-right">
                                          {t('accounting:debit')}
                                        </TableHead>
                                        <TableHead className="text-right">
                                          {t('accounting:credit')}
                                        </TableHead>
                                        <TableHead className="text-right">
                                          {t('accounting:currency')}
                                        </TableHead>
                                      </TableRow>
                                    </TableHeader>
                                    <TableBody>
                                      {transaction.lines.map(
                                        (line, lineIdx) => (
                                          <TableRow
                                            key={`${transaction.reference}-line-${lineIdx}`}>
                                            <TableCell className="font-medium">
                                              {line.gl_account}
                                            </TableCell>
                                            <TableCell>
                                              {line.description}
                                            </TableCell>
                                            <TableCell className="text-right">
                                              {line.debit > 0
                                                ? formatNumber(line.debit)
                                                : ''}
                                            </TableCell>
                                            <TableCell className="text-right">
                                              {line.credit > 0
                                                ? formatNumber(line.credit)
                                                : ''}
                                            </TableCell>
                                            <TableCell className="text-right">
                                              {line.currency &&
                                              line.amount_currency
                                                ? `${formatNumber(
                                                    line.amount_currency
                                                  )} ${line.currency}`
                                                : ''}
                                            </TableCell>
                                          </TableRow>
                                        )
                                      )}
                                    </TableBody>
                                  </Table>

                                  <div className="bg-muted p-4 flex justify-end gap-8">
                                    <div>
                                      <span className="font-medium">
                                        {t('accounting:total_debit')}:
                                      </span>
                                      <span className="ml-2">
                                        {formatNumber(transaction.total_debit)}
                                      </span>
                                    </div>
                                    <div>
                                      <span className="font-medium">
                                        {t('accounting:total_credit')}:
                                      </span>
                                      <span className="ml-2">
                                        {formatNumber(transaction.total_credit)}
                                      </span>
                                    </div>
                                  </div>
                                </div>
                              )
                            )}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    ))}
                  </Accordion>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
