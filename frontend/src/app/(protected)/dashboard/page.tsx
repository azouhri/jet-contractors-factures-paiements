'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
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

import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus } from 'lucide-react';

/**
 * Management dashboard (administrators and managers). Every figure is computed by the
 * backend (/api/invoicing/dashboard/... and /api/invoicing/kpi/...), in XOF. Each tab loads its
 * data when it is opened.
 */
export default function DashboardPage() {
  const router = useRouter();
  const { t } = useTranslation('common');
  const { t: tk } = useTranslation('kpi');
  const { isAssistant, isTreasury } = useRole();
  const [activeTab, setActiveTab] = useState('overview');

  return (
    <div className="container mx-auto py-8">
      {(isAssistant || isTreasury) && (
        <div className="flex items-center gap-2 mb-6">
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
        </div>
      )}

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
          <OverviewInsights />
        </TabsContent>
        <TabsContent value="treasury">
          <TreasuryTab />
        </TabsContent>
        <TabsContent value="customers">
          <CustomersTab />
        </TabsContent>
        <TabsContent value="suppliers">
          <SuppliersTab />
        </TabsContent>
        <TabsContent value="sites">
          <SitesTab />
        </TabsContent>
        <TabsContent value="taxes">
          <TaxesTab />
        </TabsContent>
        <TabsContent value="results">
          <ResultsTab />
        </TabsContent>
        <TabsContent value="invoices">
          <InvoicesInsights />
        </TabsContent>
        <TabsContent value="lifecycle" className="space-y-6">
          <WorkflowSection />
          <LifecycleInsights />
        </TabsContent>
        <TabsContent value="quality">
          <DataQualityTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
