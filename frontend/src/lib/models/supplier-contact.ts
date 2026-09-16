export interface SupplierContact {
  id: string; // Unique identifier
  supplierCode: string; // Reference to Supplier.code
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

  // Communication preferences
  preferredLanguage?: string; // Preferred language for communication
  preferredContactMethod?: 'email' | 'phone' | 'mobile'; // Preferred method of contact

  // Additional info
  isActive: boolean; // Whether the contact is active
  notes?: string; // Additional notes
  createdAt: Date; // When the contact was added
  updatedAt?: Date; // When the contact was last updated
}

// Example supplier contact data
export const supplierContacts: SupplierContact[] = [
  {
    id: 'SCT0001',
    supplierCode: 'SUP0001',
    isPrimary: true,
    firstName: 'Kofi',
    lastName: 'Mensah',
    position: 'Sales Manager',
    department: 'Sales',
    email: 'kofi@bos.com',
    phone: '+229 21 23 45 67',
    mobile: '+229 97 12 34 56',
    preferredLanguage: 'French',
    preferredContactMethod: 'email',
    isActive: true,
    createdAt: new Date('2023-01-15'),
  },
  {
    id: 'SCT0002',
    supplierCode: 'SUP0001',
    isPrimary: false,
    firstName: 'Ama',
    lastName: 'Diallo',
    position: 'Accounts Receivable',
    department: 'Finance',
    email: 'ama@bos.com',
    phone: '+229 21 23 45 68',
    preferredLanguage: 'French',
    preferredContactMethod: 'phone',
    isActive: true,
    createdAt: new Date('2023-01-15'),
  },
  {
    id: 'SCT0003',
    supplierCode: 'SUP0002',
    isPrimary: true,
    firstName: 'Sarah',
    lastName: 'Johnson',
    position: 'Export Manager',
    department: 'International Sales',
    email: 'sarah@techhardware.com',
    phone: '+44 20 7123 4567',
    mobile: '+44 7700 900123',
    preferredLanguage: 'English',
    preferredContactMethod: 'email',
    isActive: true,
    createdAt: new Date('2023-02-10'),
  },
  {
    id: 'SCT0004',
    supplierCode: 'SUP0002',
    isPrimary: false,
    firstName: 'James',
    lastName: 'Williams',
    position: 'Technical Support',
    department: 'Customer Service',
    email: 'james@techhardware.com',
    phone: '+44 20 7123 4568',
    preferredLanguage: 'English',
    preferredContactMethod: 'email',
    isActive: true,
    createdAt: new Date('2023-02-15'),
  },
];

// Export functions
export const getSupplierContacts = () => supplierContacts;

export const getSupplierContactById = (id: string) =>
  supplierContacts.find((contact) => contact.id === id);

export const getSupplierContactsBySupplier = (supplierCode: string) =>
  supplierContacts.filter((contact) => contact.supplierCode === supplierCode);

export const getPrimarySupplierContact = (supplierCode: string) =>
  supplierContacts.find(
    (contact) => contact.supplierCode === supplierCode && contact.isPrimary
  );
