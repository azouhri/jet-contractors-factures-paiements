'use client';

import { useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';

import {
  AsOf,
  DataAsOf,
  EmptyState,
  KpiBars,
  KpiCard,
  LoadFailed,
  LoadingBlock,
  fcfa,
  percent,
  useKpi,
  YearFilter,
  yearParams,
} from '@/components/dashboard/kpi/common';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { API_BASE } from '@/lib/config';

interface Site {
  code: string;
  name: string;
  revenue: number;
  costs: number;
  margin: number;
  marginPercent: number | null;
}

interface Sites {
  asOf: AsOf;
  sites?: Site[];
  topLosses?: Site[];
}

interface SiteDetail {
  site: string;
  accounts: Array<{ code: string; name: string; kind: 'charge' | 'produit'; amount: number }>;
}

export default function SitesTab({ year }: { year: YearFilter }) {
  const { t } = useTranslation('kpi');
  const { data, loading, failed } = useKpi<Sites>('chantiers', year);
  const [selected, setSelected] = useState<Site | null>(null);
  const [detail, setDetail] = useState<SiteDetail | null>(null);
  const [detailFailed, setDetailFailed] = useState(false);

  const open = (site: Site) => {
    setSelected(site);
    setDetail(null);
    setDetailFailed(false);
    axios
      .get(`${API_BASE}/api/invoicing/kpi/chantiers/${encodeURIComponent(site.code || '-')}/`, {
        withCredentials: true,
        params: yearParams(year),
      })
      .then((response) => setDetail(response.data))
      .catch(() => setDetailFailed(true));
  };

  if (loading) return <LoadingBlock />;
  if (failed || !data) return <LoadFailed />;
  if (!data.asOf.available) return <DataAsOf asOf={data.asOf} />;
  const sites = data.sites || [];

  return (
    <div className="space-y-6">
      <DataAsOf asOf={data.asOf} />

      {sites.length === 0 ? (
        <KpiCard title={t('sites.title')}>
          <EmptyState text={t('sites.none')} />
        </KpiCard>
      ) : (
        <>
          <KpiCard title={t('sites.title')} info={t('sites.info')} description={t('sites.click_hint')}>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('sites.site')}</TableHead>
                    <TableHead className="text-right">{t('sites.revenue')}</TableHead>
                    <TableHead className="text-right">{t('sites.costs')}</TableHead>
                    <TableHead className="text-right">{t('sites.margin')}</TableHead>
                    <TableHead className="text-right">{t('sites.margin_percent')}</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sites.map((s) => (
                    <TableRow key={s.code || '-'} className="cursor-pointer" onClick={() => open(s)}>
                      <TableCell>
                        <div className="font-medium">{s.code ? s.name : t('sites.unassigned')}</div>
                        {s.code && <div className="text-xs text-muted-foreground">{s.code}</div>}
                      </TableCell>
                      <TableCell className="text-right">{fcfa(s.revenue)}</TableCell>
                      <TableCell className="text-right">{fcfa(s.costs)}</TableCell>
                      <TableCell className={`text-right font-semibold ${s.margin < 0 ? 'text-destructive' : 'text-success'}`}>
                        {fcfa(s.margin)}
                      </TableCell>
                      <TableCell className="text-right">{percent(s.marginPercent)}</TableCell>
                      <TableCell className="w-6">
                        <ChevronRight className="h-4 w-4 text-muted-foreground" />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </KpiCard>

          <KpiCard title={t('sites.chart')} info={t('sites.info')}>
            <KpiBars
              data={sites.slice(0, 15).map((s) => ({
                label: s.code || t('sites.unassigned'),
                revenue: s.revenue,
                costs: s.costs,
              }))}
              xKey="label"
              series={[
                { key: 'revenue', name: t('sites.revenue'), color: 'var(--chart-3)' },
                { key: 'costs', name: t('sites.costs'), color: 'var(--chart-5)' },
              ]}
            />
          </KpiCard>

          {data.topLosses && data.topLosses.length > 0 && (
            <KpiCard title={t('sites.losses')} info={t('sites.losses_info')}>
              <KpiBars
                horizontal
                height={Math.max(160, data.topLosses.length * 36)}
                data={data.topLosses.map((s) => ({ label: s.code ? s.name : t('sites.unassigned'), margin: s.margin }))}
                xKey="label"
                series={[{ key: 'margin', name: t('sites.margin'), color: 'var(--destructive)' }]}
              />
            </KpiCard>
          )}
        </>
      )}

      <Dialog open={!!selected} onOpenChange={(value) => !value && setSelected(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{selected?.code ? `${selected.code} – ${selected.name}` : t('sites.unassigned')}</DialogTitle>
            <DialogDescription>
              {selected && t('sites.detail_summary', { revenue: fcfa(selected.revenue), costs: fcfa(selected.costs) })}
            </DialogDescription>
          </DialogHeader>
          {detailFailed ? (
            <LoadFailed />
          ) : !detail ? (
            <Skeleton className="h-40 w-full" />
          ) : detail.accounts.length === 0 ? (
            <EmptyState text={t('sites.no_accounts')} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('common.account')}</TableHead>
                  <TableHead>{t('sites.kind')}</TableHead>
                  <TableHead className="text-right">{t('common.amount')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {detail.accounts.map((a) => (
                  <TableRow key={a.code}>
                    <TableCell>
                      <div>{a.name}</div>
                      <div className="text-xs text-muted-foreground">{a.code}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={a.kind === 'produit' ? 'secondary' : 'outline'}>{t(`sites.kind_${a.kind}`)}</Badge>
                    </TableCell>
                    <TableCell className="text-right">{fcfa(a.amount)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
