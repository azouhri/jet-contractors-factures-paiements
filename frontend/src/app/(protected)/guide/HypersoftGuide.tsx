'use client';

import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowRight, CreditCard, Download, Upload } from 'lucide-react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const FLOW = ['entry', 'approval', 'post', 'hypersoft', 'sync'] as const;

function List({ items, ordered = false }: { items: string[]; ordered?: boolean }) {
  const Tag = ordered ? 'ol' : 'ul';
  return (
    <Tag className={`space-y-2 text-sm ${ordered ? 'list-decimal' : 'list-disc'} pl-5`}>
      {items.map((item, index) => (
        <li key={index}>{item}</li>
      ))}
    </Tag>
  );
}

function Section({ title, items, ordered }: { title: string; items: string[]; ordered?: boolean }) {
  return (
    <div className="space-y-2">
      <h4 className="font-semibold text-sm">{title}</h4>
      <List items={items} ordered={ordered} />
    </div>
  );
}

/** Guide tab: exporting entries to Hypersoft, payments, and the Hypersoft import page. */
export default function HypersoftGuide() {
  const { t } = useTranslation('guide-hypersoft');
  const list = (key: string) => {
    const value = t(key, { returnObjects: true });
    return Array.isArray(value) ? (value as string[]) : [];
  };

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground max-w-4xl">{t('intro')}</p>

      <Card>
        <CardHeader>
          <CardTitle>{t('flow_title')}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-2">
            {FLOW.map((step, index) => (
              <div key={step} className="flex items-center gap-2">
                <span className="rounded-md border bg-muted/40 px-3 py-2 text-sm font-medium">
                  {index + 1}. {t(`flow.${step}`)}
                </span>
                {index < FLOW.length - 1 && <ArrowRight className="h-4 w-4 text-muted-foreground" />}
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-brand" />
            <CardTitle>{t('export.title')}</CardTitle>
          </div>
          <CardDescription>{t('export.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <Section title={t('export.when_title')} items={list('export.when')} />
            <Section title={t('export.where_title')} items={list('export.where')} />
            <Section title={t('export.format_title')} items={list('export.format')} />
            <Section title={t('export.import_title')} items={list('export.import_steps')} ordered />
          </div>
          <Alert>
            <AlertTriangle className="h-4 w-4" />
            <AlertDescription>{t('export.test_warning')}</AlertDescription>
          </Alert>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <CreditCard className="h-5 w-5 text-brand" />
            <CardTitle>{t('payments.title')}</CardTitle>
          </div>
        </CardHeader>
        <CardContent>
          <List items={list('payments.points')} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Download className="h-5 w-5 text-brand" />
            <CardTitle>{t('sync.title')}</CardTitle>
          </div>
          <CardDescription>{t('sync.description')}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <List items={list('sync.steps')} ordered />
          <div className="grid gap-6 md:grid-cols-2">
            <Section title={t('sync.what_title')} items={list('sync.what')} />
            <Section title={t('sync.tips_title')} items={list('sync.tips')} />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
