'use client';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Mermaid from '@/components/ui/mermaid';
import HypersoftGuide from './HypersoftGuide';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card';
import { Loader2, Search, FileText, CreditCard, Wallet } from 'lucide-react';
import { Input } from '@/components/ui/input';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

// Define the Guide component
export default function Guide() {
  const { t } = useTranslation('common');
  const { t: th } = useTranslation('guide-hypersoft');
  const [loading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<string>('quickstart');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Mermaid diagram definitions
  const invoiceFlow = `
    graph LR
      A[Brouillon] -->|Validation| B[Validée]
      B -->|Approbation| C[Approuvée]
      C -->|Comptabilisation| D[Dette comptabilisée]
      C -->|Paiement partiel| E[Partiellement payée]
      E -->|Paiement restant| F[Entièrement payée]
      D -->|Paiement| F
      F -->|Comptabilisation| G[Paiement comptabilisé]
      
      classDef default fill:#f9f9f9,stroke:#333,stroke-width:1px;
      classDef active fill:#dbeafe,stroke:#2563eb,stroke-width:2px;
      classDef done fill:#dcfce7,stroke:#16a34a,stroke-width:1px;
      
      class A,B,C,D,E,F,G default;
  `;

  const paymentFlow = `
    graph LR
      A[En attente] -->|Validation| B[Validé]
      B -->|Envoi| C[Envoyé]
      C -->|Traitement bancaire| D[En traitement]
      D -->|Confirmation| E[Payé]
      E -->|Comptabilisation| F[Comptabilisé]
      
      classDef default fill:#f9f9f9,stroke:#333,stroke-width:1px;
      classDef active fill:#dbeafe,stroke:#2563eb,stroke-width:2px;
      classDef done fill:#dcfce7,stroke:#16a34a,stroke-width:1px;
      
      class A,B,C,D,E,F default;
  `;

  const advanceFlow = `
    graph LR
      A[Brouillon] -->|Validation| B[Validée]
      B -->|Approbation| C[Approuvée]
      C -->|Comptabilisation| D[Comptabilisée]
      D -->|Utilisation partielle| E[Appliquée]
      E -->|Utilisation complète| F[Soldée]
      D -->|Utilisation complète| F
      
      classDef default fill:#f9f9f9,stroke:#333,stroke-width:1px;
      classDef active fill:#dbeafe,stroke:#2563eb,stroke-width:2px;
      classDef done fill:#dcfce7,stroke:#16a34a,stroke-width:1px;
      
      class A,B,C,D,E,F default;
  `;

  // Quick action guides
  const quickActionGuides = [
    {
      title: t('guide.quick_invoice_create'),
      icon: FileText,
      steps: [
        t('guide.quick_invoice_step1'),
        t('guide.quick_invoice_step2'),
        t('guide.quick_invoice_step3'),
        t('guide.quick_invoice_step4'),
      ],
    },
    {
      title: t('guide.quick_payment_create'),
      icon: CreditCard,
      steps: [
        t('guide.quick_payment_step1'),
        t('guide.quick_payment_step2'),
        t('guide.quick_payment_step3'),
        t('guide.quick_payment_step4'),
      ],
    },
    {
      title: t('guide.quick_advance_create'),
      icon: Wallet,
      steps: [
        t('guide.quick_advance_step1'),
        t('guide.quick_advance_step2'),
        t('guide.quick_advance_step3'),
        t('guide.quick_advance_step4'),
      ],
    },
  ];

  // FAQ items
  const faqItems = [
    {
      question: t('guide.faq_question1'),
      answer: t('guide.faq_answer1'),
    },
    {
      question: t('guide.faq_question2'),
      answer: t('guide.faq_answer2'),
    },
    {
      question: t('guide.faq_question3'),
      answer: t('guide.faq_answer3'),
    },
    {
      question: t('guide.faq_question4'),
      answer: t('guide.faq_answer4'),
    },
    {
      question: t('guide.faq_question5'),
      answer: t('guide.faq_answer5'),
    },
  ];

  // Metric explanations with formulas
  const metrics = [
    {
      title: t('guide.total_outstanding'),
      description: t('guide.total_outstanding_desc'),
      formula: t('guide.total_outstanding_formula'),
    },
    {
      title: t('guide.monthly_invoiced'),
      description: t('guide.monthly_invoiced_desc'),
      formula: t('guide.monthly_invoiced_formula'),
    },
    {
      title: t('guide.monthly_paid'),
      description: t('guide.monthly_paid_desc'),
      formula: t('guide.monthly_paid_formula'),
    },
    {
      title: t('guide.overdue_invoice_percent'),
      description: t('guide.overdue_invoice_percent_desc'),
      formula: t('guide.overdue_invoice_percent_formula'),
    },
    {
      title: t('guide.advance_utilization'),
      description: t('guide.advance_utilization_desc'),
      formula: t('guide.advance_utilization_formula'),
    },
  ];

  return (
    <div className="container mx-auto py-6">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex gap-3 w-full md:w-auto">
            <div className="relative w-full md:w-64">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder={t('guide.search_placeholder')}
                className="pl-8 w-full"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>
          </div>
        </div>

        <Tabs
          value={activeTab}
          onValueChange={setActiveTab}
          className="w-full">
          <TabsList className="mb-6 flex-wrap h-auto">
            <TabsTrigger value="quickstart">
              {t('guide.quickstart')}
            </TabsTrigger>
            <TabsTrigger value="workflows">{t('guide.workflows')}</TabsTrigger>
            <TabsTrigger value="stats">{t('guide.statistics')}</TabsTrigger>
            <TabsTrigger value="hypersoft">{th('tab')}</TabsTrigger>
            <TabsTrigger value="faq">{t('guide.faq')}</TabsTrigger>
          </TabsList>

          <TabsContent value="quickstart">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {quickActionGuides.map((guide, index) => (
                <Card
                  key={index}
                  className="overflow-hidden">
                  <CardHeader className="bg-muted/50 pb-4">
                    <div className="flex items-center gap-2">
                      <guide.icon className="h-5 w-5 text-primary" />
                      <CardTitle className="text-lg">{guide.title}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent className="pt-6">
                    <ol className="space-y-3 list-decimal list-inside">
                      {guide.steps.map((step, stepIndex) => (
                        <li
                          key={stepIndex}
                          className="text-sm">
                          {step}
                        </li>
                      ))}
                    </ol>
                  </CardContent>
                </Card>
              ))}
            </div>

            <div className="mt-8">
              <h2 className="text-2xl font-semibold mb-4">
                {t('guide.key_concepts')}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card>
                  <CardHeader>
                    <CardTitle>{t('guide.invoice_concept_title')}</CardTitle>
                    <CardDescription>
                      {t('guide.invoice_concept_desc')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="list-disc list-inside space-y-2">
                      <li>{t('guide.invoice_concept_point1')}</li>
                      <li>{t('guide.invoice_concept_point2')}</li>
                      <li>{t('guide.invoice_concept_point3')}</li>
                    </ul>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('guide.payment_concept_title')}</CardTitle>
                    <CardDescription>
                      {t('guide.payment_concept_desc')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="list-disc list-inside space-y-2">
                      <li>{t('guide.payment_concept_point1')}</li>
                      <li>{t('guide.payment_concept_point2')}</li>
                      <li>{t('guide.payment_concept_point3')}</li>
                    </ul>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('guide.advance_concept_title')}</CardTitle>
                    <CardDescription>
                      {t('guide.advance_concept_desc')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="list-disc list-inside space-y-2">
                      <li>{t('guide.advance_concept_point1')}</li>
                      <li>{t('guide.advance_concept_point2')}</li>
                      <li>{t('guide.advance_concept_point3')}</li>
                    </ul>
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle>{t('guide.dashboard_concept_title')}</CardTitle>
                    <CardDescription>
                      {t('guide.dashboard_concept_desc')}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ul className="list-disc list-inside space-y-2">
                      <li>{t('guide.dashboard_concept_point1')}</li>
                      <li>{t('guide.dashboard_concept_point2')}</li>
                      <li>{t('guide.dashboard_concept_point3')}</li>
                    </ul>
                  </CardContent>
                </Card>
              </div>
            </div>
          </TabsContent>

          <TabsContent value="workflows">
            <div className="space-y-8">
              <Card>
                <CardHeader>
                  <CardTitle>{t('guide.invoice_workflow')}</CardTitle>
                  <CardDescription>
                    {t('guide.invoice_workflow_desc')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="p-4 bg-card border rounded-md mb-4">
                    <Mermaid chart={invoiceFlow} />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.draft')}
                      </h4>
                      <p className="text-sm">{t('guide.invoice_draft_desc')}</p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.validated')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.invoice_validated_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.approved')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.invoice_approved_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.liability_posted')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.invoice_posted_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.paid_partial')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.invoice_partial_paid_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.paid_full')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.invoice_fully_paid_desc')}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t('guide.payment_workflow')}</CardTitle>
                  <CardDescription>
                    {t('guide.payment_workflow_desc')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="p-4 bg-card border rounded-md mb-4">
                    <Mermaid chart={paymentFlow} />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.pending')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.payment_pending_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.validated')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.payment_validated_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.sent')}
                      </h4>
                      <p className="text-sm">{t('guide.payment_sent_desc')}</p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.processing')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.payment_processing_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.paid')}
                      </h4>
                      <p className="text-sm">{t('guide.payment_paid_desc')}</p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.posted')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.payment_posted_desc')}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>{t('guide.advance_workflow')}</CardTitle>
                  <CardDescription>
                    {t('guide.advance_workflow_desc')}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="p-4 bg-card border rounded-md mb-4">
                    <Mermaid chart={advanceFlow} />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.draft')}
                      </h4>
                      <p className="text-sm">{t('guide.advance_draft_desc')}</p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.validated')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.advance_validated_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.approved')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.advance_approved_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.posted')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.advance_posted_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.applied')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.advance_applied_desc')}
                      </p>
                    </div>
                    <div className="p-4 bg-muted/30 rounded-md">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('statuses.cleared')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.advance_cleared_desc')}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="stats">
            <Card>
              <CardHeader>
                <CardTitle>{t('guide.dashboard_metrics')}</CardTitle>
                <CardDescription>
                  {t('guide.metrics_explanation')}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-6">
                  {metrics.map((metric, index) => (
                    <div
                      key={index}
                      className="border rounded-md p-4">
                      <h3 className="text-lg font-semibold mb-2">
                        {metric.title}
                      </h3>
                      <p className="text-sm mb-3">{metric.description}</p>
                      <div className="bg-primary/5 p-3 rounded-md border border-primary/20 font-mono text-sm">
                        {metric.formula}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="mt-8">
                  <h3 className="text-lg font-semibold mb-4">
                    {t('guide.charts_explanation')}
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="border rounded-md p-4">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('guide.status_distribution')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.status_distribution_desc')}
                      </p>
                    </div>
                    <div className="border rounded-md p-4">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('guide.currency_distribution')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.currency_distribution_desc')}
                      </p>
                    </div>
                    <div className="border rounded-md p-4">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('guide.monthly_trends')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.monthly_trends_desc')}
                      </p>
                    </div>
                    <div className="border rounded-md p-4">
                      <h4 className="font-semibold text-sm mb-2">
                        {t('guide.supplier_analysis')}
                      </h4>
                      <p className="text-sm">
                        {t('guide.supplier_analysis_desc')}
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="hypersoft">
            <HypersoftGuide />
          </TabsContent>

          <TabsContent value="faq">
            <Card>
              <CardHeader>
                <CardTitle>{t('guide.faq_title')}</CardTitle>
                <CardDescription>{t('guide.faq_description')}</CardDescription>
              </CardHeader>
              <CardContent>
                <Accordion
                  type="single"
                  collapsible
                  className="w-full">
                  {faqItems.map((item, index) => (
                    <AccordionItem
                      key={index}
                      value={`faq-${index}`}>
                      <AccordionTrigger className="text-left">
                        {item.question}
                      </AccordionTrigger>
                      <AccordionContent>
                        <p className="text-sm">{item.answer}</p>
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {loading && (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        )}
      </div>
    </div>
  );
}
