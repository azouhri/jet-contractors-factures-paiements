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

  // Use browser's Intl.NumberFormat for consistent formatting
  const formatter = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: options.decimals ?? 2,
    maximumFractionDigits: options.decimals ?? 2,
  });

  const formattedAmount = formatter.format(numAmount);

  // Add currency symbol if provided
  if (options.currencySymbol) {
    return `${options.currencySymbol} ${formattedAmount}`;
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
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}
