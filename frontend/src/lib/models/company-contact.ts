export interface CompanyContact {
  id: string; // Unique identifier
  companyId: string; // Reference to Company.id
  isPrimary: boolean; // Whether this is the primary contact

  // Personal information
  firstName: string; // First name
  lastName: string; // Last name
  position: string; // Job title/position
  department?: string; // Department

  // Contact information
  email: string; // Email address
  phone: string; // Office phone
  mobile?: string; // Mobile phone

  // Additional info
  isActive: boolean; // Whether the contact is active
  notes?: string; // Additional notes
  createdAt: Date; // When the contact was added
  updatedAt?: Date; // When the contact was last updated
}

// Example company contact data
export const companyContacts: CompanyContact[] = [
  {
    id: 'CCT0001',
    companyId: 'COMP001',
    isPrimary: true,
    firstName: 'Jean',
    lastName: 'Kouassi',
    position: 'Directeur Général',
    department: 'Direction',
    email: 'jean.kouassi@jeccontrol.com',
    phone: '+229 21 12 34 56',
    mobile: '+229 97 12 34 56',
    isActive: true,
    createdAt: new Date('2023-01-01'),
  },
  {
    id: 'CCT0002',
    companyId: 'COMP001',
    isPrimary: false,
    firstName: 'Marie',
    lastName: 'Amoussou',
    position: 'Responsable Comptabilité',
    department: 'Finance',
    email: 'marie.amoussou@jeccontrol.com',
    phone: '+229 21 12 34 57',
    mobile: '+229 97 23 45 67',
    isActive: true,
    createdAt: new Date('2023-01-01'),
  },
  {
    id: 'CCT0003',
    companyId: 'COMP001',
    isPrimary: false,
    firstName: 'Paul',
    lastName: 'Mensah',
    position: 'Responsable Achats',
    department: 'Logistique',
    email: 'paul.mensah@jeccontrol.com',
    phone: '+229 21 12 34 58',
    mobile: '+229 97 34 56 78',
    isActive: true,
    createdAt: new Date('2023-01-15'),
  },
];

// Export functions
export const getCompanyContacts = () => companyContacts;

export const getCompanyContactById = (id: string) =>
  companyContacts.find((contact) => contact.id === id);

export const getCompanyContactsByCompany = (companyId: string) =>
  companyContacts.filter((contact) => contact.companyId === companyId);

export const getPrimaryCompanyContact = (companyId: string) =>
  companyContacts.find(
    (contact) => contact.companyId === companyId && contact.isPrimary
  );
