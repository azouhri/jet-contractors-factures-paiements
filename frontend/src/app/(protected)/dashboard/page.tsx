'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { useRole } from '../../../hooks/useRole';

import OverviewInsights from './insights/components/OverviewInsights';
import InvoicesInsights from './insights/components/InvoicesInsights';
import LifecycleInsights from './insights/components/LifecycleInsights';

import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Plus } from 'lucide-react';

/**
 * Management dashboard (administrators and managers). Every figure is computed by the
 * backend (/api/invoicing/dashboard/...), in XOF.
 */
export default function DashboardPage() {
  const router = useRouter();
  const { t } = useTranslation('common');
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
          <TabsTrigger value="invoices">{t('invoices')}</TabsTrigger>
          <TabsTrigger value="lifecycle">{t('lifecycle')}</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <OverviewInsights />
        </TabsContent>
        <TabsContent value="invoices">
          <InvoicesInsights />
        </TabsContent>
        <TabsContent value="lifecycle">
          <LifecycleInsights />
        </TabsContent>
      </Tabs>
    </div>
  );
}
