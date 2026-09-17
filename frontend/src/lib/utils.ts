import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { fr, enUS } from 'date-fns/locale';
import type { Locale } from 'date-fns';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Current UI language ('fr' by default, as persisted by i18next). */
export function appLanguage(): 'fr' | 'en' {
  try {
    const lng = typeof window !== 'undefined' ? localStorage.getItem('i18nextLng') : null;
    if (lng && lng.toLowerCase().startsWith('en')) return 'en';
  } catch {
    /* localStorage unavailable */
  }
  return 'fr';
}

/** BCP-47 locale for Intl.* formatters. */
export function appLocale(): string {
  return appLanguage() === 'en' ? 'en-GB' : 'fr-FR';
}

/** date-fns locale matching the UI language. */
export function dateFnsLocale(): Locale {
  return appLanguage() === 'en' ? enUS : fr;
}

/** Thousands separator: normal no-break space instead of the narrow one (almost invisible in Lato). */
export const readableSpaces = (text: string): string => text.replace(/\u202f/g, '\u00a0');

/** Number in the UI language, e.g. 2 821 216 289 (French) or 2,821,216,289 (English). */
export function localNumber(value: number | string | null | undefined, options?: Intl.NumberFormatOptions): string {
  const n = typeof value === 'string' ? parseFloat(value) : Number(value ?? 0);
  return readableSpaces(new Intl.NumberFormat(appLocale(), options).format(Number.isFinite(n) ? n : 0));
}

/** Short numeric date (dd/MM/yyyy). Returns the input unchanged when it is not a date. */
export function formatDate(dateString: string | Date | null | undefined): string {
  if (!dateString) return '';
  const date = dateString instanceof Date ? dateString : new Date(dateString);
  if (isNaN(date.getTime())) return String(dateString);
  return new Intl.DateTimeFormat(appLocale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);
}

/** Date + time in the UI locale. */
export function formatDateTime(dateString: string | Date | null | undefined): string {
  if (!dateString) return '';
  const date = dateString instanceof Date ? dateString : new Date(dateString);
  if (isNaN(date.getTime())) return String(dateString);
  return new Intl.DateTimeFormat(appLocale(), {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/**
 * Generate a UUID v4 compatible string
 * For production use, consider a more robust library like uuid
 */
export function uuid(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Formats a monetary amount with proper thousand separators and decimal places
 * @param amount - The amount to format
 * @param options - Formatting options
 * @returns Formatted amount string with currency symbol if provided
 */
export function formatAmount(
  amount: number | string | null | undefined,
  options: {
    currency?: string;
    currencySymbol?: string;
    decimals?: number;
    showZero?: boolean;
  } = {}
): string {
  if (amount === null || amount === undefined) {
    return options.showZero ? '0.00' : '';
  }

  const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;

  if (isNaN(numAmount)) {
    return options.showZero ? '0.00' : '';
  }

  // CFA francs have no cents in practice: show whole amounts unless asked otherwise
  const unit = (options.currency || options.currencySymbol || '').toUpperCase();
  const defaultDecimals = unit === 'XOF' || unit === 'FCFA' ? 0 : 2;
  const formatter = new Intl.NumberFormat(appLocale(), {
    minimumFractionDigits: options.decimals ?? defaultDecimals,
    maximumFractionDigits: options.decimals ?? defaultDecimals,
  });

  const formattedAmount = readableSpaces(formatter.format(numAmount));

  // Add currency symbol if provided (after the amount in French: 17 284 338 FCFA)
  if (options.currencySymbol) {
    return appLanguage() === 'fr'
      ? `${formattedAmount} ${options.currencySymbol}`
      : `${options.currencySymbol} ${formattedAmount}`;
  }

  // Add currency code if provided and no symbol
  if (options.currency && !options.currencySymbol) {
    return `${formattedAmount} ${options.currency}`;
  }

  return formattedAmount;
}

/**
 * Format a number with thousands separators
 */
export function formatNumber(value: number): string {
  return localNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
