export interface SupplierBankAccount {
  id: string; // Unique identifier for the bank account
  supplierCode: string; // Reference to Supplier.code
  isDefault: boolean; // Whether this is the default account for this supplier

  // Account details
  accountName: string; // Name on the account
  accountNumber: string; // Account number
  bankName: string; // Name of the bank
  branch?: string; // Bank branch
  currency: string; // Account currency

  // Banking codes
  swiftCode?: string; // SWIFT/BIC code
  iban?: string; // International Bank Account Number
  routingNumber?: string; // ABA routing number (US) or equivalent

  // Bank location
  bankAddress?: {
    // Bank address
    street: string;
    city: string;
    country: string;
    postalCode?: string;
  };

  // Status
  isActive: boolean; // Whether the account is active/usable

  // Additional information
  notes?: string; // Additional notes
  createdAt: Date; // When the account was added
  updatedAt?: Date; // When the account was last updated
}

// Example supplier bank account data
export const supplierBankAccounts: SupplierBankAccount[] = [
  {
    id: 'SBA0001',
    supplierCode: 'SUP0001',
    isDefault: true,
    accountName: 'Benin Office Supplies SARL',
    accountNumber: 'BJ87654321',
    bankName: 'Ecobank Benin',
    branch: 'Cotonou Centre',
    currency: 'XOF',
    swiftCode: 'ECOCBJBJ',
    bankAddress: {
      street: '05 Avenue du Commerce',
      city: 'Cotonou',
      country: 'Benin',
      postalCode: '01 BP 5678',
    },
    isActive: true,
    notes: 'Compte principal pour les paiements',
    createdAt: new Date('2023-01-15'),
  },
  {
    id: 'SBA0002',
    supplierCode: 'SUP0001',
    isDefault: false,
    accountName: 'Benin Office Supplies SARL',
    accountNumber: 'US98765432112345',
    bankName: 'Bank of America',
    branch: 'International Division',
    currency: 'USD',
    swiftCode: 'BOFAUS3N',
    routingNumber: '026009593',
    bankAddress: {
      street: '100 N Tryon St',
      city: 'Charlotte',
      country: 'United States',
      postalCode: 'NC 28255',
    },
    isActive: true,
    notes: 'Compte USD pour les imports internationaux',
    createdAt: new Date('2023-06-10'),
  },
  {
    id: 'SBA0003',
    supplierCode: 'SUP0002',
    isDefault: true,
    accountName: 'Tech Hardware Imports Ltd',
    accountNumber: 'GB29NWBK60161331926819',
    bankName: 'NatWest Bank',
    branch: 'London Main',
    currency: 'USD',
    swiftCode: 'NWBKGB2L',
    iban: 'GB29NWBK60161331926819',
    bankAddress: {
      street: '280 Bishopsgate',
      city: 'London',
      country: 'United Kingdom',
      postalCode: 'EC2M 4RB',
    },
    isActive: true,
    createdAt: new Date('2023-02-15'),
  },
];

// Export functions
export const getSupplierBankAccounts = () => supplierBankAccounts;

export const getSupplierBankAccountById = (id: string) =>
  supplierBankAccounts.find((account) => account.id === id);

export const getSupplierBankAccountsBySupplier = (supplierCode: string) =>
  supplierBankAccounts.filter(
    (account) => account.supplierCode === supplierCode
  );

export const getDefaultSupplierBankAccount = (supplierCode: string) =>
  supplierBankAccounts.find(
    (account) => account.supplierCode === supplierCode && account.isDefault
  );
