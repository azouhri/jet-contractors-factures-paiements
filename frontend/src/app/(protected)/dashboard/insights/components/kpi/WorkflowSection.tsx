'use client';

import { useTranslation } from 'react-i18next';

import { Figure, KpiCard, LoadFailed, LoadingBlock, fcfa, useKpi, YearFilter } from '@/components/dashboard/kpi/common';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { appLocale } from '@/lib/utils';

interface Workflow {
  invoiceCount: number;
  averageDays: Record<string, number | null>;
  counts: Record<string, number>;
  stuckAfterDays: number;
  stuck: Array<{ status: string; count: number; amount: number; oldestDays: number }>;
  people: Array<{ name: string; actions: number; averageDays: number | null }>;
}

const STEPS = ['validation', 'approbation', 'paiement', 'total'] as const;

/** Processing times of invoices entered in the application (takeover invoices excluded). */
export default function WorkflowSection({ year }: { year: YearFilter }) {
  const { t } = useTranslation('kpi');
  const { data, loading, failed } = useKpi<Workflow>('workflow', year);

  if (loading) return <LoadingBlock />;
  if (failed || !data) return <LoadFailed />;
  if (data.invoiceCount === 0) return null;

  const days = (value: number | null | undefined) =>
    value === null || value === undefined
      ? '—'
      : t('workflow.days', { value: value.toLocaleString(appLocale(), { maximumFractionDigits: 1 }) });

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.filter((step) => data.counts[step]).map((step) => (
          <Figure
            key={step}
            label={t(`workflow.step.${step}`)}
            value={days(data.averageDays[step])}
            hint={t('workflow.based_on', { count: data.counts[step] })}
            info={t(`workflow.step_info.${step}`)}
          />
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <KpiCard
          title={t('workflow.stuck', { days: data.stuckAfterDays })}
          info={t('workflow.stuck_info', { days: data.stuckAfterDays })}>
          {data.stuck.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">{t('workflow.none_stuck')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('workflow.status')}</TableHead>
                  <TableHead className="text-right">{t('workflow.count')}</TableHead>
                  <TableHead className="text-right">{t('common.amount')}</TableHead>
                  <TableHead className="text-right">{t('workflow.oldest')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.stuck.map((row) => (
                  <TableRow key={row.status}>
                    <TableCell>{t(`workflow.statuses.${row.status}`, { defaultValue: row.status })}</TableCell>
                    <TableCell className="text-right">{row.count}</TableCell>
                    <TableCell className="text-right">{fcfa(row.amount)}</TableCell>
                    <TableCell className="text-right">{days(row.oldestDays)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </KpiCard>

        {data.people.length > 0 && (
          <KpiCard title={t('workflow.people')} info={t('workflow.people_info')}>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('workflow.person')}</TableHead>
                  <TableHead className="text-right">{t('workflow.actions')}</TableHead>
                  <TableHead className="text-right">{t('workflow.average')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.people.map((p) => (
                  <TableRow key={p.name}>
                    <TableCell>{p.name === 'Système' ? t('workflow.system') : p.name}</TableCell>
                    <TableCell className="text-right">{p.actions}</TableCell>
                    <TableCell className="text-right">{days(p.averageDays)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </KpiCard>
        )}
      </div>
    </div>
  );
}
