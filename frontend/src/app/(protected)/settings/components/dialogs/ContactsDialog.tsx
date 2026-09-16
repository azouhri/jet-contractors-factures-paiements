import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';

// UI Components
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Plus, MoreHorizontal, Edit, Trash2 } from 'lucide-react';
import { Loader } from '@/components/ui/loader';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

// API
import {
  suppliersApi,
  Supplier,
  SupplierContact,
} from '../../../../../lib/invoicingApi';

// Contact Form Dialog Component
interface ContactFormDialogProps {
  supplier: Supplier | null;
  contact: Partial<SupplierContact> | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  isEdit?: boolean;
}

function ContactFormDialog({
  supplier,
  contact,
  isOpen,
  onOpenChange,
  onSuccess,
  isEdit = false,
}: ContactFormDialogProps) {
  const { t } = useTranslation('suppliers');
  const { t: tSettings } = useTranslation('settings');
  const [formData, setFormData] = useState<Partial<SupplierContact>>({
    first_name: '',
    last_name: '',
    position: '',
    department: '',
    email: '',
    phone: '',
    mobile: '',
    is_primary: false,
    is_active: true,
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && isEdit && contact) {
      setFormData({
        first_name: contact.first_name || '',
        last_name: contact.last_name || '',
        position: contact.position || '',
        department: contact.department || '',
        email: contact.email || '',
        phone: contact.phone || '',
        mobile: contact.mobile || '',
        is_primary: contact.is_primary || false,
        is_active: contact.is_active || true,
      });
    } else if (isOpen && !isEdit) {
      setFormData({
        first_name: '',
        last_name: '',
        position: '',
        department: '',
        email: '',
        phone: '',
        mobile: '',
        is_primary: false,
        is_active: true,
      });
    }
  }, [isOpen, isEdit, contact]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({
      ...formData,
      [name]: value,
    });
  };

  const handleSelectChange = (name: string, value: string) => {
    if (name === 'is_primary' || name === 'is_active') {
      setFormData({
        ...formData,
        [name]: value === 'true',
      });
    } else {
      setFormData({
        ...formData,
        [name]: value,
      });
    }
  };

  const handleSubmit = async () => {
    if (!supplier) return;

    // Validate required fields
    if (!formData.first_name || !formData.last_name) {
      setError('First name and last name are required.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (isEdit && contact?.id) {
        // Include supplier field in the update request data
        const contactData = {
          ...formData,
          supplier: supplier.code, // Explicitly add the supplier reference
        };
        await suppliersApi.updateContact(
          supplier.code,
          contact.id,
          contactData
        );
        toast.success(t('messages.contact_updated'));
      } else {
        // Include supplier field in the request data
        const contactData = {
          ...formData,
          supplier: supplier.code, // Explicitly add the supplier reference
        };
        await suppliersApi.createContact(supplier.code, contactData);
        toast.success(t('messages.contact_created'));
      }
      onOpenChange(false);
      onSuccess();
    } catch (error) {
      console.error('Error saving contact:', error);
      // Show more specific error if available
      if ((error as any)?.errorDetails) {
        const details = (error as any).errorDetails;
        let errorMessage = t('messages.contact_save_error') + ' ';

        // Format validation errors from the API
        Object.entries(details).forEach(([key, value]) => {
          if (Array.isArray(value)) {
            errorMessage += `${key}: ${value.join(', ')}. `;
          }
        });

        setError(errorMessage);
      } else {
        setError(t('messages.contact_save_error'));
      }
      toast.error(t('messages.contact_save_error'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? t('contact.edit_title') : t('contact.add_title')}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? t('contact.edit_description')
              : t('contact.add_description')}{' '}
            {supplier?.legal_name}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-4">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-md mb-4">
              {error}
            </div>
          )}

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="first_name">{t('contact.first_name')} *</Label>
              <Input
                id="first_name"
                name="first_name"
                value={formData.first_name}
                onChange={handleInputChange}
                placeholder={t('contact.first_name_placeholder')}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="last_name">{t('contact.last_name')} *</Label>
              <Input
                id="last_name"
                name="last_name"
                value={formData.last_name}
                onChange={handleInputChange}
                placeholder={t('contact.last_name_placeholder')}
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="position">{t('contact.position')}</Label>
              <Input
                id="position"
                name="position"
                value={formData.position}
                onChange={handleInputChange}
                placeholder={t('contact.position_placeholder')}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="department">{t('contact.department')}</Label>
              <Input
                id="department"
                name="department"
                value={formData.department}
                onChange={handleInputChange}
                placeholder={t('contact.department_placeholder')}
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">{t('contact.email')}</Label>
            <Input
              id="email"
              name="email"
              type="email"
              value={formData.email}
              onChange={handleInputChange}
              placeholder={t('contact.email_placeholder')}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="phone">{t('contact.phone')}</Label>
              <Input
                id="phone"
                name="phone"
                value={formData.phone}
                onChange={handleInputChange}
                placeholder={t('contact.phone_placeholder')}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="mobile">{t('contact.mobile')}</Label>
              <Input
                id="mobile"
                name="mobile"
                value={formData.mobile}
                onChange={handleInputChange}
                placeholder={t('contact.mobile_placeholder')}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="is_primary">{t('contact.is_primary')}</Label>
              <Select
                value={formData.is_primary ? 'true' : 'false'}
                onValueChange={(value) =>
                  handleSelectChange('is_primary', value)
                }>
                <SelectTrigger>
                  <SelectValue placeholder={t('contact.select')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">
                    {tSettings('common.yes')}
                  </SelectItem>
                  <SelectItem value="false">
                    {tSettings('common.no')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="is_active">{t('contact.is_active')}</Label>
              <Select
                value={formData.is_active ? 'true' : 'false'}
                onValueChange={(value) =>
                  handleSelectChange('is_active', value)
                }>
                <SelectTrigger>
                  <SelectValue placeholder={t('contact.select')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="true">
                    {tSettings('common.active')}
                  </SelectItem>
                  <SelectItem value="false">
                    {tSettings('common.inactive')}
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}>
            {tSettings('common.cancel')}
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={isSubmitting}>
            {isSubmitting
              ? tSettings('common.saving')
              : isEdit
              ? tSettings('common.save_changes')
              : tSettings('common.create')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Delete Contact Dialog
interface DeleteContactDialogProps {
  supplier: Supplier | null;
  contact: SupplierContact | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

function DeleteContactDialog({
  supplier,
  contact,
  isOpen,
  onOpenChange,
  onSuccess,
}: DeleteContactDialogProps) {
  const { t } = useTranslation('suppliers');
  const { t: tSettings } = useTranslation('settings');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!supplier || !contact) return;

    setIsDeleting(true);
    try {
      await suppliersApi.deleteContact(supplier.code, contact.id);
      toast.success(t('messages.contact_deleted'));
      onOpenChange(false);
      onSuccess();
    } catch (error) {
      console.error('Error deleting contact:', error);
      toast.error(t('messages.contact_delete_error'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {t('contact.confirm_delete_title')}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {t('contact.confirm_delete_description', {
              name: `${contact?.first_name} ${contact?.last_name}`,
            })}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isDeleting}>
            {tSettings('common.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={handleDelete}
            disabled={isDeleting}>
            {isDeleting
              ? tSettings('common.deleting')
              : tSettings('common.delete')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

// Manage Contacts Dialog
interface ManageContactsDialogProps {
  supplier: Supplier | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onAddContact?: () => void;
}

export function ManageContactsDialog({
  supplier,
  isOpen,
  onOpenChange,
}: ManageContactsDialogProps) {
  const { t } = useTranslation('suppliers');
  const { t: tSettings } = useTranslation('settings');
  const [supplierContacts, setSupplierContacts] = useState<SupplierContact[]>(
    []
  );
  const [loadingContacts, setLoadingContacts] = useState<boolean>(false);

  // Dialog states
  const [contactFormOpen, setContactFormOpen] = useState(false);
  const [contactEditOpen, setContactEditOpen] = useState(false);
  const [contactDeleteOpen, setContactDeleteOpen] = useState(false);
  const [selectedContact, setSelectedContact] =
    useState<SupplierContact | null>(null);

  // Fetch supplier contacts when dialog opens
  useEffect(() => {
    if (isOpen && supplier) {
      fetchSupplierContacts();
    }
  }, [isOpen, supplier]);

  // Fetch supplier contacts
  const fetchSupplierContacts = async () => {
    if (!supplier) return;

    setLoadingContacts(true);
    try {
      const data = await suppliersApi.getContacts(supplier.code);
      setSupplierContacts(data);
    } catch (error) {
      toast.error(t('messages.contact_load_error'));
      console.error('Error loading supplier contacts:', error);
    } finally {
      setLoadingContacts(false);
    }
  };

  const handleAddContact = () => {
    setSelectedContact(null);
    setContactFormOpen(true);
  };

  const handleEditContact = (contact: SupplierContact) => {
    setSelectedContact(contact);
    setContactEditOpen(true);
  };

  const handleDeleteContact = (contact: SupplierContact) => {
    setSelectedContact(contact);
    setContactDeleteOpen(true);
  };

  return (
    <>
      <Dialog
        open={isOpen}
        onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[600px] w-full">
          <DialogHeader>
            <DialogTitle>{t('contact.manage_title')}</DialogTitle>
            <DialogDescription>
              {t('contact.manage_description')} {supplier?.legal_name}
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-end mt-2 mb-4">
            <Button
              size="sm"
              onClick={handleAddContact}>
              <Plus className="h-4 w-4 mr-1" />
              {t('contact.add')}
            </Button>
          </div>

          {loadingContacts ? (
            <div className="flex justify-center py-4">
              <Loader />
            </div>
          ) : supplierContacts.length > 0 ? (
            <Table className="w-full">
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[30%]">{t('contact.name')}</TableHead>
                  <TableHead className="w-[20%]">
                    {t('contact.position')}
                  </TableHead>
                  <TableHead className="w-[30%]">
                    {t('contact.email')}
                  </TableHead>
                  <TableHead className="w-[15%]">
                    {t('contact.phone')}
                  </TableHead>
                  <TableHead className="w-[5%] text-right">
                    {tSettings('common.actions')}
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {supplierContacts.map((contact) => (
                  <TableRow key={contact.id}>
                    <TableCell className="font-medium">
                      {contact.first_name} {contact.last_name}
                    </TableCell>
                    <TableCell>{contact.position || '-'}</TableCell>
                    <TableCell>{contact.email || '-'}</TableCell>
                    <TableCell>{contact.phone || '-'}</TableCell>
                    <TableCell className="text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            className="h-8 w-8 p-0">
                            <span className="sr-only">
                              {tSettings('common.open_menu')}
                            </span>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onClick={() => handleEditContact(contact)}>
                            <Edit className="mr-2 h-4 w-4" />
                            {tSettings('common.edit')}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() => handleDeleteContact(contact)}>
                            <Trash2 className="mr-2 h-4 w-4" />
                            {tSettings('common.delete')}
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <div className="text-center py-6">
              <p className="mb-4">{t('contact.no_contacts')}</p>
              <Button onClick={handleAddContact}>
                <Plus className="h-4 w-4 mr-2" />
                {t('contact.add')}
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Contact Dialog */}
      <ContactFormDialog
        supplier={supplier}
        contact={null}
        isOpen={contactFormOpen}
        onOpenChange={setContactFormOpen}
        onSuccess={fetchSupplierContacts}
        isEdit={false}
      />

      {/* Edit Contact Dialog */}
      <ContactFormDialog
        supplier={supplier}
        contact={selectedContact}
        isOpen={contactEditOpen}
        onOpenChange={setContactEditOpen}
        onSuccess={fetchSupplierContacts}
        isEdit={true}
      />

      {/* Delete Contact Dialog */}
      <DeleteContactDialog
        supplier={supplier}
        contact={selectedContact}
        isOpen={contactDeleteOpen}
        onOpenChange={setContactDeleteOpen}
        onSuccess={fetchSupplierContacts}
      />
    </>
  );
}
