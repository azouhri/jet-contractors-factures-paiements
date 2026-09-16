'use client';

import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import resourcesToBackend from 'i18next-resources-to-backend';
import LanguageDetector from 'i18next-browser-languagedetector';

// Initialize i18next for client-side
i18next
  .use(initReactI18next)
  .use(LanguageDetector)
  .use(
    resourcesToBackend(
      (language: string, namespace: string) =>
        import(`../../public/locales/${language}/${namespace}.json`)
    )
  )
  .init({
    fallbackLng: 'fr',
    defaultNS: 'common',
    ns: [
      'common',
      'login',
      'sidebar',
      'topbar',
      'users',
      'settings',
      'currencies',
      'articles',
      'suppliers',
      'companies',
      'gl-accounts',
      'vat-rates',
      'payments',
      'advances',
    ],
    supportedLngs: ['fr', 'en'],
    detection: {
      // French unless the user picked English with the language button
      order: ['localStorage'],
      caches: ['localStorage'],
    },
    interpolation: {
      escapeValue: false, // React already escapes values
    },
    react: {
      useSuspense: false, // Avoid issues during development
    },
  });

export default i18next;
