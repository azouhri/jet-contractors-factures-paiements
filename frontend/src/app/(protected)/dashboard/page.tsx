'use client';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import axios from 'axios';
import { useTranslation } from 'react-i18next';

import { useRole } from '../../../hooks/useRole';

import OverviewInsights from './insights/components/OverviewInsights';
import InvoicesInsights from './insights/components/InvoicesInsights';
import LifecycleInsights from './insights/components/LifecycleInsights';
import TreasuryTab from './insights/components/kpi/TreasuryTab';
import CustomersTab from './insights/components/kpi/CustomersTab';
import SuppliersTab from './insights/components/kpi/SuppliersTab';
import SitesTab from './insights/components/kpi/SitesTab';
import TaxesTab from './insights/components/kpi/TaxesTab';
import ResultsTab from './insights/components/kpi/ResultsTab';
import DataQualityTab from './insights/components/kpi/DataQualityTab';
import WorkflowSection from './insights/components/kpi/WorkflowSection';

import { ALL_YEARS } from '@/components/dashboard/kpi/common';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { API_BASE } from '@/lib/config';
import { CalendarDays, Plus } from 'lucide-react';

const YEAR_STORAGE_KEY = 'dashboard-year';

/**
 * Management dashboard (administrators and managers). Every figure is computed by the
 * backend (/api/invoicing/dashboard/... and /api/invoicing/kpi/...), in XOF. Each tab loads its
 * data when it is opened, for the year chosen at the top (or all years).
 */
export default function DashboardPage() {
  const router = useRouter();
  const { t } = useTranslation('common');
  const { t: tk } = useTranslation('kpi');
  const { isAssistant, isTreasury } = useRole();
  const [activeTab, setActiveTab] = useState('overview');
  const [year, setYear] = useState<string>(ALL_YEARS);
  const [years, setYears] = useState<number[]>([]);
  const [latestFolderYear, setLatestFolderYear] = useState<number | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(YEAR_STORAGE_KEY);
      if (saved) setYear(saved);
    } catch {
      // storage unavailable: keep all years
    }
    axios
      .get(`${API_BASE}/api/invoicing/kpi/annees/`, { withCredentials: true })
      .then((response) => {
        setYears(response.data.years || []);
        setLatestFolderYear((response.data.folderYears || [])[0] ?? null);
      })
      .catch(() => undefined);
  }, []);

  // a remembered year that no longer exists falls back to all years
  useEffect(() => {
    if (years.length && year !== ALL_YEARS && !years.includes(Number(year))) setYear(ALL_YEARS);
  }, [years, year]);

  const changeYear = (value: string) => {
    setYear(value);
    try {
      localStorage.setItem(YEAR_STORAGE_KEY, value);
    } catch {
      // not remembered
    }
  };

  // the cash forecast starts today: shown for all years and for the most recent year only
  const showForecast = year === ALL_YEARS || Number(year) === latestFolderYear;

  return (
    <div className="container mx-auto py-8">
      <div className="flex flex-wrap items-center gap-2 mb-6">
        {isAssistant && (
          <Button onClick={() => router.push('/invoices/new')}>
            <Plus className="h-4 w-4 mr-2" />
            {t('create')} {t('invoice')}
          </Button>
        )}
        {isTreasury && (
          <Button onClick={() => router.push('/payments/new')}>
            <Plus className="h-4 w-4 mr-2" />
            {t('create_payment_batch')}
          </Button>
        )}
        <div className="ml-auto flex items-center gap-2">
          <CalendarDays className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm text-muted-foreground">{tk('filter.label')}</span>
          <Select value={year} onValueChange={changeYear}>
            <SelectTrigger className="w-44" aria-label={tk('filter.label')}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_YEARS}>{tk('filter.all')}</SelectItem>
              {years.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="mb-6 flex-wrap h-auto">
          <TabsTrigger value="overview">{t('dashboard')}</TabsTrigger>
          <TabsTrigger value="treasury">{tk('tabs.treasury')}</TabsTrigger>
          <TabsTrigger value="customers">{tk('tabs.customers')}</TabsTrigger>
          <TabsTrigger value="suppliers">{tk('tabs.suppliers')}</TabsTrigger>
          <TabsTrigger value="sites">{tk('tabs.sites')}</TabsTrigger>
          <TabsTrigger value="taxes">{tk('tabs.taxes')}</TabsTrigger>
          <TabsTrigger value="results">{tk('tabs.results')}</TabsTrigger>
          <TabsTrigger value="invoices">{t('invoices')}</TabsTrigger>
          <TabsTrigger value="lifecycle">{t('lifecycle')}</TabsTrigger>
          <TabsTrigger value="quality">{tk('tabs.quality')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <OverviewInsights year={year} />
        </TabsContent>
        <TabsContent value="treasury">
          <TreasuryTab year={year} showForecast={showForecast} />
        </TabsContent>
        <TabsContent value="customers">
          <CustomersTab year={year} />
        </TabsContent>
        <TabsContent value="suppliers">
          <SuppliersTab year={year} />
        </TabsContent>
        <TabsContent value="sites">
          <SitesTab year={year} />
        </TabsContent>
        <TabsContent value="taxes">
          <TaxesTab year={year} />
        </TabsContent>
        <TabsContent value="results">
          <ResultsTab year={year} />
        </TabsContent>
        <TabsContent value="invoices">
          <InvoicesInsights year={year} />
        </TabsContent>
        <TabsContent value="lifecycle" className="space-y-6">
          <WorkflowSection year={year} />
          <LifecycleInsights year={year} />
        </TabsContent>
        <TabsContent value="quality">
          <DataQualityTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
