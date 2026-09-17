import { readableSpaces } from '@/lib/utils';
export interface Currency {
  code: string; // ISO 4217 currency code (e.g., XOF, USD)
  name: string; // Currency name
  symbol: string; // Currency symbol
  decimal_places: number; // Number of decimal places
  active: boolean; // Whether currency is active

  // Exchange rate information
  isBaseCurrency: boolean; // Whether this is the base currency
  exchangeRate?: number; // Current exchange rate to the base currency
  exchangeRateDate?: Date; // Date of the exchange rate

  // Formatting
  symbolPosition: 'before' | 'after'; // Symbol position relative to amount
  thousandsSeparator: string; // Character for thousands separator
  decimalSeparator: string; // Character for decimal separator

  // Additional information
  country?: string; // Primary country using this currency
  displayName?: string; // Display name (e.g., "US Dollar ($)")
}

// Mock currencies data
export const currencies: Currency[] = [
  {
    code: 'XOF',
    name: 'CFA Franc BCEAO',
    symbol: 'FCFA',
    decimal_places: 0,
    active: true,
    isBaseCurrency: true,
    symbolPosition: 'after',
    thousandsSeparator: ' ',
    decimalSeparator: ',',
    country: 'Benin',
    displayName: 'CFA Franc (FCFA)',
  },
  {
    code: 'USD',
    name: 'US Dollar',
    symbol: '$',
    decimal_places: 2,
    active: true,
    isBaseCurrency: false,
    exchangeRate: 610.35,
    exchangeRateDate: new Date('2024-05-15'),
    symbolPosition: 'before',
    thousandsSeparator: ',',
    decimalSeparator: '.',
    country: 'United States',
    displayName: 'US Dollar ($)',
  },
  {
    code: 'EUR',
    name: 'Euro',
    symbol: '€',
    decimal_places: 2,
    active: true,
    isBaseCurrency: false,
    exchangeRate: 655.957,
    exchangeRateDate: new Date('2024-05-15'),
    symbolPosition: 'after',
    thousandsSeparator: ' ',
    decimalSeparator: ',',
    country: 'European Union',
    displayName: 'Euro (€)',
  },
  {
    code: 'CNY',
    name: 'Chinese Yuan',
    symbol: '¥',
    decimal_places: 2,
    active: true,
    isBaseCurrency: false,
    exchangeRate: 84.25,
    exchangeRateDate: new Date('2024-05-15'),
    symbolPosition: 'before',
    thousandsSeparator: ',',
    decimalSeparator: '.',
    country: 'China',
    displayName: 'Chinese Yuan (¥)',
  },
  {
    code: 'TRY',
    name: 'Turkish Lira',
    symbol: '₺',
    decimal_places: 2,
    active: true,
    isBaseCurrency: false,
    exchangeRate: 18.75,
    exchangeRateDate: new Date('2024-05-15'),
    symbolPosition: 'before',
    thousandsSeparator: '.',
    decimalSeparator: ',',
    country: 'Turkey',
    displayName: 'Turkish Lira (₺)',
  },
];

// Export functions
export const getCurrencies = () => currencies;

export const getActiveCurrencies = () =>
  currencies.filter((currency) => currency.active);

export const getCurrencyByCode = (code: string) =>
  currencies.find((currency) => currency.code === code);

export const getBaseCurrency = () =>
  currencies.find((currency) => currency.isBaseCurrency);

// Format amount according to currency format
export const formatCurrencyAmount = (amount: number, currencyCode: string) => {
  const currency = getCurrencyByCode(currencyCode);

  if (!currency) {
    return amount.toString();
  }

  const options: Intl.NumberFormatOptions = {
    minimumFractionDigits: currency.decimal_places,
    maximumFractionDigits: currency.decimal_places,
  };

  const formatted = readableSpaces(
    amount.toLocaleString(currency.country === 'United States' ? 'en-US' : 'fr-FR', options)
  );

  if (currency.symbolPosition === 'before') {
    return `${currency.symbol}${formatted}`;
  } else {
    return `${formatted} ${currency.symbol}`;
  }
};
