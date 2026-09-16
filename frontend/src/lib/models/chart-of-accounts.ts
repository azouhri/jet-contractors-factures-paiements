export interface GLAccount {
  code: string; // Account code (e.g., 601000)
  name: string; // Account name
  description?: string; // Detailed description
  type: string; // Account type (asset, liability, expense, revenue, equity)

  // Classification information
  class: string; // Account class (1-9)
  subclass?: string; // Subclass within the class

  // Settings
  isActive: boolean; // Whether the account is active
  allowPosting: boolean; // Whether direct posting is allowed

  // Parent-child relationship
  parentAccount?: string; // Parent account code (if this is a sub-account)
  level: number; // Account level in hierarchy (1=main, 2=sub, 3=detail)
}

// OHADA Chart of Accounts (Plan comptable SYSCOHADA)
// Based on the official OHADA document
export const chartOfAccounts: GLAccount[] = [
  // CLASS 1 - COMPTES DE RESSOURCES DURABLES (CAPITAL ACCOUNTS)
  {
    code: '10',
    name: 'Capital',
    type: 'equity',
    class: '1',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '101',
    name: 'Capital social',
    type: 'equity',
    class: '1',
    subclass: '10',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '10',
  },
  {
    code: '1011',
    name: 'Capital souscrit, non appelé',
    type: 'equity',
    class: '1',
    subclass: '10',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '101',
  },
  {
    code: '1012',
    name: 'Capital souscrit, appelé, non versé',
    type: 'equity',
    class: '1',
    subclass: '10',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '101',
  },
  {
    code: '1013',
    name: 'Capital souscrit, appelé, versé, non amorti',
    type: 'equity',
    class: '1',
    subclass: '10',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '101',
  },

  // CLASS 4 - COMPTES DE TIERS (THIRD-PARTY ACCOUNTS)
  {
    code: '40',
    name: 'Fournisseurs et comptes rattachés',
    type: 'liability',
    class: '4',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '401',
    name: 'Fournisseurs, dettes en compte',
    type: 'liability',
    class: '4',
    subclass: '40',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '40',
  },
  {
    code: '4011',
    name: 'Fournisseurs',
    type: 'liability',
    class: '4',
    subclass: '40',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '401',
  },
  {
    code: '4012',
    name: 'Fournisseurs Groupe',
    type: 'liability',
    class: '4',
    subclass: '40',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '401',
  },
  {
    code: '4013',
    name: 'Fournisseurs sous-traitants',
    type: 'liability',
    class: '4',
    subclass: '40',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '401',
  },
  {
    code: '409',
    name: 'Fournisseurs débiteurs',
    type: 'asset',
    class: '4',
    subclass: '40',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '40',
  },
  {
    code: '4091',
    name: 'Fournisseurs avances et acomptes versés',
    type: 'asset',
    class: '4',
    subclass: '40',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '409',
  },

  // CLIENT ACCOUNTS
  {
    code: '41',
    name: 'Clients et comptes rattachés',
    type: 'asset',
    class: '4',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '411',
    name: 'Clients',
    type: 'asset',
    class: '4',
    subclass: '41',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '41',
  },
  {
    code: '4111',
    name: 'Clients',
    type: 'asset',
    class: '4',
    subclass: '41',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '411',
  },
  {
    code: '419',
    name: 'Clients créditeurs',
    type: 'liability',
    class: '4',
    subclass: '41',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '41',
  },
  {
    code: '4191',
    name: 'Clients, avances et acomptes reçus',
    type: 'liability',
    class: '4',
    subclass: '41',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '419',
  },

  // BANK ACCOUNTS (CLASS 5)
  {
    code: '52',
    name: 'Banques',
    type: 'asset',
    class: '5',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '521',
    name: 'Banques locales',
    type: 'asset',
    class: '5',
    subclass: '52',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '52',
  },
  {
    code: '5211',
    name: 'Banque X',
    description: 'Compte bancaire principal en XOF',
    type: 'asset',
    class: '5',
    subclass: '52',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '521',
  },
  {
    code: '5212',
    name: 'Banque Y',
    description: 'Compte bancaire secondaire',
    type: 'asset',
    class: '5',
    subclass: '52',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '521',
  },
  {
    code: '57',
    name: 'Caisse',
    type: 'asset',
    class: '5',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '571',
    name: 'Caisse siège social',
    type: 'asset',
    class: '5',
    subclass: '57',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '57',
  },
  {
    code: '5711',
    name: 'Caisse siège social en unités monétaires légales',
    type: 'asset',
    class: '5',
    subclass: '57',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '571',
  },

  // CLASS 6 - EXPENSE ACCOUNTS
  {
    code: '60',
    name: 'Achats et variations de stocks',
    type: 'expense',
    class: '6',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '601',
    name: 'Achats de marchandises',
    type: 'expense',
    class: '6',
    subclass: '60',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '60',
  },
  {
    code: '6011',
    name: 'Achats de marchandises dans la Région',
    type: 'expense',
    class: '6',
    subclass: '60',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '601',
  },
  {
    code: '6012',
    name: 'Achats de marchandises hors Région',
    type: 'expense',
    class: '6',
    subclass: '60',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '601',
  },
  {
    code: '602',
    name: 'Achats de matières premières et fournitures liées',
    type: 'expense',
    class: '6',
    subclass: '60',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '60',
  },
  {
    code: '6021',
    name: 'Achats de matières premières dans la Région',
    type: 'expense',
    class: '6',
    subclass: '60',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '602',
  },
  {
    code: '604',
    name: 'Achats stockés de matières et fournitures consommables',
    type: 'expense',
    class: '6',
    subclass: '60',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '60',
  },
  {
    code: '6041',
    name: 'Matières consommables',
    type: 'expense',
    class: '6',
    subclass: '60',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '604',
  },
  {
    code: '6047',
    name: 'Fournitures de bureau',
    type: 'expense',
    class: '6',
    subclass: '60',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '604',
  },
  {
    code: '61',
    name: 'Transports',
    type: 'expense',
    class: '6',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '611',
    name: 'Transports sur achats',
    type: 'expense',
    class: '6',
    subclass: '61',
    isActive: true,
    allowPosting: true,
    level: 2,
    parentAccount: '61',
  },
  {
    code: '612',
    name: 'Transports sur ventes',
    type: 'expense',
    class: '6',
    subclass: '61',
    isActive: true,
    allowPosting: true,
    level: 2,
    parentAccount: '61',
  },
  {
    code: '62',
    name: 'Services extérieurs A',
    type: 'expense',
    class: '6',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '621',
    name: 'Sous-traitance générale',
    type: 'expense',
    class: '6',
    subclass: '62',
    isActive: true,
    allowPosting: true,
    level: 2,
    parentAccount: '62',
  },
  {
    code: '622',
    name: 'Locations et charges locatives',
    type: 'expense',
    class: '6',
    subclass: '62',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '62',
  },
  {
    code: '6221',
    name: 'Locations de terrains',
    type: 'expense',
    class: '6',
    subclass: '62',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '622',
  },
  {
    code: '6222',
    name: 'Locations de bâtiments',
    type: 'expense',
    class: '6',
    subclass: '62',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '622',
  },

  // CLASS 7 - REVENUE ACCOUNTS
  {
    code: '70',
    name: 'Ventes',
    type: 'revenue',
    class: '7',
    isActive: true,
    allowPosting: false,
    level: 1,
  },
  {
    code: '701',
    name: 'Ventes de marchandises',
    type: 'revenue',
    class: '7',
    subclass: '70',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '70',
  },
  {
    code: '7011',
    name: 'Ventes de marchandises dans la Région',
    type: 'revenue',
    class: '7',
    subclass: '70',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '701',
  },
  {
    code: '7012',
    name: 'Ventes de marchandises hors Région',
    type: 'revenue',
    class: '7',
    subclass: '70',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '701',
  },
  {
    code: '706',
    name: 'Services vendus',
    type: 'revenue',
    class: '7',
    subclass: '70',
    isActive: true,
    allowPosting: false,
    level: 2,
    parentAccount: '70',
  },
  {
    code: '7061',
    name: 'Services vendus dans la Région',
    type: 'revenue',
    class: '7',
    subclass: '70',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '706',
  },
  {
    code: '7062',
    name: 'Services vendus hors Région',
    type: 'revenue',
    class: '7',
    subclass: '70',
    isActive: true,
    allowPosting: true,
    level: 3,
    parentAccount: '706',
  },
];

// Export functions
export const getGLAccounts = () => chartOfAccounts;

export const getGLAccountsByClass = (classNumber: string) =>
  chartOfAccounts.filter((account) => account.class === classNumber);

export const getGLAccountsByType = (type: string) =>
  chartOfAccounts.filter((account) => account.type === type);

export const getExpenseAccounts = async () => {
  try {
    // Import the API client
    const { glAccountsApi } = await import('../invoicingApi');
    // Use the API endpoint instead of client-side filtering
    return await glAccountsApi.getExpenseAccounts();
  } catch (error) {
    console.warn(
      'Error fetching expense accounts from API, using client-side filtering:',
      error
    );
    // Fallback to client-side filtering
    return chartOfAccounts.filter(
      (account) => account.class === '6' && account.allowPosting
    );
  }
};

export const getRevenueAccounts = () =>
  chartOfAccounts.filter(
    (account) => account.class === '7' && account.allowPosting
  );

export const getBankAccounts = () =>
  chartOfAccounts.filter(
    (account) => account.code.startsWith('52') && account.level === 3
  );

export const getCashAccounts = () =>
  chartOfAccounts.filter(
    (account) => account.code.startsWith('57') && account.level === 3
  );

export const getSupplierAccounts = () =>
  chartOfAccounts.filter(
    (account) => account.code.startsWith('401') && account.level === 3
  );

export const getClientAccounts = () =>
  chartOfAccounts.filter(
    (account) => account.code.startsWith('411') && account.level === 3
  );

export const getGLAccountByCode = (code: string) =>
  chartOfAccounts.find((account) => account.code === code);

// Get subaccounts (child accounts) of a particular account
export const getSubaccounts = (parentCode: string) =>
  chartOfAccounts.filter((account) => account.parentAccount === parentCode);
