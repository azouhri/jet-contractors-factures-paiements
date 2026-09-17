'use client';

import { useTranslation } from 'react-i18next';

import {
  AsOf,
  DataAsOf,
  Figure,
  KpiBars,
  KpiCard,
  KpiLines,
  LoadFailed,
  LoadingBlock,
  fcfa,
  useKpi,
  YearFilter,
} from '@/components/dashboard/kpi/common';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDate } from '@/lib/utils';

interface Treasury {
  asOf: AsOf;
  referenceDate?: string;
  accounts?: Array<{
    code: string;
    name: string;
    kind: 'bank' | 'cash';
    balance: number;
    change: number;
    companyAccounts: Array<{ code: string; name: string; currency: string }>;
  }>;
  totals?: { bank: number; cash: number; total: number; change: number };
  daily?: Array<{ date: string; balance: number }>;
}

interface Forecast {
  asOf: AsOf;
  today: string;
  cash: number;
  weeks: Array<{
    weekStart: string;
    weekEnd: string;
    supplierInvoices: number;
    batches: number;
    customerReceipts: number;
    balance: number;
    negative: boolean;
  }>;
  firstNegativeWeek: string | null;
  unknownDateReceipts: number;
}

interface Debts {
  asOf: AsOf;
  supplierDebt?: number;
  customerReceivables?: number;
  net?: number;
  loans?: { total: number; accounts: Array<{ code: string; name: string; amount: number }> };
}

const shortDate = (value: string) => formatDate(value).slice(0, 5);

export default function TreasuryTab({ year, showForecast }: { year: YearFilter; showForecast: boolean }) {
  const { t } = useTranslation('kpi');
  const treasury = useKpi<Treasury>('tresorerie', year);
  const forecast = useKpi<Forecast>('prevision');
  const debts = useKpi<Debts>('dettes', year);

  if (treasury.loading) return <LoadingBlock />;
  if (treasury.failed || !treasury.data) return <LoadFailed />;
  const data = treasury.data;
  const totals = data.totals;

  return (
    <div className="space-y-6">
      <DataAsOf asOf={data.asOf} />

      {totals && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Figure
            label={t('treasury.total')}
            value={fcfa(totals.total)}
            tone={totals.total < 0 ? 'danger' : 'default'}
            info={t('treasury.total_info')}
          />
          <Figure label={t('treasury.bank')} value={fcfa(totals.bank)} info={t('treasury.bank_info')} />
          <Figure label={t('treasury.cash')} value={fcfa(totals.cash)} info={t('treasury.cash_info')} />
          <Figure
            label={t('treasury.change')}
            value={`${totals.change > 0 ? '+' : ''}${fcfa(totals.change)}`}
            tone={totals.change < 0 ? 'danger' : 'success'}
            info={t('treasury.change_info')}
          />
        </div>
      )}

      {data.daily && data.daily.length > 0 && (
        <KpiCard title={t('treasury.daily')} info={t('treasury.daily_info')}>
          <KpiLines
            data={data.daily.map((d) => ({ ...d, label: shortDate(d.date) }))}
            xKey="label"
            series={[{ key: 'balance', name: t('treasury.total') }]}
            zeroLine
          />
        </KpiCard>
      )}

      {data.accounts && data.accounts.length > 0 && (
        <KpiCard title={t('treasury.accounts')} info={t('treasury.accounts_info')}>
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.account')}</TableHead>
                  <TableHead>{t('treasury.linked')}</TableHead>
                  <TableHead className="text-right">{t('common.balance')}</TableHead>
                  <TableHead className="text-right">{t('treasury.change_short')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.accounts.map((row) => (
                  <TableRow key={row.code}>
                    <TableCell>
                      <div className="font-medium">{row.name}</div>
                      <div className="text-xs text-muted-foreground">
                        {row.code} · {row.kind === 'cash' ? t('treasury.kind_cash') : t('treasury.kind_bank')}
                      </div>
                    </TableCell>
                    <TableCell>
                      {row.companyAccounts.length === 0 ? (
                        <span className="text-xs text-muted-foreground">{t('treasury.not_linked')}</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {row.companyAccounts.map((a) => (
                            <Badge key={a.code} variant="outline">
                              {a.name} ({a.currency})
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className={`text-right font-semibold ${row.balance < 0 ? 'text-destructive' : ''}`}>
                      {fcfa(row.balance)}
                    </TableCell>
                    <TableCell className={`text-right ${row.change < 0 ? 'text-destructive' : 'text-success'}`}>
                      {row.change > 0 ? '+' : ''}
                      {fcfa(row.change)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </KpiCard>
      )}

      {showForecast && forecast.data && forecast.data.weeks.length > 0 && (
        <KpiCard
          title={t('forecast.title')}
          info={t('forecast.info')}
          description={
            forecast.data.firstNegativeWeek
              ? t('forecast.negative_from', { date: formatDate(forecast.data.firstNegativeWeek) })
              : t('forecast.never_negative')
          }>
          <KpiBars
            data={forecast.data.weeks.map((w) => ({
              label: shortDate(w.weekStart),
              receipts: w.customerReceipts,
              invoices: -w.supplierInvoices,
              batches: -w.batches,
            }))}
            xKey="label"
            stacked
            series={[
              { key: 'receipts', name: t('forecast.receipts'), color: 'var(--success)' },
              { key: 'invoices', name: t('forecast.invoices'), color: 'var(--chart-5)' },
              { key: 'batches', name: t('forecast.batches'), color: 'var(--chart-1)' },
            ]}
          />
          <div className="mt-4">
            <KpiLines
              height={220}
              data={forecast.data.weeks.map((w) => ({ label: shortDate(w.weekStart), balance: w.balance }))}
              xKey="label"
              series={[{ key: 'balance', name: t('forecast.balance'), color: 'var(--chart-2)' }]}
              zeroLine
            />
          </div>
          <div className="mt-4 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('forecast.week')}</TableHead>
                  <TableHead className="text-right">{t('forecast.receipts')}</TableHead>
                  <TableHead className="text-right">{t('forecast.invoices')}</TableHead>
                  <TableHead className="text-right">{t('forecast.batches')}</TableHead>
                  <TableHead className="text-right">{t('forecast.balance')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {forecast.data.weeks.map((w, index) => (
                  <TableRow key={w.weekStart} className={w.negative ? 'bg-destructive/5' : ''}>
                    <TableCell>
                      {index === 0
                        ? t('forecast.first_week', { end: formatDate(w.weekEnd) })
                        : `${formatDate(w.weekStart)} – ${formatDate(w.weekEnd)}`}
                    </TableCell>
                    <TableCell className="text-right">{fcfa(w.customerReceipts)}</TableCell>
                    <TableCell className="text-right">{fcfa(w.supplierInvoices)}</TableCell>
                    <TableCell className="text-right">{fcfa(w.batches)}</TableCell>
                    <TableCell className={`text-right font-semibold ${w.negative ? 'text-destructive' : ''}`}>
                      {fcfa(w.balance)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          {forecast.data.unknownDateReceipts > 0 && (
            <p className="mt-3 text-xs text-muted-foreground">
              {t('forecast.unknown_receipts', { amount: fcfa(forecast.data.unknownDateReceipts) })}
            </p>
          )}
        </KpiCard>
      )}

      {debts.data && debts.data.asOf.available && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Figure
            label={t('debts.suppliers')}
            value={fcfa(debts.data.supplierDebt)}
            info={t('debts.suppliers_info')}
          />
          <Figure
            label={t('debts.customers')}
            value={fcfa(debts.data.customerReceivables)}
            info={t('debts.customers_info')}
          />
          <Figure
            label={t('debts.net')}
            value={fcfa(debts.data.net)}
            tone={(debts.data.net || 0) < 0 ? 'danger' : 'success'}
            info={t('debts.net_info')}
          />
        </div>
      )}

      {debts.data?.loans && (
        <KpiCard title={t('debts.loans')} info={t('debts.loans_info')} description={fcfa(debts.data.loans.total)}>
          <Table>
            <TableBody>
              {debts.data.loans.accounts.map((a) => (
                <TableRow key={a.code}>
                  <TableCell>
                    {a.code} – {a.name}
                  </TableCell>
                  <TableCell className="text-right">{fcfa(a.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </KpiCard>
      )}
    </div>
  );
}
