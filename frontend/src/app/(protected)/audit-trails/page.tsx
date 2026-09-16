'use client';
import { useState, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';
import { auditApi } from '@/lib/api';
import { withRoleGuard } from '@/hooks/useRole';
import { format } from 'date-fns';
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
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PageLoader } from '@/components/ui/loader';
import { toast } from 'sonner';

// Types for audit trail entry
interface AuditTrailEntry {
  id: string;
  model_type: string;
  object: {
    id: string;
    number?: string;
    reference?: string;
    supplier: string;
    amount: string;
  };
  from_status: string;
  to_status: string;
  changed_at: string;
  changed_by_id: number | null;
  changed_by_name: string | null;
}

// Types for audit trail response
interface AuditTrailResponse {
  count: number;
  next: string | null;
  previous: string | null;
  results: AuditTrailEntry[];
}

function AuditTrailsPage() {
  const { t } = useTranslation('common');
  const [activeTab, setActiveTab] = useState('all');
  const [loading, setLoading] = useState(true);
  const [auditTrails, setAuditTrails] = useState<AuditTrailEntry[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [page, setPage] = useState(1);
  const [limit] = useState(50);

  // Load audit trails
  const fetchAuditTrails = async () => {
    try {
      setLoading(true);

      const modelType = activeTab !== 'all' ? activeTab : undefined;
      const offset = (page - 1) * limit;

      const params: any = {
        model_type: modelType,
        limit,
        offset,
      };

      if (startDate) {
        params.start_date = startDate;
      }

      if (endDate) {
        params.end_date = endDate;
      }

      const data = await auditApi.getAuditTrails(params);
      setAuditTrails(data.results);
      setTotalCount(data.count);
    } catch (err) {
      console.error('Failed to fetch audit trails:', err);
      toast.error(t('error'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAuditTrails();
  }, [activeTab, page, startDate, endDate]);

  // Format status display
  const formatStatus = (status: string) => {
    if (!status) return '';

    // Use translation if available
    const translationKey = `statuses.${status}`;
    const translation = t(translationKey);

    // If translation is available, use it
    if (translation !== translationKey) {
      return translation;
    }

    // Otherwise fall back to default formatting
    return status.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
  };

  // Get badge color based on model type
  const getBadgeColor = (modelType: string) => {
    switch (modelType) {
      case 'invoice':
        return 'default';
      case 'payment':
      case 'paymentbatch':
        return 'secondary';
      case 'advance':
        return 'destructive';
      default:
        return 'outline';
    }
  };

  // Handle pagination
  const handlePrevPage = () => {
    if (page > 1) {
      setPage(page - 1);
    }
  };

  const handleNextPage = () => {
    if (page * limit < totalCount) {
      setPage(page + 1);
    }
  };

  // Filter handlers
  const handleDateFilter = () => {
    setPage(1); // Reset to first page when filtering
    fetchAuditTrails();
  };

  const handleClearFilters = () => {
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  // Get model type display name
  const getModelDisplayName = (modelType: string) => {
    switch (modelType) {
      case 'invoice':
        return t('invoice');
      case 'payment':
      case 'paymentbatch': // Keep handling 'paymentbatch' for backward compatibility
        return t('payment');
      case 'advance':
        return t('advance');
      default:
        return modelType;
    }
  };

  // Get identifier for different model types
  const getIdentifier = (entry: AuditTrailEntry) => {
    if (entry.model_type === 'invoice' && entry.object.number) {
      return entry.object.number;
    } else if (
      (entry.model_type === 'payment' || entry.model_type === 'paymentbatch') &&
      entry.object.number
    ) {
      return entry.object.number;
    } else if (entry.model_type === 'advance' && entry.object.reference) {
      return entry.object.reference;
    }
    return entry.object.id.substring(0, 8);
  };

  if (loading && auditTrails.length === 0) {
    return <PageLoader />;
  }

  return (
    <div className="container py-6 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>{t('filters')}</CardTitle>
          <CardDescription>
            {t('filter_audit_trails_description')}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-col md:flex-row gap-4">
            <div className="grid w-full md:max-w-sm items-center gap-1.5">
              <Label htmlFor="start-date">{t('start_date')}</Label>
              <Input
                type="date"
                id="start-date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="grid w-full md:max-w-sm items-center gap-1.5">
              <Label htmlFor="end-date">{t('end_date')}</Label>
              <Input
                type="date"
                id="end-date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
            <div className="flex items-end gap-2">
              <Button onClick={handleDateFilter}>{t('apply')}</Button>
              <Button
                variant="outline"
                onClick={handleClearFilters}>
                {t('clear')}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}>
        <TabsList className="grid grid-cols-4 w-full md:w-auto">
          <TabsTrigger value="all">{t('all')}</TabsTrigger>
          <TabsTrigger value="invoice">{t('invoices')}</TabsTrigger>
          <TabsTrigger value="payment">{t('payments')}</TabsTrigger>
          <TabsTrigger value="advance">{t('advances')}</TabsTrigger>
        </TabsList>

        <TabsContent
          value={activeTab}
          className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>
                {activeTab === 'all'
                  ? t('all_audit_trails')
                  : t(`${activeTab}_audit_trails`)}
              </CardTitle>
              <CardDescription>
                {t('showing')} {auditTrails.length} {t('of')} {totalCount}{' '}
                {t('entries')}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('date')}</TableHead>
                    <TableHead>{t('type')}</TableHead>
                    <TableHead>{t('reference')}</TableHead>
                    <TableHead>{t('supplier')}</TableHead>
                    <TableHead>{t('from_status')}</TableHead>
                    <TableHead>{t('to_status')}</TableHead>
                    <TableHead>{t('changed_by')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {auditTrails.length > 0 ? (
                    auditTrails.map((entry) => (
                      <TableRow key={entry.id}>
                        <TableCell>
                          {format(
                            new Date(entry.changed_at),
                            'MMM d, yyyy HH:mm'
                          )}
                        </TableCell>
                        <TableCell>
                          <Badge variant={getBadgeColor(entry.model_type)}>
                            {getModelDisplayName(entry.model_type)}
                          </Badge>
                        </TableCell>
                        <TableCell>{getIdentifier(entry)}</TableCell>
                        <TableCell>{entry.object.supplier}</TableCell>
                        <TableCell>{formatStatus(entry.from_status)}</TableCell>
                        <TableCell>
                          <Badge>{formatStatus(entry.to_status)}</Badge>
                        </TableCell>
                        <TableCell>
                          {entry.changed_by_name || t('unknown')}
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell
                        colSpan={7}
                        className="h-24 text-center">
                        {t('no_audit_trails_found')}
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>

              {/* Pagination controls */}
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground">
                  {t('showing')} {Math.min((page - 1) * limit + 1, totalCount)}{' '}
                  {t('to')} {Math.min(page * limit, totalCount)} {t('of')}{' '}
                  {totalCount} {t('entries')}
                </div>
                <div className="flex space-x-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handlePrevPage}
                    disabled={page === 1}>
                    {t('previous')}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleNextPage}
                    disabled={page * limit >= totalCount}>
                    {t('next')}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

// Export with admin-only role guard
export default withRoleGuard(AuditTrailsPage, ['admin']);
