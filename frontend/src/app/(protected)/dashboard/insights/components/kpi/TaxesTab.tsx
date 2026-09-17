'use client';

import { useEffect, useState } from 'react';
import axios from 'axios';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { CalendarClock, Pencil } from 'lucide-react';

import { useRole } from '../../../../../../hooks/useRole';
import {
  AsOf,
  DataAsOf,
  EmptyState,
  KpiCard,
  LoadFailed,
  LoadingBlock,
  fcfa,
  useKpi,
  YearFilter,
  yearParams,
} from '@/components/dashboard/kpi/common';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { API_BASE } from '@/lib/config';
import { formatDate } from '@/lib/utils';

interface Obligation {
  code: string;
  label: string;
  legalReference: string;
  deadlineDay: number;
  nextDeadline: string;
  net: number;
  position: 'a_payer' | 'a_recuperer';
  accounts: Array<{ code: string; name: string; balance: number }>;
}

interface Taxes {
  asOf: AsOf;
  obligations?: Obligation[];
}

function DeadlineEditor({ obligation, onSaved }: { obligation: Obligation; onSaved: () => void }) {
  const { t } = useTranslation('kpi');
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState(String(obligation.deadlineDay));
  const [saving, setSaving] = useState(false);

  const save = () => {
    setSaving(true);
    axios
      .patch(
        `${API_BASE}/api/invoicing/kpi/fiscalite/${obligation.code}/`,
        { deadline_day: Number(day) },
        { withCredentials: true }
      )
      .then(() => {
        toast.success(t('taxes.saved'));
        setOpen(false);
        onSaved();
      })
      .catch((error) => toast.error(error?.response?.data?.error || t('taxes.save_failed')))
      .finally(() => setSaving(false));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-7 px-2">
          <Pencil className="h-3.5 w-3.5 mr-1" />
          {t('taxes.edit_day')}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-64 space-y-3">
        <p className="text-sm">{t('taxes.day_label')}</p>
        <Input type="number" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} />
        <Button size="sm" className="w-full" onClick={save} disabled={saving}>
          {t('taxes.save')}
        </Button>
      </PopoverContent>
    </Popover>
  );
}

export default function TaxesTab({ year }: { year: YearFilter }) {
  const { t } = useTranslation('kpi');
  const { isAdmin } = useRole();
  const [version, setVersion] = useState(0);
  const { data, loading, failed } = useKpi<Taxes>(`fiscalite`, year);
  const [obligations, setObligations] = useState<Obligation[]>([]);

  useEffect(() => {
    setObligations(data?.obligations || []);
  }, [data]);

  useEffect(() => {
    if (version === 0) return;
    axios
      .get(`${API_BASE}/api/invoicing/kpi/fiscalite/`, { withCredentials: true, params: yearParams(year) })
      .then((response) => setObligations(response.data.obligations || []))
      .catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  if (loading) return <LoadingBlock />;
  if (failed || !data) return <LoadFailed />;
  if (!data.asOf.available) return <DataAsOf asOf={data.asOf} />;

  return (
    <div className="space-y-6">
      <DataAsOf asOf={data.asOf} />
      <p className="text-sm text-muted-foreground">{t('taxes.intro')}</p>

      {obligations.length === 0 ? (
        <KpiCard title={t('taxes.title')}>
          <EmptyState text={t('taxes.none')} />
        </KpiCard>
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {obligations.map((o) => (
            <KpiCard key={o.code} title={o.label} info={o.legalReference}>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <div>
                  <p className={`text-2xl font-black ${o.position === 'a_payer' ? 'text-destructive' : 'text-success'}`}>
                    {fcfa(Math.abs(o.net))}
                  </p>
                  <Badge variant={o.position === 'a_payer' ? 'destructive' : 'secondary'}>
                    {t(`taxes.${o.position}`)}
                  </Badge>
                </div>
                <div className="text-right text-sm">
                  <div className="flex items-center justify-end gap-1 font-semibold">
                    <CalendarClock className="h-4 w-4" />
                    {formatDate(o.nextDeadline)}
                  </div>
                  <div className="text-xs text-muted-foreground">{t('taxes.every_month', { day: o.deadlineDay })}</div>
                  {isAdmin && <DeadlineEditor obligation={o} onSaved={() => setVersion((v) => v + 1)} />}
                </div>
              </div>
              <Table className="mt-3">
                <TableBody>
                  {o.accounts.map((a) => (
                    <TableRow key={a.code}>
                      <TableCell className="py-1.5">
                        <span className="text-xs text-muted-foreground mr-2">{a.code}</span>
                        {a.name}
                      </TableCell>
                      <TableCell className="py-1.5 text-right whitespace-nowrap">
                        {fcfa(Math.abs(a.balance))}{' '}
                        <span className="text-xs text-muted-foreground">
                          {a.balance < 0 ? t('taxes.credit') : t('taxes.debit')}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
              <p className="mt-3 text-xs text-muted-foreground">{o.legalReference}</p>
            </KpiCard>
          ))}
        </div>
      )}
    </div>
  );
}
