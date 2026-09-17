'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderSearch,
  Loader2,
  RefreshCw,
  Upload,
  XCircle,
} from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatDateTime } from '@/lib/utils';
import {
  hypersoftApi,
  SyncOverview,
  SyncRun,
  syncErrorMessage,
} from '@/lib/hypersoftApi';

const POLL_MS = 3000;

function amount(value: any): string {
  const n = Number(value || 0);
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }).format(n) + ' XOF';
}

function StatusBadge({ run }: { run: SyncRun }) {
  const { t } = useTranslation('hypersoft');
  if (run.status === 'running')
    return (
      <Badge variant="secondary">
        <Loader2 className="h-3 w-3 mr-1 animate-spin" />
        {t('status.running')}
      </Badge>
    );
  if (run.status === 'failed')
    return <Badge variant="destructive">{t('status.failed')}</Badge>;
  return <Badge variant="default">{t('status.done')}</Badge>;
}

function Tile({ label, value, hint }: { label: string; value: any; hint?: string }) {
  return (
    <div className="rounded-lg border p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="text-xl font-semibold">{value ?? 0}</p>
      {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
    </div>
  );
}

function Summary({ run }: { run: SyncRun }) {
  const { t } = useTranslation('hypersoft');
  const s = run.summary || {};
  const f = s.factures || {};
  const p = s.paiements || {};
  const c = s.controle || {};
  const a = s.comptabilite || {};
  const accountingOnly = !!run.accounting_only;
  const anomalies: string[] = s.anomalies || [];
  const examples: Record<string, any[][]> = s.exemples || {};
  const gap = Number(c.ecart || 0);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Tile label={t('summary.entries')} value={(a.ecritures || 0).toLocaleString('fr-FR')}
          hint={t('summary.entries_hint', { year: a.exercice || '?', from: a.premiere_date || '?', to: a.derniere_date || '?' })} />
        <Tile label={t('summary.opening')} value={a.reports_a_nouveau || 0}
          hint={t('summary.closing', { count: a.ecritures_de_cloture || 0 })} />
        <Tile label={t('summary.sites')} value={s.chantiers?.nouveaux}
          hint={t('summary.site_lines', { count: a.lignes_avec_chantier || 0 })} />
        <Tile label={t('summary.customers')} value={s.clients?.nouveaux}
          hint={t('summary.renamed', { count: s.clients?.renommes || 0 })} />
      </div>
      {!accountingOnly && (
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Tile label={t('summary.accounts')} value={s.comptes?.nouveaux}
          hint={t('summary.renamed', { count: s.comptes?.renommes || 0 })} />
        <Tile label={t('summary.suppliers')} value={s.fournisseurs?.nouveaux}
          hint={t('summary.renamed', { count: s.fournisseurs?.renommes || 0 })} />
        <Tile label={t('summary.articles')} value={s.articles?.nouveaux} />
        <Tile label={t('summary.invoices')} value={f.nouvelles}
          hint={`${amount(f.montant_nouveau)} · ${t('summary.partial', { count: f.dont_partiellement_payees || 0 })}`} />
        <Tile label={t('summary.payments')} value={p.factures}
          hint={`${amount(p.montant)} · ${t('summary.settled', { count: p.soldees || 0 })}`} />
        <Tile label={t('summary.already')} value={f.deja_presentes}
          hint={t('summary.native', { count: f.saisies_jetcontrol || 0 })} />
        <Tile label={t('summary.owed_hypersoft')} value={amount(c.du_hypersoft)} />
        <Tile label={t('summary.owed_jetcontrol')} value={amount(c.reste_jetcontrol)}
          hint={Math.abs(gap) > 1 ? t('summary.gap', { amount: amount(gap) }) : t('summary.no_gap')} />
      </div>
      )}

      {(f.erreurs > 0 || anomalies.length > 0) && (
        <Alert variant={f.erreurs > 0 ? 'destructive' : 'default'}>
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>{t('summary.anomalies', { count: anomalies.length })}</AlertTitle>
          <AlertDescription>
            <ul className="list-disc pl-5 mt-2 space-y-1 max-h-60 overflow-y-auto text-sm">
              {anomalies.map((a, i) => (
                <li key={i}>{a}</li>
              ))}
            </ul>
          </AlertDescription>
        </Alert>
      )}

      {Object.entries(examples).map(([sheet, rows]) =>
        rows.length === 0 ? null : (
          <details key={sheet} className="rounded-lg border p-3">
            <summary className="cursor-pointer text-sm font-medium">
              {t(`details.${sheet}`, { defaultValue: sheet })} ({rows.length}
              {rows.length >= 15 ? '+' : ''})
            </summary>
            <Table className="mt-2">
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={i}>
                    {r.map((cell, j) => (
                      <TableCell key={j} className="py-1 text-sm">
                        {typeof cell === 'number' ? amount(cell) : String(cell ?? '')}
                      </TableCell>
                    ))}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </details>
        )
      )}
    </div>
  );
}

export default function HypersoftSyncPage() {
  const { t } = useTranslation('hypersoft');
  const [overview, setOverview] = useState<SyncOverview | null>(null);
  const [path, setPath] = useState('');
  const [accountingOnly, setAccountingOnly] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setOverview(await hypersoftApi.overview());
    } catch (error) {
      toast.error(syncErrorMessage(error, t('errors.load')));
    }
  }, [t]);

  useEffect(() => {
    load();
  }, [load]);

  const runs = overview?.runs || [];
  const running = runs.find((r) => r.status === 'running');
  const lastAnalysis = runs.find((r) => r.kind === 'analyse');
  const lastImport = runs.find((r) => r.kind === 'import' && r.analysis === lastAnalysis?.id);

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(load, POLL_MS);
    return () => clearInterval(timer);
  }, [running, load]);

  // Suggest the folder analysed last time
  useEffect(() => {
    if (!path && lastAnalysis?.source_path) setPath(lastAnalysis.source_path);
  }, [lastAnalysis, path]);

  const canImport = useMemo(
    () => !!lastAnalysis && lastAnalysis.status === 'done' && !lastAnalysis.imported && !running,
    [lastAnalysis, running]
  );

  const analyse = async () => {
    setSubmitting(true);
    try {
      await hypersoftApi.analyse(path, accountingOnly);
      toast.success(t('toast.analysis_started'));
      await load();
    } catch (error) {
      toast.error(syncErrorMessage(error, t('errors.analyse')));
    } finally {
      setSubmitting(false);
    }
  };

  const runImport = async () => {
    if (!lastAnalysis) return;
    setConfirmOpen(false);
    setSubmitting(true);
    try {
      await hypersoftApi.importAnalysis(lastAnalysis.id);
      toast.success(t('toast.import_started'));
      await load();
    } catch (error) {
      toast.error(syncErrorMessage(error, t('errors.import')));
    } finally {
      setSubmitting(false);
    }
  };

  const download = async (run: SyncRun) => {
    try {
      await hypersoftApi.downloadReport(run);
    } catch {
      toast.error(t('errors.report'));
    }
  };

  const config = overview?.config;
  const shown = lastImport || lastAnalysis;

  return (
    <div className="container mx-auto py-6 space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FolderSearch className="h-5 w-5" />
            {t('title')}
          </CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {config && !config.source_configured && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{t('config.missing_title')}</AlertTitle>
              <AlertDescription>{t('config.missing')}</AlertDescription>
            </Alert>
          )}

          <div className="space-y-2">
            <Label htmlFor="hypersoft-path">{t('form.path')}</Label>
            <div className="flex flex-col md:flex-row gap-2">
              <Input
                id="hypersoft-path"
                list="hypersoft-folders"
                value={path}
                placeholder={
                  config?.source_dir ? `${config.source_dir}\\CRJETC-26` : 'CRJETC-26'
                }
                onChange={(e) => setPath(e.target.value)}
                disabled={!!running || submitting}
              />
              <datalist id="hypersoft-folders">
                {(config?.folders || []).map((f) => (
                  <option key={f} value={f} />
                ))}
              </datalist>
              <Button
                onClick={analyse}
                disabled={!path.trim() || !!running || submitting || !config?.source_configured}>
                {submitting && !running ? (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                ) : (
                  <FolderSearch className="h-4 w-4 mr-2" />
                )}
                {t('form.analyse')}
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              {config?.source_dir
                ? t('form.hint_dir', { dir: config.source_dir })
                : t('form.hint')}{' '}
              {config?.current_folder
                ? t('form.current', { folder: config.current_folder })
                : t('form.no_current')}
            </p>
            {(config?.folders || []).length > 0 && (
              <div className="flex flex-wrap gap-2">
                {config!.folders.slice(0, 12).map((f) => (
                  <Badge
                    key={f}
                    variant="outline"
                    className="cursor-pointer"
                    onClick={() => !running && setPath(f)}>
                    {f.split('\\').pop()}
                  </Badge>
                ))}
              </div>
            )}
          </div>

          <label className="flex items-start gap-2 text-sm cursor-pointer">
            <Checkbox
              checked={accountingOnly}
              onCheckedChange={(checked) => setAccountingOnly(checked === true)}
              disabled={!!running || submitting}
              className="mt-0.5"
            />
            <span>
              <span className="font-medium">{t('form.accounting_only')}</span>
              <span className="block text-xs text-muted-foreground">{t('form.accounting_only_hint')}</span>
            </span>
          </label>

          <ol className="text-sm text-muted-foreground list-decimal pl-5 space-y-1">
            <li>{t('steps.one')}</li>
            <li>{t('steps.two')}</li>
            <li>{t('steps.three')}</li>
          </ol>
        </CardContent>
      </Card>

      {running && (
        <Alert>
          <Loader2 className="h-4 w-4 animate-spin" />
          <AlertTitle>
            {running.kind === 'analyse' ? t('running.analyse') : t('running.import')} —{' '}
            {running.folder}
          </AlertTitle>
          <AlertDescription>{running.step || t('running.wait')}</AlertDescription>
        </Alert>
      )}

      {shown && shown.status !== 'running' && (
        <Card>
          <CardHeader className="flex flex-row items-start justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2">
                {shown.status === 'failed' ? (
                  <XCircle className="h-5 w-5 text-destructive" />
                ) : (
                  <CheckCircle2 className="h-5 w-5 text-green-600" />
                )}
                {shown.kind === 'analyse' ? t('result.analysis') : t('result.import')} —{' '}
                {shown.folder}
                {shown.accounting_only && (
                  <Badge variant="outline" className="ml-1">{t('result.accounting_only')}</Badge>
                )}
              </CardTitle>
              <CardDescription>
                {formatDateTime(shown.finished_at || shown.created_at)} · {shown.created_by_name}
                {shown.message ? ` · ${shown.message}` : ''}
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={load}>
                <RefreshCw className="h-4 w-4" />
              </Button>
              {shown.has_report && (
                <Button variant="outline" size="sm" onClick={() => download(shown)}>
                  <Download className="h-4 w-4 mr-2" />
                  {t('result.report')}
                </Button>
              )}
            </div>
          </CardHeader>
          {shown.status === 'done' && (
            <CardContent className="space-y-4">
              <Summary run={shown} />
              {shown.kind === 'analyse' && canImport && (
                <div className="flex items-center justify-between gap-4 rounded-lg bg-muted p-4">
                  <p className="text-sm">{t('result.import_hint')}</p>
                  <Button onClick={() => setConfirmOpen(true)} disabled={submitting}>
                    <Upload className="h-4 w-4 mr-2" />
                    {t('result.import_button')}
                  </Button>
                </div>
              )}
            </CardContent>
          )}
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{t('history.title')}</CardTitle>
        </CardHeader>
        <CardContent>
          {runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('history.empty')}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('history.date')}</TableHead>
                  <TableHead>{t('history.kind')}</TableHead>
                  <TableHead>{t('history.folder')}</TableHead>
                  <TableHead>{t('history.user')}</TableHead>
                  <TableHead>{t('history.status')}</TableHead>
                  <TableHead>{t('history.result')}</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((run) => (
                  <TableRow key={run.id}>
                    <TableCell className="whitespace-nowrap">{formatDateTime(run.created_at)}</TableCell>
                    <TableCell>{t(`kind.${run.kind}`)}</TableCell>
                    <TableCell>{run.folder}</TableCell>
                    <TableCell>{run.created_by_name}</TableCell>
                    <TableCell><StatusBadge run={run} /></TableCell>
                    <TableCell className="text-sm max-w-md">
                      {run.status === 'done'
                        ? t('history.counts', {
                            invoices: run.summary?.factures?.nouvelles || 0,
                            payments: run.summary?.paiements?.factures || 0,
                            suppliers: run.summary?.fournisseurs?.nouveaux || 0,
                          })
                        : run.message || run.step}
                    </TableCell>
                    <TableCell>
                      {run.has_report && (
                        <Button variant="ghost" size="sm" onClick={() => download(run)}>
                          <Download className="h-4 w-4" />
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('confirm.title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('confirm.description', {
                folder: lastAnalysis?.folder,
                invoices: lastAnalysis?.summary?.factures?.nouvelles || 0,
                payments: lastAnalysis?.summary?.paiements?.factures || 0,
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('confirm.cancel')}</AlertDialogCancel>
            <AlertDialogAction onClick={runImport}>{t('confirm.ok')}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
