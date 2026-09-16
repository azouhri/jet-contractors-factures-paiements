import { useTranslation } from 'react-i18next';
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
import { Loader2 } from 'lucide-react';

interface ClearAdvanceDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  isLoading?: boolean;
}

export function ClearAdvanceDialog({
  isOpen,
  onOpenChange,
  onConfirm,
  isLoading = false,
}: ClearAdvanceDialogProps) {
  const { t } = useTranslation('advances');

  return (
    <AlertDialog
      open={isOpen}
      onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('dialogs.clear.title')}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('dialogs.clear.description')}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isLoading}>
            {t('dialogs.clear.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            onClick={onConfirm}
            disabled={isLoading}
            className="relative">
            {isLoading && (
              <Loader2 className="mr-2 h-4 w-4 animate-spin absolute left-2" />
            )}
            <span className={isLoading ? 'pl-6' : ''}>
              {t('dialogs.clear.confirm')}
            </span>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
