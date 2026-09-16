export interface Company {
  id: string;
  name: string;
  legalName: string;
  registrationNumber: string; // Tax identification or business registration number
  vatNumber: string;
  address: {
    street: string;
    city: string;
    postalCode: string;
    country: string;
    region?: string; // Optional region/state/province
  };
  // Removed embedded contact info - now using CompanyContact model
  defaultBankAccount: string; // Reference to CompanyBankAccount.code
  fiscalYear: {
    startMonth: number; // 1-12 (January-December)
    startDay: number; // 1-31
  };
  logo?: string; // URL or path to logo image
  defaultCurrency: string; // Default currency code (e.g., XOF)

  // Additional organization info
  industry?: string; // Industry/sector
  size?: string; // Company size (small, medium, large)
  yearFounded?: number; // Year the company was founded
}

// Mock company data
export const companyInfo: Company = {
  id: 'COMP001',
  name: 'JEC CONTROL',
  legalName: 'JEC CONTROL SARL',
  registrationNumber: 'RCCM-BJ-COTONOU-2023-12345',
  vatNumber: 'VAT12345BJ',
  address: {
    street: '123 Avenue du Commerce',
    city: 'Cotonou',
    postalCode: '01 BP 1234',
    country: 'Benin',
    region: 'Littoral',
  },
  // Contact information moved to CompanyContact model
  defaultBankAccount: '512000', // Reference to 'Compte bancaire principal'
  fiscalYear: {
    startMonth: 1, // January
    startDay: 1, // 1st day of the month
  },
  defaultCurrency: 'XOF',
  industry: 'Business Services',
  size: 'Medium',
  yearFounded: 2020,
};

// Export functions
export const getCompanyInfo = () => companyInfo;
