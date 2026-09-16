export interface Article {
  code: string; // Unique article code (primary key)
  name: string; // Article name/description
  shortName?: string; // Short name or abbreviation
  category?: string; // Product/service category
  type: 'product' | 'service' | 'asset'; // Type of article

  // Accounting information
  accounting: {
    defaultGL: string; // Default GL account for this article
    defaultVAT: number; // Default VAT rate in percentage
    vatExempt?: boolean; // Whether exempt from VAT
    vatExemptReason?: string; // Reason for VAT exemption if applicable
  };

  // Pricing information
  pricing: {
    purchasePrice?: number; // Standard purchase price
    sellingPrice?: number; // Standard selling price
    currency: string; // Currency for prices
    unitOfMeasure: string; // Unit of measure (e.g., each, kg, hour)
  };

  // Inventory tracking (for products)
  inventory?: {
    trackInventory: boolean; // Whether to track inventory
    currentStock?: number; // Current stock quantity
    minStock?: number; // Minimum stock level
    maxStock?: number; // Maximum stock level
    reorderPoint?: number; // Point at which to reorder
  };

  // Status information
  isActive: boolean; // Whether article is active
  notes?: string; // Additional notes
  createdAt: Date; // When the article was added
  updatedAt?: Date; // When the article was last updated
}

// Example data based on OHADA accounts
export const articles: Article[] = [
  {
    code: 'ART001',
    name: 'Ordinateur portable standard',
    shortName: 'PC Standard',
    category: 'Équipement Informatique',
    type: 'product',
    accounting: {
      defaultGL: '606000',
      defaultVAT: 18,
    },
    pricing: {
      purchasePrice: 450000,
      sellingPrice: 550000,
      currency: 'XOF',
      unitOfMeasure: 'each',
    },
    inventory: {
      trackInventory: true,
      currentStock: 15,
      minStock: 5,
      reorderPoint: 7,
    },
    isActive: true,
    createdAt: new Date('2023-01-01'),
  },
  {
    code: 'ART002',
    name: 'Imprimante laser',
    category: 'Équipement Informatique',
    type: 'product',
    accounting: {
      defaultGL: '606000',
      defaultVAT: 18,
    },
    pricing: {
      purchasePrice: 175000,
      sellingPrice: 225000,
      currency: 'XOF',
      unitOfMeasure: 'each',
    },
    inventory: {
      trackInventory: true,
      currentStock: 8,
      minStock: 3,
      reorderPoint: 5,
    },
    isActive: true,
    createdAt: new Date('2023-01-01'),
  },
  {
    code: 'ART004',
    name: 'Service de maintenance informatique',
    category: 'Services IT',
    type: 'service',
    accounting: {
      defaultGL: '603000',
      defaultVAT: 18,
    },
    pricing: {
      purchasePrice: 75000,
      currency: 'XOF',
      unitOfMeasure: 'hour',
    },
    isActive: true,
    createdAt: new Date('2023-01-01'),
  },
  {
    code: 'ART016',
    name: 'Formation professionnelle',
    category: 'Services Professionnels',
    type: 'service',
    accounting: {
      defaultGL: '604500',
      defaultVAT: 0,
      vatExempt: true,
      vatExemptReason: 'Services éducatifs exonérés',
    },
    pricing: {
      purchasePrice: 250000,
      currency: 'XOF',
      unitOfMeasure: 'day',
    },
    isActive: true,
    createdAt: new Date('2023-01-01'),
  },
];

// Export functions
export const getArticles = () => articles;

export const getArticleByCode = (code: string) =>
  articles.find((article) => article.code === code);
