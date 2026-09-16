export interface VATRate {
  id: string;
  code: string;
  name: string;
  description?: string;
  rate: number; // Percentage value (e.g., 18 for 18%)

  // Accounting configuration
  glAccount: string; // GL account for VAT collection (usually a liability account)

  // Status and metadata
  isActive: boolean;
  country?: string; // For multi-country setups
  applicableForSales: boolean; // Whether this VAT applies to sales
  applicableForPurchases: boolean; // Whether this VAT applies to purchases
  isDefault?: boolean; // Whether this is the default VAT rate

  // Special handling
  isReduced?: boolean; // Reduced rate
  isExempt?: boolean; // Exempt from VAT
  isZeroRated?: boolean; // Zero-rated VAT

  // Optional tracking fields
  effectiveDate?: Date;
  expiryDate?: Date;
  createdAt?: Date;
  updatedAt?: Date;
}

// Example VAT rates for Benin (OHADA)
export const vatRates: VATRate[] = [
  {
    id: '1',
    code: 'TVA-18',
    name: 'TVA Standard',
    description:
      'Taux normal de TVA applicable à la plupart des biens et services',
    rate: 18, // 18% standard rate in Benin
    glAccount: '445100', // VAT collected account
    isActive: true,
    country: 'Benin',
    applicableForSales: true,
    applicableForPurchases: true,
    isDefault: true,
    createdAt: new Date(),
  },
  {
    id: '2',
    code: 'TVA-0',
    name: 'TVA 0%',
    description: 'Produits et services exonérés de TVA',
    rate: 0,
    glAccount: '445500', // VAT exemptions account
    isActive: true,
    country: 'Benin',
    applicableForSales: true,
    applicableForPurchases: true,
    isExempt: true,
    createdAt: new Date(),
  },
  {
    id: '3',
    code: 'TVA-EXP',
    name: 'Exportation',
    description: 'TVA pour les exportations (0%)',
    rate: 0,
    glAccount: '445700', // VAT for exports account
    isActive: true,
    country: 'Benin',
    applicableForSales: true,
    applicableForPurchases: false,
    isZeroRated: true,
    createdAt: new Date(),
  },
  {
    id: '4',
    code: 'TVA-INTR',
    name: 'TVA Intracommunautaire',
    description: 'TVA sur les transactions intracommunautaires (UEMOA)',
    rate: 0,
    glAccount: '445800', // Intracommunity VAT account
    isActive: true,
    country: 'Benin',
    applicableForSales: true,
    applicableForPurchases: true,
    isZeroRated: true,
    createdAt: new Date(),
  },
  {
    id: '5',
    code: 'TVA-NDED',
    name: 'TVA Non Déductible',
    description: 'TVA non déductible (certaines dépenses spécifiques)',
    rate: 18,
    glAccount: '445900', // Non-deductible VAT account
    isActive: true,
    country: 'Benin',
    applicableForSales: false,
    applicableForPurchases: true,
    createdAt: new Date(),
  },
];

// Export functions
export const getVATRates = () => vatRates;

export const getActiveVATRates = () => vatRates.filter((rate) => rate.isActive);

export const getSalesVATRates = () =>
  vatRates.filter((rate) => rate.isActive && rate.applicableForSales);

export const getPurchaseVATRates = () =>
  vatRates.filter((rate) => rate.isActive && rate.applicableForPurchases);

export const getVATRateById = (id: string) =>
  vatRates.find((rate) => rate.id === id);

export const getVATRateByCode = (code: string) =>
  vatRates.find((rate) => rate.code === code);

export const getDefaultVATRate = () =>
  vatRates.find((rate) => rate.isDefault) || vatRates[0];

export const getExemptVATRate = () =>
  vatRates.find((rate) => rate.isExempt) || getVATRateByCode('TVA-0');

export const getZeroRatedVATRate = () =>
  vatRates.find((rate) => rate.isZeroRated) || getVATRateByCode('TVA-EXP');

// Utility function to format VAT rate for display
export const formatVATRate = (rate: VATRate) => `${rate.name} (${rate.rate}%)`;

// Utility function to calculate VAT amount
export const calculateVAT = (amount: number, vatRate: VATRate | string) => {
  const rate =
    typeof vatRate === 'string'
      ? getVATRateByCode(vatRate) || getDefaultVATRate()
      : vatRate;

  return (amount * rate.rate) / 100;
};

// Utility function to calculate amount including VAT
export const calculateTotalWithVAT = (
  amount: number,
  vatRate: VATRate | string
) => {
  const vatAmount = calculateVAT(amount, vatRate);
  return amount + vatAmount;
};

// Utility function to calculate base amount from total (including VAT)
export const calculateBaseFromTotal = (
  total: number,
  vatRate: VATRate | string
) => {
  const rate =
    typeof vatRate === 'string'
      ? getVATRateByCode(vatRate) || getDefaultVATRate()
      : vatRate;

  return total / (1 + rate.rate / 100);
};
