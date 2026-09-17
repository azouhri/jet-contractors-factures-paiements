'use client';

import Link from 'next/link';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

import {
  EmptyState,
  Figure,
  KpiCard,
  LoadFailed,
  LoadingBlock,
  fcfa,
  useKpi,
} from '@/components/dashboard/kpi/common';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { appLocale, formatDate, formatDateTime } from '@/lib/utils';

interface InvoiceRow {
  id: string;
  number: string;
  supplier: string;
  date: string;
  remaining: number;
}

interface Quality {
  lastSync: { date: string; folder: string; by: string; accountingOnly: boolean } | null;
  gap: { du_hypersoft: number; reste_jetcontrol: number; ecart: number } | null;
  anomalies: string[];
  folders: Array<{
    name: string;
    fiscalYear: number | null;
    entries: number;
    lastEntryDate: string | null;
    hasOpeningEntries: boolean;
    importedAt: string;
  }>;
  missingNumbers: { count: number; amount: number; invoices: InvoiceRow[] };
  carriedOver: { count: number; amount: number; invoices: InvoiceRow[] };
  defaultTerms: {
    count: number;
    suppliers: Array<{ code: string; name: string; openInvoices: number; owed: number }>;
  };
}

function InvoiceTable({ rows }: { rows: InvoiceRow[] }) {
  const { t } = useTranslation('kpi');
  return (
    <div className="overflow-x-auto max-h-96">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t('quality.invoice')}</TableHead>
            <TableHead>{t('suppliers.supplier')}</TableHead>
            <TableHead>{t('quality.date')}</TableHead>
            <TableHead className="text-right">{t('quality.remaining')}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.id}>
              <TableCell>
                <Link href={`/invoices/${r.id}`} className="font-medium underline-offset-2 hover:underline">
                  {r.number}
                </Link>
              </TableCell>
              <TableCell>{r.supplier}</TableCell>
              <TableCell>{formatDate(r.date)}</TableCell>
              <TableCell className="text-right">{fcfa(r.remaining)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export default function DataQualityTab() {
  const { t } = useTranslation('kpi');
  const { data, loading, failed } = useKpi<Quality>('qualite');

  if (loading) return <LoadingBlock />;
  if (failed || !data) return <LoadFailed />;
  const gap = data.gap;

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Figure
          label={t('quality.last_sync')}
          value={data.lastSync ? formatDateTime(data.lastSync.date) : t('quality.never')}
          hint={
            data.lastSync
              ? t('quality.last_sync_hint', { folder: data.lastSync.folder, by: data.lastSync.by }) +
                (data.lastSync.accountingOnly ? ` · ${t('quality.accounting_only')}` : '')
              : undefined
          }
          tone={data.lastSync ? 'default' : 'warning'}
          info={t('quality.last_sync_info')}
        />
        {gap && (
          <Figure
            label={t('quality.gap')}
            value={fcfa(gap.ecart)}
            hint={t('quality.gap_hint', { hypersoft: fcfa(gap.du_hypersoft), app: fcfa(gap.reste_jetcontrol) })}
            tone={Math.abs(gap.ecart) > 0 ? 'warning' : 'success'}
            info={t('quality.gap_info')}
          />
        )}
        <Figure
          label={t('quality.missing_numbers')}
          value={String(data.missingNumbers.count)}
          hint={fcfa(data.missingNumbers.amount)}
          tone={data.missingNumbers.count ? 'warning' : 'success'}
          info={t('quality.missing_numbers_info')}
        />
        <Figure
          label={t('quality.carried_over')}
          value={String(data.carriedOver.count)}
          hint={fcfa(data.carriedOver.amount)}
          info={t('quality.carried_over_info')}
        />
      </div>

      {data.folders.length > 0 && (
        <KpiCard title={t('quality.folders')} info={t('quality.folders_info')}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('quality.folder')}</TableHead>
                  <TableHead>{t('quality.year')}</TableHead>
                  <TableHead className="text-right">{t('quality.entries')}</TableHead>
                  <TableHead>{t('quality.last_entry')}</TableHead>
                  <TableHead>{t('quality.opening')}</TableHead>
                  <TableHead>{t('quality.imported')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.folders.map((f) => (
                  <TableRow key={f.name}>
                    <TableCell className="font-medium">{f.name}</TableCell>
                    <TableCell>{f.fiscalYear ?? '—'}</TableCell>
                    <TableCell className="text-right">{f.entries.toLocaleString(appLocale())}</TableCell>
                    <TableCell>{formatDate(f.lastEntryDate)}</TableCell>
                    <TableCell>
                      {f.hasOpeningEntries ? (
                        <CheckCircle2 className="h-4 w-4 text-success" />
                      ) : (
                        <Badge variant="outline" className="text-warning border-warning">
                          {t('quality.no_opening')}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>{formatDateTime(f.importedAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </KpiCard>
      )}

      <KpiCard title={t('quality.anomalies', { count: data.anomalies.length })} info={t('quality.anomalies_info')}>
        {data.anomalies.length === 0 ? (
          <EmptyState text={t('quality.no_anomalies')} />
        ) : (
          <ul className="max-h-80 space-y-2 overflow-y-auto text-sm">
            {data.anomalies.map((text, index) => (
              <li key={index} className="flex gap-2">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-warning" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        )}
      </KpiCard>

      {data.missingNumbers.count > 0 && (
        <KpiCard title={t('quality.missing_numbers')} info={t('quality.missing_numbers_info')}>
          <InvoiceTable rows={data.missingNumbers.invoices} />
        </KpiCard>
      )}

      {data.carriedOver.count > 0 && (
        <KpiCard title={t('quality.carried_over')} info={t('quality.carried_over_info')}>
          <InvoiceTable rows={data.carriedOver.invoices} />
        </KpiCard>
      )}

      {data.defaultTerms.count > 0 && (
        <KpiCard
          title={t('quality.default_terms', { count: data.defaultTerms.count })}
          info={t('quality.default_terms_info')}>
          <div className="overflow-x-auto max-h-96">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('suppliers.supplier')}</TableHead>
                  <TableHead className="text-right">{t('quality.open_invoices')}</TableHead>
                  <TableHead className="text-right">{t('quality.owed')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.defaultTerms.suppliers.map((s) => (
                  <TableRow key={s.code}>
                    <TableCell>
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-muted-foreground">{s.code}</div>
                    </TableCell>
                    <TableCell className="text-right">{s.openInvoices}</TableCell>
                    <TableCell className="text-right">{fcfa(s.owed)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </KpiCard>
      )}
    </div>
  );
}
