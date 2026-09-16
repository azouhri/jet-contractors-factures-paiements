'use client';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';

// Custom hooks
import { useRole, withRoleGuard } from '@/hooks/useRole';

// UI Components
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

import { CurrenciesTab } from './components/CurrenciesTab';
import { ArticlesTab } from './components/ArticlesTab';
import { SuppliersTab } from './components/SuppliersTab';
import { GLAccountsTab } from './components/GLAccountsTab';
import { CompaniesTab } from './components/CompaniesTab';
import { VATRatesTab } from './components/VATRatesTab';

// Icons
import {
  Coins,
  Building,
  FileText,
  Database,
  Briefcase,
  Percent,
} from 'lucide-react';

function SettingsPage() {
  const router = useRouter();
  const { isAdmin, isLoading, isAuthenticated, roles } = useRole();
  const { t } = useTranslation('settings');

  // State for tabs
  const [activeTab, setActiveTab] = useState<string>('currencies');

  // Handle URL parameters for tab selection
  useEffect(() => {
    // Get the tab from the URL query parameters
    const params = new URLSearchParams(window.location.search);
    const tabParam = params.get('tab');

    // Set active tab if valid tab parameter is provided
    if (
      tabParam &&
      [
        'currencies',
        'articles',
        'suppliers',
        'companies',
        'gl-accounts',
        'vat-rates',
      ].includes(tabParam)
    ) {
      setActiveTab(tabParam);
    }
  }, []);

  // Update URL when tab changes
  useEffect(() => {
    // Custom event listener for tab changes triggered from child components
    const handleTabChange = (e: Event) => {
      const customEvent = e as CustomEvent;
      if (customEvent.detail) {
        setActiveTab(customEvent.detail);
      }
    };

    document.addEventListener('settings:changeTab', handleTabChange);

    return () => {
      document.removeEventListener('settings:changeTab', handleTabChange);
    };
  }, []);

  // Update URL when activeTab changes
  useEffect(() => {
    const url = new URL(window.location.href);
    url.searchParams.set('tab', activeTab);
    window.history.replaceState({}, '', url.toString());
  }, [activeTab]);

  return (
    <div className="container mx-auto py-8">
      <Card className="mb-8">
        <CardHeader>
          <CardTitle>{t('title')}</CardTitle>
          <CardDescription>{t('description')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs
            value={activeTab}
            onValueChange={setActiveTab}>
            <TabsList className="mb-4">
              <TabsTrigger value="currencies">
                <Coins className="h-4 w-4 mr-2" />
                {t('tabs.currencies')}
              </TabsTrigger>
              <TabsTrigger value="articles">
                <FileText className="h-4 w-4 mr-2" />
                {t('tabs.articles')}
              </TabsTrigger>
              <TabsTrigger value="suppliers">
                <Building className="h-4 w-4 mr-2" />
                {t('tabs.suppliers')}
              </TabsTrigger>
              <TabsTrigger value="companies">
                <Briefcase className="h-4 w-4 mr-2" />
                {t('tabs.companies')}
              </TabsTrigger>
              <TabsTrigger value="gl-accounts">
                <Database className="h-4 w-4 mr-2" />
                {t('tabs.gl_accounts')}
              </TabsTrigger>
              <TabsTrigger value="vat-rates">
                <Percent className="h-4 w-4 mr-2" />
                {t('tabs.vat_rates')}
              </TabsTrigger>
            </TabsList>

            {/* Currencies Tab */}
            <TabsContent value="currencies">
              <CurrenciesTab />
            </TabsContent>

            {/* Articles Tab */}
            <TabsContent value="articles">
              <ArticlesTab />
            </TabsContent>

            {/* Suppliers Tab */}
            <TabsContent value="suppliers">
              <SuppliersTab />
            </TabsContent>

            {/* Companies Tab */}
            <TabsContent value="companies">
              <CompaniesTab />
            </TabsContent>

            {/* GL Accounts Tab */}
            <TabsContent value="gl-accounts">
              <GLAccountsTab />
            </TabsContent>

            {/* VAT Rates Tab */}
            <TabsContent value="vat-rates">
              <VATRatesTab />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

// Export with admin-only role guard
export default withRoleGuard(SettingsPage, ['admin']);
