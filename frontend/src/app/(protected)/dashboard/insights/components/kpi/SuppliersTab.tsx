'use client';

import { useTranslation } from 'react-i18next';

import SuppliersInsights from '../SuppliersInsights';
import {
  AsOf,
  DataAsOf,
  Figure,
  KpiBars,
  KpiCard,
  LoadFailed,
  LoadingBlock,
  fcfa,
  percent,
  useKpi,
  YearFilter,
} from '@/components/dashboard/kpi/common';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate } from '@/lib/utils';

interface Suppliers {
  asOf: AsOf;
  referenceDate?: string;
  dpo?: { value: number | null; payables: number; purchases: number; days: number };
  topSuppliers?: Array<{ code: string; name: string; amount: number; share: number }>;
  top10Share?: number;
  totalPurchases?: number;
  categories?: Array<{ code: string; name: string; amount: number }>;
  articles?: Array<{ code: string; name: string; amount: number }>;
}

interface Advances {
  asOf: AsOf;
  rows?: Array<{
    code: string;
    name: string;
    kind: 'advance' | 'debit_balance';
    amount: number;
    oldestDate: string | null;
    ageDays: number | null;
    unknownAge: boolean;
  }>;
  total?: number;
}

export default function SuppliersTab({ year }: { year: YearFilter }) {
  const { t } = useTranslation('kpi');
  const { data, loading, failed } = useKpi<Suppliers>('fournisseurs', year);
  const advances = useKpi<Advances>('avances-fournisseurs', year);

  if (loading) return <LoadingBlock />;
  if (failed || !data) return <LoadFailed />;
  const available = data.asOf.available;

  return (
    <div className="space-y-6">
      <DataAsOf asOf={data.asOf} />

      {available && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {data.dpo && (
            <Figure
              label={t('suppliers.dpo')}
              value={data.dpo.value === null ? '—' : t('common.days', { count: data.dpo.value })}
              hint={t('suppliers.dpo_hint', { payables: fcfa(data.dpo.payables), purchases: fcfa(data.dpo.purchases) })}
              info={t('suppliers.dpo_info', { days: data.dpo.days })}
            />
          )}
          <Figure
            label={data.asOf.allYears ? t('suppliers.purchases_all') : t('suppliers.purchases')}
            value={fcfa(data.totalPurchases)}
            info={data.asOf.allYears ? t('suppliers.purchases_all_info') : t('suppliers.purchases_info')}
          />
          {!!data.topSuppliers?.length && (
            <Figure
              label={t('suppliers.top10_share')}
              value={percent(data.top10Share)}
              tone={(data.top10Share || 0) > 80 ? 'warning' : 'default'}
              info={t('suppliers.top10_share_info')}
            />
          )}
        </div>
      )}

      {available && !!data.topSuppliers?.length && (
        <KpiCard
          title={data.asOf.allYears ? t('suppliers.top_all') : t('suppliers.top')}
          info={t('suppliers.top_info')}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('suppliers.supplier')}</TableHead>
                  <TableHead className="text-right">{t('common.amount')}</TableHead>
                  <TableHead className="text-right">{t('suppliers.share')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.topSuppliers.map((s) => (
                  <TableRow key={s.code}>
                    <TableCell>
                      <div className="font-medium">{s.name}</div>
                      <div className="text-xs text-muted-foreground">{s.code}</div>
                    </TableCell>
                    <TableCell className="text-right">{fcfa(s.amount)}</TableCell>
                    <TableCell className="text-right">{percent(s.share)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </KpiCard>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {available && !!data.categories?.length && (
          <KpiCard title={t('suppliers.categories')} info={t('suppliers.categories_info')}>
            <KpiBars
              horizontal
              height={Math.max(180, data.categories.length * 34)}
              data={data.categories.map((c) => ({ label: `${c.code} ${c.name}`, amount: c.amount }))}
              xKey="label"
              series={[{ key: 'amount', name: t('common.amount') }]}
            />
          </KpiCard>
        )}
        {!!data.articles?.length && (
          <KpiCard title={t('suppliers.articles')} info={t('suppliers.articles_info')}>
            <KpiBars
              horizontal
              height={Math.max(180, data.articles.length * 30)}
              data={data.articles.map((a) => ({ label: a.name || a.code, amount: a.amount }))}
              xKey="label"
              series={[{ key: 'amount', name: t('common.amount'), color: 'var(--chart-3)' }]}
            />
          </KpiCard>
        )}
      </div>

      {advances.data && !!advances.data.rows?.length && (
        <KpiCard
          title={t('advances.title')}
          info={t('advances.info')}
          description={t('advances.total', { amount: fcfa(advances.data.total) })}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('suppliers.supplier')}</TableHead>
                  <TableHead>{t('advances.kind')}</TableHead>
                  <TableHead>{t('advances.oldest')}</TableHead>
                  <TableHead className="text-right">{t('common.amount')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {advances.data.rows.map((r) => (
                  <TableRow key={r.code}>
                    <TableCell>
                      <div className="font-medium">{r.name}</div>
                      <div className="text-xs text-muted-foreground">{r.code}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.kind === 'advance' ? 'secondary' : 'outline'}>
                        {t(`advances.kind_${r.kind}`)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {r.oldestDate ? (
                        <span>
                          {formatDate(r.oldestDate)}{' '}
                          <span className="text-xs text-muted-foreground">
                            ({t('common.days', { count: r.ageDays ?? 0 })})
                          </span>
                        </span>
                      ) : null}
                      {r.unknownAge && (
                        <div className="text-xs text-muted-foreground">{t('advances.unknown_age')}</div>
                      )}
                    </TableCell>
                    <TableCell className="text-right font-semibold">{fcfa(r.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </KpiCard>
      )}

      <SuppliersInsights year={year} />
    </div>
  );
}
