import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import '@/app/i18n';
import { useTranslation } from 'react-i18next';

// UI Components
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Loader } from '@/components/ui/loader';
import { Plus, MoreHorizontal, Edit, Trash2 } from 'lucide-react';

// API
import {
  vatRatesApi,
  VATRate,
  glAccountsApi,
  GLAccount,
} from '../../../../lib/invoicingApi';

// Dialogs
import {
  CreateVATRateDialog,
  EditVATRateDialog,
  DeleteVATRateDialog,
} from './dialogs/VATRateDialogs';

export function VATRatesTab() {
  // Translation hooks
  const { t } = useTranslation('vat-rates');
  const { t: tSettings } = useTranslation('settings');

  // State
  const [vatRates, setVATRates] = useState<VATRate[]>([]);
  const [glAccounts, setGLAccounts] = useState<GLAccount[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState<boolean>(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState<boolean>(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [currentVATRate, setCurrentVATRate] = useState<VATRate | null>(null);

  // Load VAT rates and GL accounts on component mount
  useEffect(() => {
    fetchVATRates();
    fetchGLAccounts();
  }, []);

  // Fetch VAT rates from API
  const fetchVATRates = async () => {
    setLoading(true);
    try {
      const data = await vatRatesApi.getAll();
      setVATRates(data);
    } catch (error) {
      toast.error(t('messages.load_error'));
      console.error('Error loading VAT rates:', error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch GL accounts for dropdown
  const fetchGLAccounts = async () => {
    try {
      const data = await glAccountsApi.getAll();
      setGLAccounts(data.filter((account) => account.is_active));
    } catch (error) {
      console.error('Error loading GL accounts:', error);
    }
  };

  // Open edit dialog
  const openEditDialog = (vatRate: VATRate) => {
    setCurrentVATRate(vatRate);
    setIsEditDialogOpen(true);
  };

  // Open delete dialog
  const openDeleteDialog = (vatRate: VATRate) => {
    setCurrentVATRate(vatRate);
    setIsDeleteDialogOpen(true);
  };

  // Get GL account name by code
  const getGLAccountName = (code: string | undefined | null) => {
    if (!code) return t('form.not_set');
    const account = glAccounts.find((acc) => acc.code === code);
    return account ? `${account.code} - ${account.name}` : code;
  };

  return (
    <>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-bold">{t('title')}</h2>
        <Button onClick={() => setIsCreateDialogOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          {t('add_rate')}
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader />
        </div>
      ) : vatRates.length > 0 ? (
        <Table className="border rounded-md">
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.code')}</TableHead>
              <TableHead>{t('table.name')}</TableHead>
              <TableHead>{t('table.rate')}</TableHead>
              <TableHead>{t('table.gl_account')}</TableHead>
              <TableHead>{t('table.default')}</TableHead>
              <TableHead>{t('table.status')}</TableHead>
              <TableHead className="text-right">
                {tSettings('common.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {vatRates.map((vatRate) => (
              <TableRow key={vatRate.code}>
                <TableCell className="font-medium">{vatRate.code}</TableCell>
                <TableCell>{vatRate.name}</TableCell>
                <TableCell>{vatRate.rate}%</TableCell>
                <TableCell>{getGLAccountName(vatRate.gl_account)}</TableCell>
                <TableCell>
                  {vatRate.is_default ? (
                    <Badge variant="secondary">{t('table.default')}</Badge>
                  ) : null}
                </TableCell>
                <TableCell>
                  {vatRate.is_active ? (
                    <Badge>{tSettings('common.active')}</Badge>
                  ) : (
                    <Badge variant="outline">
                      {tSettings('common.inactive')}
                    </Badge>
                  )}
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
                      <DropdownMenuItem onClick={() => openEditDialog(vatRate)}>
                        <Edit className="mr-2 h-4 w-4" />
                        {t('edit_rate')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => openDeleteDialog(vatRate)}>
                        <Trash2 className="mr-2 h-4 w-4" />
                        {t('delete_rate')}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <div className="flex flex-col items-center justify-center py-8">
          <p className="mb-4">{t('no_rates')}</p>
          <Button onClick={() => setIsCreateDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            {t('add_rate')}
          </Button>
        </div>
      )}

      {/* Dialogs */}
      <CreateVATRateDialog
        isOpen={isCreateDialogOpen}
        onOpenChange={setIsCreateDialogOpen}
        onVATRatesChange={fetchVATRates}
        glAccounts={glAccounts}
      />

      <EditVATRateDialog
        vatRate={currentVATRate}
        isOpen={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        onVATRatesChange={fetchVATRates}
        glAccounts={glAccounts}
      />

      <DeleteVATRateDialog
        vatRate={currentVATRate}
        isOpen={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        onVATRatesChange={fetchVATRates}
      />
    </>
  );
}
