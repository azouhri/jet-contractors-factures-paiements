'use client';

import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import { useSearchParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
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
import {
  FileIcon,
  Download,
  FileText,
  FileArchive,
  ReceiptIcon,
  BarChart,
  FilePieChart,
  CreditCard,
  FileSpreadsheet,
} from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { Document, documentsApi } from '@/lib/documentsApi';
import { formatDate } from '@/lib/utils';
import { Skeleton } from '@/components/ui/skeleton';

export default function DocumentsPage() {
  const { t } = useTranslation('documents');
  const searchParams = useSearchParams();
  const router = useRouter();
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('all');

  // Check for tab query parameter
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam) {
      // List of valid tabs
      const validTabs = [
        'all',
        'invoices',
        'invoice-accounting',
        'payment-accounting',
        'advance-accounting',
        'payment-orders',
        'excel-exports',
      ];

      // Only set the active tab if it's a valid value
      if (validTabs.includes(tabParam)) {
        setActiveTab(tabParam);
      }
    }
  }, [searchParams]);

  // Load documents
  const loadDocuments = async () => {
    try {
      setLoading(true);
      // Get general documents
      const generalDocs = await documentsApi.getAll();

      // Get invoice documents
      const invoiceDocs = await documentsApi.getInvoiceDocuments();

      // Get advance documents
      const advanceDocs = await documentsApi.getAdvanceDocuments();

      // Combine all types of documents
      setDocuments([...generalDocs, ...invoiceDocs, ...advanceDocs]);
    } catch (error) {
      console.error('Error loading documents:', error);
      toast.error(t('toast.load_error'));
    } finally {
      setLoading(false);
    }
  };

  // Initial load
  useEffect(() => {
    loadDocuments();
  }, []);

  // Handle document download
  const handleDownload = async (doc: Document) => {
    try {
      const blob = await documentsApi.download(doc.id);

      // Create a download link and trigger the download
      const url = window.URL.createObjectURL(blob);
      const a = window.document.createElement('a');
      a.href = url;
      a.download = doc.title || 'document';
      window.document.body.appendChild(a);
      a.click();

      // Cleanup
      window.URL.revokeObjectURL(url);
      window.document.body.removeChild(a);

      toast.success(t('toast.download_success'));
    } catch (error) {
      console.error('Error downloading document:', error);
      toast.error(t('toast.download_error'));
    }
  };

  // Get document type display name
  const getDocumentTypeDisplay = (type: string) => {
    return t(`document_types.${type}`) || type;
  };

  // Get document icon based on document type
  const getDocumentIcon = (docType: string) => {
    if (docType === 'invoice') {
      return <FileText className="h-5 w-5" />;
    } else if (['purchase_order', 'delivery_note'].includes(docType)) {
      return <FileArchive className="h-5 w-5" />;
    } else if (docType === 'report' || docType === 'advance_accounting') {
      return <BarChart className="h-5 w-5" />;
    } else if (docType === 'payment_order') {
      return <CreditCard className="h-5 w-5" />;
    } else if (docType === 'payment_order_docx') {
      return <FileText className="h-5 w-5" />;
    }
    return <FileIcon className="h-5 w-5" />;
  };

  // Check if a document is an invoice document (based on title or description)
  const isInvoiceDocument = (doc: Document): boolean => {
    return (
      doc.document_type === 'invoice' ||
      doc.document_type === 'purchase_order' ||
      doc.document_type === 'delivery_note'
    );
  };

  // Check if a document is an invoice accounting report
  const isInvoiceHeaderReport = (doc: Document): boolean => {
    if (doc.document_type !== 'report' || !doc.title) return false;
    if (doc.title.startsWith('Hypersoft écritures facture')) return true; // liability posting
    return doc.title.includes('Invoice Header') || doc.title.includes('Invoice Lines');
  };

  // Check if a document is a payment accounting report
  const isPaymentReport = (doc: Document): boolean => {
    if (doc.document_type !== 'report' || !doc.title) return false;
    if (doc.title.startsWith('Hypersoft écritures règlement')) return true; // payment posting
    return doc.title.includes('Payment Header') || doc.title.includes('Payment Lines');
  };

  // Check if a document is a payment order
  const isPaymentOrder = (doc: Document): boolean => {
    return (
      doc.document_type === 'payment_order' ||
      doc.document_type === 'payment_order_docx'
    );
  };

  // Check if a document is an advance accounting report
  const isAdvanceReport = (doc: Document): boolean => {
    if (doc.document_type === 'advance_accounting') return true;
    if (doc.document_type !== 'report' || !doc.title) return false;
    return doc.title.startsWith('Hypersoft écritures avance') || doc.title.includes('Advance');
  };

  // Check if a document is an Excel accounting export
  const isExcelExport = (doc: Document): boolean => {
    return !!(
      doc.document_type === 'report' &&
      (doc.title?.includes('Export Comptable') ||
        doc.title?.includes('Accounting Export') ||
        (doc.file &&
          typeof doc.file === 'string' &&
          (doc.file.endsWith('.xlsx') || doc.file.endsWith('.xls'))))
    );
  };

  // Filter documents based on active tab
  const filteredDocuments = documents.filter((doc) => {
    if (activeTab === 'all') return true;
    if (activeTab === 'invoices') return isInvoiceDocument(doc);
    if (activeTab === 'invoice-accounting') return isInvoiceHeaderReport(doc);
    if (activeTab === 'payment-accounting') return isPaymentReport(doc);
    if (activeTab === 'advance-accounting') return isAdvanceReport(doc);
    if (activeTab === 'payment-orders') return isPaymentOrder(doc);
    if (activeTab === 'excel-exports') return isExcelExport(doc);
    return true;
  });

  // Count documents for each category for the tab badges
  const invoiceDocsCount = documents.filter(isInvoiceDocument).length;
  const invoiceAccountingDocsCount = documents.filter(
    isInvoiceHeaderReport
  ).length;
  const paymentAccountingDocsCount = documents.filter(isPaymentReport).length;
  const advanceAccountingDocsCount = documents.filter(isAdvanceReport).length;
  const paymentOrdersCount = documents.filter(isPaymentOrder).length;
  const excelExportsCount = documents.filter(isExcelExport).length;

  // Update URL when tab changes
  const handleTabChange = (value: string) => {
    setActiveTab(value);
    // Update URL with the new tab value without full page reload
    router.push(`/documents?tab=${value}`, { scroll: false });
  };

  return (
    <div className="container py-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('card.title')}</CardTitle>
          <CardDescription>{t('card.description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs
            defaultValue="all"
            value={activeTab}
            onValueChange={handleTabChange}
            className="w-full">
            <div className="mb-4">
              <TabsList className="grid grid-cols-4 mb-2">
                <TabsTrigger value="all">
                  {t('tabs.all')}
                  <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {documents.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger value="invoices">
                  <span className="flex items-center">
                    <ReceiptIcon className="mr-2 h-4 w-4" />
                    {t('tabs.invoices')}
                    <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {invoiceDocsCount}
                    </span>
                  </span>
                </TabsTrigger>
                <TabsTrigger value="invoice-accounting">
                  <span className="flex items-center">
                    <BarChart className="mr-2 h-4 w-4" />
                    {t('tabs.invoice_accounting')}
                    <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {invoiceAccountingDocsCount}
                    </span>
                  </span>
                </TabsTrigger>
                <TabsTrigger value="advance-accounting">
                  <span className="flex items-center">
                    <BarChart className="mr-2 h-4 w-4" />
                    {t('tabs.advance_accounting')}
                    <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {advanceAccountingDocsCount}
                    </span>
                  </span>
                </TabsTrigger>
              </TabsList>
              <TabsList className="grid grid-cols-3">
                <TabsTrigger value="payment-accounting">
                  <span className="flex items-center">
                    <FilePieChart className="mr-2 h-4 w-4" />
                    {t('tabs.payment_accounting')}
                    <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {paymentAccountingDocsCount}
                    </span>
                  </span>
                </TabsTrigger>
                <TabsTrigger value="payment-orders">
                  <span className="flex items-center">
                    <CreditCard className="mr-2 h-4 w-4" />
                    {t('tabs.payment_orders')}
                    <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {paymentOrdersCount}
                    </span>
                  </span>
                </TabsTrigger>
                <TabsTrigger value="excel-exports">
                  <span className="flex items-center">
                    <FileSpreadsheet className="mr-2 h-4 w-4" />
                    {t('tabs.excel_exports')}
                    <span className="ml-2 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      {excelExportsCount}
                    </span>
                  </span>
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent
              value="all"
              className="border-none p-0">
              {renderDocumentTable(loading, filteredDocuments)}
            </TabsContent>

            <TabsContent
              value="invoices"
              className="border-none p-0">
              {renderDocumentTable(loading, filteredDocuments)}
            </TabsContent>

            <TabsContent
              value="invoice-accounting"
              className="border-none p-0">
              {renderDocumentTable(loading, filteredDocuments)}
            </TabsContent>

            <TabsContent
              value="advance-accounting"
              className="border-none p-0">
              {renderDocumentTable(loading, filteredDocuments)}
            </TabsContent>

            <TabsContent
              value="payment-accounting"
              className="border-none p-0">
              {renderDocumentTable(loading, filteredDocuments)}
            </TabsContent>

            <TabsContent
              value="payment-orders"
              className="border-none p-0">
              {renderDocumentTable(loading, filteredDocuments)}
            </TabsContent>

            <TabsContent
              value="excel-exports"
              className="border-none p-0">
              {renderDocumentTable(loading, filteredDocuments)}
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );

  // Helper function to render the document table
  function renderDocumentTable(isLoading: boolean, docs: Document[]) {
    if (isLoading) {
      return (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <div
              key={i}
              className="flex items-center space-x-4">
              <Skeleton className="h-12 w-12" />
              <div className="space-y-2">
                <Skeleton className="h-4 w-[250px]" />
                <Skeleton className="h-4 w-[200px]" />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (docs.length === 0) {
      return (
        <div className="text-center py-8">
          <FileIcon className="h-12 w-12 mx-auto mb-4 text-muted-foreground" />
          <h3 className="text-lg font-medium">{t('empty.title')}</h3>
          <p className="text-muted-foreground">{t('empty.description')}</p>
        </div>
      );
    }

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('table.document')}</TableHead>
            <TableHead>{t('table.type')}</TableHead>
            <TableHead>{t('table.uploaded_by')}</TableHead>
            <TableHead>{t('table.date')}</TableHead>
            <TableHead>{t('table.size')}</TableHead>
            <TableHead className="text-right">{t('table.actions')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {docs.map((document) => (
            <TableRow key={document.id}>
              <TableCell className="font-medium">
                <div className="flex items-center">
                  <div className="mr-2">
                    {getDocumentIcon(document.document_type)}
                  </div>
                  <div>
                    <div>{document.title}</div>
                    {document.description && (
                      <div className="text-xs text-muted-foreground truncate max-w-[300px]">
                        {document.description}
                      </div>
                    )}
                  </div>
                </div>
              </TableCell>
              <TableCell>
                {getDocumentTypeDisplay(document.document_type)}
              </TableCell>
              <TableCell>{document.uploaded_by_name}</TableCell>
              <TableCell>{formatDate(document.created_at)}</TableCell>
              <TableCell>{document.file_size} KB</TableCell>
              <TableCell className="text-right">
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => handleDownload(document)}
                  title={t('table.download')}>
                  <Download className="h-4 w-4" />
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    );
  }
}
