export interface CompanyBankAccount {
  code: string; // GL account code (e.g., 512000)
  name: string; // Account name
  accountNumber: string; // Bank account number
  bankName: string; // Name of the bank
  branch?: string; // Bank branch
  currency: string; // Account currency

  // Bank details
  bankDetails: {
    swiftCode?: string; // SWIFT/BIC code
    iban?: string; // IBAN number
    routingNumber?: string; // ABA/routing number
    bankAddress?: {
      // Bank address details
      street: string;
      city: string;
      country: string;
      postalCode?: string;
    };
  };

  // Account settings
  isDefaultAccount: boolean; // Whether this is the default account
  isActive: boolean; // Whether the account is active
  accountType: 'checking' | 'savings' | 'investment' | 'other'; // Type of account

  // Contact and access information
  contactPerson?: string; // Bank relationship manager
  contactPhone?: string; // Contact phone number
  onlineBanking?: {
    // Online banking information
    url: string;
    username?: string; // For reference only
  };

  // Additional information
  notes?: string; // Additional notes
  openingDate: Date; // Account opening date
  openingBalance: number; // Initial account balance
  lastReconciled?: Date; // Last reconciliation date
}

// Example company bank account data based on OHADA chart of accounts
export const companyBankAccounts: CompanyBankAccount[] = [
  {
    code: '512000',
    name: 'Compte bancaire principal',
    accountNumber: 'BJ123456789012',
    bankName: 'Banque Africaine de Développement',
    branch: 'Cotonou Centre',
    currency: 'XOF',
    bankDetails: {
      swiftCode: 'AFDBBJXX',
      bankAddress: {
        street: '01 Avenue des Banques',
        city: 'Cotonou',
        country: 'Benin',
        postalCode: '01 BP 3456',
      },
    },
    isDefaultAccount: true,
    isActive: true,
    accountType: 'checking',
    contactPerson: 'Amadou Diallo',
    contactPhone: '+229 21 45 67 89',
    onlineBanking: {
      url: 'https://ebanking.afdb.com',
    },
    notes: 'Compte principal pour les paiements fournisseurs',
    openingDate: new Date('2023-01-01'),
    openingBalance: 5000000,
    lastReconciled: new Date('2024-03-15'),
  },
  {
    code: '512100',
    name: 'Compte bancaire USD',
    accountNumber: 'BJ98765432100',
    bankName: 'Ecobank Benin',
    branch: 'Cotonou Business District',
    currency: 'USD',
    bankDetails: {
      swiftCode: 'ECOCBJBJ',
      bankAddress: {
        street: '02 Rue des Finances',
        city: 'Cotonou',
        country: 'Benin',
        postalCode: '01 BP 4567',
      },
    },
    isDefaultAccount: false,
    isActive: true,
    accountType: 'checking',
    openingDate: new Date('2023-02-15'),
    openingBalance: 10000,
  },
];

// Export functions
export const getCompanyBankAccounts = () => companyBankAccounts;

export const getCompanyBankAccountByCode = (code: string) =>
  companyBankAccounts.find((account) => account.code === code);

export const getDefaultCompanyBankAccount = () =>
  companyBankAccounts.find((account) => account.isDefaultAccount);
