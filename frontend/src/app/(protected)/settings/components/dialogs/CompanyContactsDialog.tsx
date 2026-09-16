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
  companiesApi,
  Company,
  CompanyContact,
} from '../../../../../lib/invoicingApi';

// Contact Form Dialog Component
interface ContactFormDialogProps {
  company: Company | null;
  contact: Partial<CompanyContact> | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
  isEdit?: boolean;
}

function ContactFormDialog({
  company,
  contact,
  isOpen,
  onOpenChange,
  onSuccess,
  isEdit = false,
}: ContactFormDialogProps) {
  const { t } = useTranslation('companies');
  const { t: tSettings } = useTranslation('settings');
  const [formData, setFormData] = useState<Partial<CompanyContact>>({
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
    if (!company) return;

    // Validate required fields
    if (!formData.first_name || !formData.last_name) {
      setError('First name and last name are required.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      if (isEdit && contact?.id) {
        // Include company field in the update request data
        const contactData = {
          ...formData,
          company: company.code, // Explicitly add the company reference
        };
        await companiesApi.updateContact(company.code, contact.id, contactData);
        toast.success(t('messages.contact_updated'));
      } else {
        // Include company field in the request data
        const contactData = {
          ...formData,
          company: company.code, // Explicitly add the company reference
        };
        await companiesApi.createContact(company.code, contactData);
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
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>
          {isEdit ? t('contact.edit_title') : t('contact.add_title')}
        </DialogTitle>
        <DialogDescription>
          {isEdit
            ? t('contact.edit_description')
            : t('contact.add_description')}
        </DialogDescription>
      </DialogHeader>

      {error && (
        <div className="bg-destructive/15 text-destructive p-3 rounded-md text-sm mb-4">
          {error}
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 py-4">
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="first_name">{t('contact.first_name')} *</Label>
          <Input
            id="first_name"
            name="first_name"
            value={formData.first_name || ''}
            onChange={handleInputChange}
            placeholder={t('contact.first_name_placeholder')}
            required
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="last_name">{t('contact.last_name')} *</Label>
          <Input
            id="last_name"
            name="last_name"
            value={formData.last_name || ''}
            onChange={handleInputChange}
            placeholder={t('contact.last_name_placeholder')}
            required
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="position">{t('contact.position')}</Label>
          <Input
            id="position"
            name="position"
            value={formData.position || ''}
            onChange={handleInputChange}
            placeholder={t('contact.position_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="department">{t('contact.department')}</Label>
          <Input
            id="department"
            name="department"
            value={formData.department || ''}
            onChange={handleInputChange}
            placeholder={t('contact.department_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="email">{t('contact.email')}</Label>
          <Input
            id="email"
            name="email"
            type="email"
            value={formData.email || ''}
            onChange={handleInputChange}
            placeholder={t('contact.email_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="phone">{t('contact.phone')}</Label>
          <Input
            id="phone"
            name="phone"
            value={formData.phone || ''}
            onChange={handleInputChange}
            placeholder={t('contact.phone_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="mobile">{t('contact.mobile')}</Label>
          <Input
            id="mobile"
            name="mobile"
            value={formData.mobile || ''}
            onChange={handleInputChange}
            placeholder={t('contact.mobile_placeholder')}
          />
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="is_primary">{t('contact.is_primary')}</Label>
          <Select
            value={formData.is_primary ? 'true' : 'false'}
            onValueChange={(value) => handleSelectChange('is_primary', value)}>
            <SelectTrigger id="is_primary">
              <SelectValue placeholder={t('contact.select')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{tSettings('common.yes')}</SelectItem>
              <SelectItem value="false">{tSettings('common.no')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex flex-col space-y-1.5">
          <Label htmlFor="is_active">{tSettings('common.status')}</Label>
          <Select
            value={formData.is_active ? 'true' : 'false'}
            onValueChange={(value) => handleSelectChange('is_active', value)}>
            <SelectTrigger id="is_active">
              <SelectValue placeholder={t('contact.select_status')} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="true">{tSettings('common.active')}</SelectItem>
              <SelectItem value="false">
                {tSettings('common.inactive')}
              </SelectItem>
            </SelectContent>
          </Select>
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
          {isSubmitting ? (
            <>
              <Loader className="mr-2 h-4 w-4" />
              {isEdit
                ? tSettings('common.updating')
                : tSettings('common.creating')}
            </>
          ) : isEdit ? (
            t('contact.edit_title')
          ) : (
            t('contact.add_title')
          )}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
}

// Delete Contact Dialog Component
interface DeleteContactDialogProps {
  company: Company | null;
  contact: CompanyContact | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: () => void;
}

function DeleteContactDialog({
  company,
  contact,
  isOpen,
  onOpenChange,
  onSuccess,
}: DeleteContactDialogProps) {
  const { t } = useTranslation('companies');
  const { t: tSettings } = useTranslation('settings');
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    if (!company || !contact) return;

    setIsDeleting(true);
    try {
      await companiesApi.deleteContact(company.code, contact.id);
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
    <AlertDialogContent>
      <AlertDialogHeader>
        <AlertDialogTitle>{t('contact.confirm_delete_title')}</AlertDialogTitle>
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
          disabled={isDeleting}
          className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
          {isDeleting ? (
            <>
              <Loader className="mr-2 h-4 w-4" />
              {tSettings('common.deleting')}
            </>
          ) : (
            tSettings('common.delete')
          )}
        </AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  );
}

// Manage Contacts Dialog Component
interface ManageContactsDialogProps {
  company: Company | null;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onAddContact?: () => void;
}

export function ManageContactsDialog({
  company,
  isOpen,
  onOpenChange,
}: ManageContactsDialogProps) {
  const { t } = useTranslation('companies');
  const { t: tSettings } = useTranslation('settings');
  const [contacts, setContacts] = useState<CompanyContact[]>([]);
  const [loading, setLoading] = useState(false);

  // Dialog states
  const [formDialogOpen, setFormDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedContact, setSelectedContact] = useState<CompanyContact | null>(
    null
  );
  const [isEdit, setIsEdit] = useState(false);

  useEffect(() => {
    if (isOpen && company) {
      fetchCompanyContacts();
    }
  }, [isOpen, company]);

  const fetchCompanyContacts = async () => {
    if (!company) return;

    setLoading(true);
    try {
      const data = await companiesApi.getContacts(company.code);
      setContacts(data);
    } catch (error) {
      console.error('Error loading contacts:', error);
      toast.error(t('messages.contact_load_error'));
    } finally {
      setLoading(false);
    }
  };

  const handleAddContact = () => {
    setSelectedContact(null);
    setIsEdit(false);
    setFormDialogOpen(true);
  };

  const handleEditContact = (contact: CompanyContact) => {
    setSelectedContact(contact);
    setIsEdit(true);
    setFormDialogOpen(true);
  };

  const handleDeleteContact = (contact: CompanyContact) => {
    setSelectedContact(contact);
    setDeleteDialogOpen(true);
  };

  return (
    <>
      <Dialog
        open={isOpen}
        onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-screen overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t('contact.manage_title')}</DialogTitle>
            <DialogDescription>
              {t('contact.manage_description')} {company?.name}
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-between items-center mb-4">
            <span className="text-sm text-muted-foreground">
              {contacts.length} {t('contact.contacts_found')}
            </span>
            <Button onClick={handleAddContact}>
              <Plus className="h-4 w-4 mr-2" />
              {t('contact.add')}
            </Button>
          </div>

          {loading ? (
            <div className="flex justify-center items-center py-8">
              <Loader size="lg" />
            </div>
          ) : contacts.length === 0 ? (
            <div className="text-center py-8 text-muted-foreground">
              {t('contact.no_contacts_help')}
            </div>
          ) : (
            <div className="rounded-md border overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t('contact.name')}</TableHead>
                    <TableHead>{t('contact.position')}</TableHead>
                    <TableHead>{t('contact.email')}</TableHead>
                    <TableHead>{t('contact.phone')}</TableHead>
                    <TableHead>{t('contact.primary')}</TableHead>
                    <TableHead>{tSettings('common.status')}</TableHead>
                    <TableHead className="text-right">
                      {tSettings('common.actions')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {contacts.map((contact) => (
                    <TableRow key={contact.id}>
                      <TableCell>
                        {contact.first_name} {contact.last_name}
                      </TableCell>
                      <TableCell>{contact.position || '-'}</TableCell>
                      <TableCell>{contact.email || '-'}</TableCell>
                      <TableCell>
                        {contact.phone || contact.mobile || '-'}
                      </TableCell>
                      <TableCell>
                        {contact.is_primary
                          ? tSettings('common.yes')
                          : tSettings('common.no')}
                      </TableCell>
                      <TableCell>
                        {contact.is_active
                          ? tSettings('common.active')
                          : tSettings('common.inactive')}
                      </TableCell>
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
                              <Edit className="h-4 w-4 mr-2" />
                              {tSettings('common.edit')}
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => handleDeleteContact(contact)}>
                              <Trash2 className="h-4 w-4 mr-2" />
                              {tSettings('common.delete')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Contact Form Dialog */}
      <Dialog
        open={formDialogOpen}
        onOpenChange={setFormDialogOpen}>
        <ContactFormDialog
          company={company}
          contact={selectedContact}
          isOpen={formDialogOpen}
          onOpenChange={setFormDialogOpen}
          onSuccess={fetchCompanyContacts}
          isEdit={isEdit}
        />
      </Dialog>

      {/* Contact Delete Dialog */}
      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}>
        <DeleteContactDialog
          company={company}
          contact={selectedContact}
          isOpen={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          onSuccess={fetchCompanyContacts}
        />
      </AlertDialog>
    </>
  );
}
