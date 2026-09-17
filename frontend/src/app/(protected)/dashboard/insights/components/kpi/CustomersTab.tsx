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
  useKpi,
  YearFilter,
} from '@/components/dashboard/kpi/common';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

export const AGING_KEYS = ['Not Due', '0-30', '31-60', '61-90', '90+', 'Unknown'] as const;

interface CustomerRow {
  code: string;
  name: string;
  balance: number;
  overdue: number;
  buckets: Record<string, number>;
}

interface Customers {
  asOf: AsOf;
  referenceDate?: string;
  customers?: CustomerRow[];
  topLate?: CustomerRow[];
  buckets?: Array<{ bucket: string; amount: number }>;
  total?: number;
  creditBalances?: Array<{ code: string; name: string; amount: number }>;
  advancesReceived?: number;
  dso?: { value: number | null; windowDays: number; sales: number; trend: Array<{ month: string; dso: number | null }> };
}

export default function CustomersTab({ year }: { year: YearFilter }) {
  const { t } = useTranslation('kpi');
  const { data, loading, failed } = useKpi<Customers>('clients', year);

  if (loading) return <LoadingBlock />;
  if (failed || !data) return <LoadFailed />;
  if (!data.asOf.available) return <DataAsOf asOf={data.asOf} />;

  const customers = data.customers || [];
  const overdue = customers.reduce((sum, c) => sum + c.overdue, 0);
  const days = (value: number) => t('common.days', { count: value });

  return (
    <div className="space-y-6">
      <DataAsOf asOf={data.asOf} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Figure label={t('customers.total')} value={fcfa(data.total)} info={t('customers.total_info')} />
        <Figure
          label={t('customers.overdue')}
          value={fcfa(overdue)}
          tone={overdue > 0 ? 'danger' : 'default'}
          info={t('customers.overdue_info')}
        />
        {data.dso && (
          <Figure
            label={t('customers.dso')}
            value={data.dso.value === null ? '—' : days(data.dso.value)}
            hint={t('customers.dso_hint', { days: data.dso.windowDays, sales: fcfa(data.dso.sales) })}
            info={t('customers.dso_info', { days: data.dso.windowDays })}
          />
        )}
        {!!data.advancesReceived && (
          <Figure
            label={t('customers.advances')}
            value={fcfa(Math.abs(data.advancesReceived))}
            hint={data.advancesReceived < 0 ? t('customers.advances_debit') : undefined}
            tone={data.advancesReceived < 0 ? 'warning' : 'default'}
            info={t('customers.advances_info')}
          />
        )}
      </div>

      {customers.length === 0 ? (
        <KpiCard title={t('customers.by_customer')}>
          <EmptyState text={t('customers.none')} />
        </KpiCard>
      ) : (
        <>
          <div className="grid gap-6 lg:grid-cols-2">
            <KpiCard title={t('customers.aging')} info={t('customers.aging_info')}>
              <KpiBars
                data={(data.buckets || []).map((b) => ({ label: t(`aging.${b.bucket}`), amount: b.amount }))}
                xKey="label"
                series={[{ key: 'amount', name: t('common.amount') }]}
              />
            </KpiCard>
            {data.dso && data.dso.trend.some((p) => p.dso !== null) && (
              <KpiCard title={t('customers.dso_trend')} info={t('customers.dso_info', { days: data.dso.windowDays })}>
                <KpiLines
                  data={data.dso.trend.map((p) => ({ ...p, month: monthName(p.month) }))}
                  xKey="month"
                  series={[{ key: 'dso', name: t('customers.dso') }]}
                  format={days}
                  axisFormat={(v) => String(v)}
                />
              </KpiCard>
            )}
          </div>

          <KpiCard title={t('customers.by_customer')} info={t('customers.by_customer_info')}>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('customers.customer')}</TableHead>
                    {AGING_KEYS.map((key) => (
                      <TableHead key={key} className="text-right whitespace-nowrap">
                        {t(`aging.${key}`)}
                      </TableHead>
                    ))}
                    <TableHead className="text-right">{t('common.balance')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customers.map((c) => (
                    <TableRow key={c.code}>
                      <TableCell>
                        <div className="font-medium">{c.name}</div>
                        <div className="text-xs text-muted-foreground">{c.code}</div>
                      </TableCell>
                      {AGING_KEYS.map((key) => (
                        <TableCell
                          key={key}
                          className={`text-right whitespace-nowrap ${
                            c.buckets[key] && key !== 'Not Due' && key !== 'Unknown' ? 'text-destructive' : ''
                          }`}>
                          {c.buckets[key] ? fcfa(c.buckets[key]) : '—'}
                        </TableCell>
                      ))}
                      <TableCell className="text-right font-semibold whitespace-nowrap">{fcfa(c.balance)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </KpiCard>

          {data.topLate && data.topLate.length > 0 && (
            <KpiCard title={t('customers.top_late')} info={t('customers.top_late_info')}>
              <KpiBars
                horizontal
                height={Math.max(160, data.topLate.length * 36)}
                data={data.topLate.map((c) => ({ label: c.name, overdue: c.overdue }))}
                xKey="label"
                series={[{ key: 'overdue', name: t('customers.overdue'), color: 'var(--destructive)' }]}
              />
            </KpiCard>
          )}
        </>
      )}

      {data.creditBalances && data.creditBalances.length > 0 && (
        <KpiCard title={t('customers.credit_balances')} info={t('customers.credit_balances_info')}>
          <Table>
            <TableBody>
              {data.creditBalances.map((c) => (
                <TableRow key={c.code}>
                  <TableCell>
                    {c.name} <span className="text-xs text-muted-foreground">({c.code})</span>
                  </TableCell>
                  <TableCell className="text-right">{fcfa(c.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </KpiCard>
      )}
    </div>
  );
}
