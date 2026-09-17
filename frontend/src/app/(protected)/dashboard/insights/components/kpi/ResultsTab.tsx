'use client';

import { useTranslation } from 'react-i18next';

import {
  AsOf,
  DataAsOf,
  EmptyState,
  Figure,
  KpiBars,
  KpiCard,
  KpiLines,
  LoadFailed,
  LoadingBlock,
  fcfa,
  monthName,
  percent,
  useKpi,
  YearFilter,
} from '@/components/dashboard/kpi/common';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const SIG_KEYS = [
  'marge_brute',
  'valeur_ajoutee',
  'ebe',
  'resultat_exploitation',
  'resultat_financier',
  'resultat_net',
] as const;

type Amounts = Record<string, number>;

interface Results {
  asOf: AsOf;
  byYear?: boolean;
  families?: Array<{ key: string; label: string }>;
  months?: Array<{ month: string } & Amounts>;
  ytd?: Amounts;
  comparison?: {
    folder: string;
    fiscalYear: number;
    untilMonth: number;
    current: Amounts;
    previous: Amounts;
  } | null;
}

const change = (current: number, previous: number) =>
  previous ? ((current - previous) / Math.abs(previous)) * 100 : null;

export default function ResultsTab({ year }: { year: YearFilter }) {
  const { t } = useTranslation('kpi');
  const { data, loading, failed } = useKpi<Results>('resultats', year);

  if (loading) return <LoadingBlock />;
  if (failed || !data) return <LoadFailed />;
  if (!data.asOf.available) return <DataAsOf asOf={data.asOf} />;

  const months = (data.months || []).map((m) => ({ ...m, month: monthName(m.month) })) as Array<
    Record<string, number | string>
  >;
  const families = data.families || [];
  const ytd = data.ytd || {};
  const comparison = data.comparison;
  const label = (key: string) => {
    const family = families.find((f) => f.key === key);
    return family ? t(`results.family.${key}`, { defaultValue: family.label }) : t(`results.sig.${key}`);
  };

  if (months.length === 0) {
    return (
      <div className="space-y-6">
        <DataAsOf asOf={data.asOf} />
        <KpiCard title={t('results.title')}>
          <EmptyState text={t('results.none')} />
        </KpiCard>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DataAsOf asOf={data.asOf} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {families.some((f) => f.key === 'ca') && (
          <Figure label={label('ca')} value={fcfa(ytd.ca)} info={t('results.ca_info')} />
        )}
        <Figure
          label={t('results.sig.ebe')}
          value={fcfa(ytd.ebe)}
          tone={(ytd.ebe || 0) < 0 ? 'danger' : 'success'}
          info={t('results.sig_info.ebe')}
        />
        <Figure
          label={t('results.sig.resultat_exploitation')}
          value={fcfa(ytd.resultat_exploitation)}
          tone={(ytd.resultat_exploitation || 0) < 0 ? 'danger' : 'success'}
          info={t('results.sig_info.resultat_exploitation')}
        />
        <Figure
          label={t('results.sig.resultat_net')}
          value={fcfa(ytd.resultat_net)}
          tone={(ytd.resultat_net || 0) < 0 ? 'danger' : 'success'}
          info={t('results.sig_info.resultat_net')}
        />
      </div>

      <KpiCard
        title={data.byYear ? t('results.yearly') : t('results.monthly')}
        info={data.byYear ? t('results.yearly_info') : t('results.monthly_info')}>
        <KpiLines
          data={months}
          xKey="month"
          series={[
            ...(families.some((f) => f.key === 'ca') ? [{ key: 'ca', name: label('ca') }] : []),
            { key: 'ebe', name: t('results.sig.ebe') },
            { key: 'resultat_net', name: t('results.sig.resultat_net') },
          ]}
          zeroLine
        />
      </KpiCard>

      <KpiCard title={data.byYear ? t('results.table_yearly') : t('results.table')} info={t('results.table_info')}>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-56" />
                {months.map((m) => (
                  <TableHead key={String(m.month)} className="text-right whitespace-nowrap">
                    {m.month}
                  </TableHead>
                ))}
                <TableHead className="text-right whitespace-nowrap">
                  {data.byYear ? t('results.total') : t('results.ytd')}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {families.map((f) => (
                <TableRow key={f.key}>
                  <TableCell>{label(f.key)}</TableCell>
                  {months.map((m) => (
                    <TableCell key={String(m.month)} className="text-right whitespace-nowrap">
                      {fcfa(Number(m[f.key] || 0))}
                    </TableCell>
                  ))}
                  <TableCell className="text-right whitespace-nowrap font-medium">{fcfa(ytd[f.key])}</TableCell>
                </TableRow>
              ))}
              {SIG_KEYS.map((key) => (
                <TableRow key={key} className="bg-muted/40 font-semibold">
                  <TableCell>{t(`results.sig.${key}`)}</TableCell>
                  {months.map((m) => {
                    const value = Number(m[key] || 0);
                    return (
                      <TableCell
                        key={String(m.month)}
                        className={`text-right whitespace-nowrap ${value < 0 ? 'text-destructive' : ''}`}>
                        {fcfa(value)}
                      </TableCell>
                    );
                  })}
                  <TableCell className={`text-right whitespace-nowrap ${(ytd[key] || 0) < 0 ? 'text-destructive' : ''}`}>
                    {fcfa(ytd[key])}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">{t('results.sig_explained')}</p>
      </KpiCard>

      {comparison && (
        <KpiCard
          title={t('results.comparison', { year: comparison.fiscalYear })}
          info={t('results.comparison_info', { month: comparison.untilMonth, folder: comparison.folder })}>
          <KpiBars
            data={[...families.map((f) => f.key), ...SIG_KEYS].map((key) => ({
              label: label(key),
              current: comparison.current[key] || 0,
              previous: comparison.previous[key] || 0,
            }))}
            xKey="label"
            horizontal
            height={Math.max(260, (families.length + SIG_KEYS.length) * 44)}
            series={[
              { key: 'previous', name: String(comparison.fiscalYear), color: 'var(--chart-4)' },
              { key: 'current', name: String(data.asOf.fiscalYear ?? ''), color: 'var(--chart-1)' },
            ]}
          />
          <div className="mt-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead />
                  <TableHead className="text-right">{comparison.fiscalYear}</TableHead>
                  <TableHead className="text-right">{data.asOf.fiscalYear}</TableHead>
                  <TableHead className="text-right">{t('results.variation')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...families.map((f) => f.key), ...SIG_KEYS].map((key) => {
                  const variation = change(comparison.current[key] || 0, comparison.previous[key] || 0);
                  return (
                    <TableRow key={key}>
                      <TableCell>{label(key)}</TableCell>
                      <TableCell className="text-right">{fcfa(comparison.previous[key])}</TableCell>
                      <TableCell className="text-right">{fcfa(comparison.current[key])}</TableCell>
                      <TableCell className="text-right">
                        {variation === null ? '—' : `${variation > 0 ? '+' : ''}${percent(variation)}`}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </KpiCard>
      )}
    </div>
  );
}
