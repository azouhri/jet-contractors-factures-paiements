export interface Supplier {
  code: string; // Unique supplier code (primary key)
  legalName: string; // Legal business name
  tradeName?: string; // Trading name (if different from legal name)
  vatNumber: string; // VAT/tax identification number
  registrationNumber?: string; // Business registration number

  // Address information
  address: {
    street: string;
    city: string;
    postalCode: string;
    country: string;
    region?: string; // State/province/region
  };

  // Contact information moved to SupplierContact model

  // Financial information
  financial: {
    currency: string; // Default currency for this supplier
    defaultGL: string; // Default general ledger account
    paymentTerms: number; // Payment terms in days (e.g., 30, 45, 60)
    creditLimit?: number; // Maximum credit amount
  };

  // Status and categorization
  category?: string; // Supplier category/type
  industry?: string; // Industry/sector
  isActive: boolean; // Whether supplier is active
  notes?: string; // Additional notes
  website?: string; // Company website
  createdAt: Date; // When the supplier was added
  updatedAt?: Date; // When the supplier record was last updated
}

// Example of suppliers data based on OHADA
export const suppliers: Supplier[] = [
  {
    code: 'SUP0001',
    legalName: 'Benin Office Supplies SARL',
    tradeName: 'BOS',
    vatNumber: 'BJ1234567890',
    registrationNumber: 'RCCM-BJ-COT-2020-10001',
    address: {
      street: '15 Rue du Commerce',
      city: 'Cotonou',
      postalCode: '01 BP 2345',
      country: 'Benin',
      region: 'Littoral',
    },
    // Contact information moved to SupplierContact model
    financial: {
      currency: 'XOF',
      defaultGL: '601000',
      paymentTerms: 30,
      creditLimit: 5000000,
    },
    category: 'Office Supplies',
    industry: 'Retail',
    isActive: true,
    website: 'www.bos.com',
    createdAt: new Date('2023-01-15'),
  },
  {
    code: 'SUP0002',
    legalName: 'Tech Hardware Imports Ltd',
    vatNumber: 'GB123456789',
    address: {
      street: '32 Innovation Way',
      city: 'London',
      postalCode: 'EC1A 1BB',
      country: 'United Kingdom',
    },
    // Contact information moved to SupplierContact model
    financial: {
      currency: 'USD',
      defaultGL: '602000',
      paymentTerms: 45,
    },
    category: 'IT Equipment',
    industry: 'Technology',
    isActive: true,
    website: 'www.techhardware.com',
    createdAt: new Date('2023-02-10'),
  },
];

// Export functions to work with suppliers
export const getSuppliersData = () => suppliers;

export const getSupplierByCode = (code: string) =>
  suppliers.find((supplier) => supplier.code === code);
