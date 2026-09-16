import { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';
import '@/app/i18n';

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
import { currenciesApi, Currency } from '../../../../lib/invoicingApi';

// Dialogs
import {
  CreateCurrencyDialog,
  EditCurrencyDialog,
  DeleteCurrencyDialog,
} from './dialogs/CurrencyDialogs';

export function CurrenciesTab() {
  const { t } = useTranslation('currencies');
  const { t: tSettings } = useTranslation('settings');

  // State
  const [currencies, setCurrencies] = useState<Currency[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState<boolean>(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState<boolean>(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState<boolean>(false);
  const [currentCurrency, setCurrentCurrency] = useState<Currency | null>(null);

  // Load currencies on component mount
  useEffect(() => {
    fetchCurrencies();
  }, []);

  // Fetch currencies from API
  const fetchCurrencies = async () => {
    setLoading(true);
    try {
      const data = await currenciesApi.getAll();
      setCurrencies(data);
    } catch (error) {
      toast.error(t('messages.load_error'));
      console.error('Error loading currencies:', error);
    } finally {
      setLoading(false);
    }
  };

  // Open edit dialog
  const openEditDialog = (currency: Currency) => {
    setCurrentCurrency(currency);
    setIsEditDialogOpen(true);
  };

  // Open delete dialog
  const openDeleteDialog = (currency: Currency) => {
    setCurrentCurrency(currency);
    setIsDeleteDialogOpen(true);
  };

  return (
    <>
      <div className="flex justify-between items-center mb-4">
        <h2 className="text-xl font-bold">{t('title')}</h2>
        <Button onClick={() => setIsCreateDialogOpen(true)}>
          <Plus className="h-4 w-4 mr-2" />
          {t('add_currency')}
        </Button>
      </div>

      {loading ? (
        <div className="flex justify-center py-8">
          <Loader />
        </div>
      ) : currencies.length > 0 ? (
        <Table className="border rounded-md">
          <TableHeader>
            <TableRow>
              <TableHead>{t('table.code')}</TableHead>
              <TableHead>{t('table.name')}</TableHead>
              <TableHead>{t('table.symbol')}</TableHead>
              <TableHead>{t('table.decimal_places')}</TableHead>
              <TableHead>{t('table.status')}</TableHead>
              <TableHead className="text-right">
                {tSettings('common.actions')}
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {currencies.map((currency) => (
              <TableRow key={currency.code}>
                <TableCell className="font-medium">{currency.code}</TableCell>
                <TableCell>{currency.name}</TableCell>
                <TableCell>{currency.symbol}</TableCell>
                <TableCell>
                  {currency.decimal_places !== undefined
                    ? currency.decimal_places
                    : '-'}
                </TableCell>
                <TableCell>
                  {currency.active ? (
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
                        <span className="sr-only">{tSettings('common.open_menu')}</span>
                        <MoreHorizontal className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onClick={() => openEditDialog(currency)}>
                        <Edit className="mr-2 h-4 w-4" />
                        {t('edit_currency')}
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={() => openDeleteDialog(currency)}>
                        <Trash2 className="mr-2 h-4 w-4" />
                        {t('delete_currency')}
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
          <p className="mb-4">{t('no_currencies')}</p>
          <Button onClick={() => setIsCreateDialogOpen(true)}>
            <Plus className="h-4 w-4 mr-2" />
            {t('add_currency')}
          </Button>
        </div>
      )}

      {/* Dialogs */}
      <CreateCurrencyDialog
        isOpen={isCreateDialogOpen}
        onOpenChange={setIsCreateDialogOpen}
        onCurrenciesChange={fetchCurrencies}
      />

      <EditCurrencyDialog
        currency={currentCurrency}
        isOpen={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        onCurrenciesChange={fetchCurrencies}
      />

      <DeleteCurrencyDialog
        currency={currentCurrency}
        isOpen={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        onCurrenciesChange={fetchCurrencies}
      />
    </>
  );
}
