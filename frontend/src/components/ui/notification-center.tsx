'use client';

import React, { useState } from 'react';
import {
  Bell,
  Check,
  FileText,
  CreditCard,
  Info,
  X,
  MailCheck,
  RefreshCw,
} from 'lucide-react';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Button } from '@/components/ui/button';
import { cn, dateFnsLocale } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';
import { useAuth } from '@/lib/auth-context';
import { format } from 'date-fns';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import useNotifications from '@/hooks/useNotifications';
import { Notification as ApiNotification } from '@/lib/invoicingApi';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

// Local interface that maps API notification properties to UI-friendly names
interface Notification
  extends Omit<ApiNotification, 'created_at' | 'notification_type'> {
  createdAt: string;
  templateId: string;
  action: string;
}

// Adapter function to convert API notifications to UI format
const adaptNotification = (apiNotification: ApiNotification): Notification => ({
  _id: apiNotification._id || `temp-${Date.now()}`,
  content: apiNotification.content || '',
  read: apiNotification.read || false,
  createdAt: apiNotification.created_at || new Date().toISOString(),
  templateId: apiNotification.notification_type || 'default',
  action: apiNotification.action || apiNotification.payload?.action || '',
  payload: apiNotification.payload || {},
});

export function NotificationCenter() {
  const { t } = useTranslation('common');
  const { user } = useAuth();
  const {
    notifications: apiNotifications,
    unseenCount,
    error,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    refreshNotifications,
  } = useNotifications();

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isOpen, setIsOpen] = useState(false);

  // Convert API notifications to UI format
  const notifications: Notification[] = apiNotifications
    ? apiNotifications.map(adaptNotification)
    : [];

  // Get unread notifications
  const unreadNotifications = notifications.filter((n) => !n.read);

  // Handle manual refresh
  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refreshNotifications();
    } catch (err) {
    } finally {
      setTimeout(() => setIsRefreshing(false), 500);
    }
  };

  // Get notification icon based on type
  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'invoice':
        return <FileText className="h-4 w-4 text-blue-500" />;
      case 'payment':
        return <CreditCard className="h-4 w-4 text-green-500" />;
      case 'system':
        return <Info className="h-4 w-4 text-amber-500" />;
      default:
        return <Info className="h-4 w-4 text-muted-foreground" />;
    }
  };

  // Format relative time
  const formatRelativeTime = (dateString: string) => {
    if (!dateString) return '';

    try {
      const date = new Date(dateString);
      const now = new Date();
      const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

      if (diffInSeconds < 60) {
        return t('notifications.just_now');
      }

      const diffInMinutes = Math.floor(diffInSeconds / 60);
      if (diffInMinutes < 60) {
        return t('notifications.minutes_ago', { count: diffInMinutes });
      }

      const diffInHours = Math.floor(diffInMinutes / 60);
      if (diffInHours < 24) {
        return t('notifications.hours_ago', { count: diffInHours });
      }

      const diffInDays = Math.floor(diffInHours / 24);
      if (diffInDays < 7) {
        return t('notifications.days_ago', { count: diffInDays });
      }

      return format(date, 'd MMM', { locale: dateFnsLocale() });
    } catch (e) {
      return '';
    }
  };

  // Handle notification click/read status
  const handleNotificationClick = (notification: Notification) => {
    if (!notification.read) {
      markAsRead(notification._id);
    }

    // Handle specific notification types
    if (
      notification.templateId === 'invoice' &&
      notification.payload?.invoice_id
    ) {
      // Navigate to invoice details
    } else if (
      notification.templateId === 'payment' &&
      notification.payload?.payment_id
    ) {
      // Navigate to payment details
    }
  };

  const handleDeleteNotification = (id: string) => {
    toast.success(t('notifications.removed'), {
      description: t('notifications.removed_description'),
      duration: 3000,
    });
    deleteNotification(id);
  };

  return (
    <Popover
      open={isOpen}
      onOpenChange={setIsOpen}>
      <TooltipProvider>
        <Tooltip>
          <TooltipTrigger asChild>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                className="relative">
                <Bell className="h-5 w-5" />
                <AnimatePresence>
                  {unseenCount > 0 && (
                    <motion.span
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.5, opacity: 0 }}
                      className="absolute -top-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-[10px] text-white">
                      {unseenCount}
                    </motion.span>
                  )}
                </AnimatePresence>
              </Button>
            </PopoverTrigger>
          </TooltipTrigger>
          <TooltipContent side="bottom">
            <p>{t('notifications.title')}</p>
          </TooltipContent>
        </Tooltip>
      </TooltipProvider>

      <PopoverContent
        className="w-[350px] p-0 max-h-[80vh] overflow-auto"
        align="end">
        {/* Header with title and actions */}
        <div className="flex items-center justify-between border-b p-3">
          <div className="flex items-center gap-2">
            <h4 className="font-medium text-sm">Notifications</h4>
            {unseenCount > 0 && (
              <span className="text-xs text-muted-foreground">
                {t('notifications.unread')} ({unseenCount})
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={handleRefresh}
              disabled={isRefreshing}>
              <RefreshCw
                className={`h-4 w-4 ${isRefreshing ? 'animate-spin' : ''}`}
              />
            </Button>
            {unseenCount > 0 && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 text-xs"
                onClick={markAllAsRead}>
                <Check className="h-3.5 w-3.5 mr-1" />
                {t('notifications.mark_all_read')}
              </Button>
            )}
          </div>
        </div>

        {/* Error state */}
        {error ? (
          <div className="p-8 flex flex-col items-center justify-center">
            <X className="h-12 w-12 text-red-500 mb-4 opacity-50" />
            <p className="text-sm text-center text-muted-foreground">{error}</p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={handleRefresh}>
              <RefreshCw
                className={`h-3.5 w-3.5 mr-2 ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              {t('notifications.retry')}
            </Button>
          </div>
        ) : notifications.length === 0 ? (
          // Empty state
          <div className="p-8 flex flex-col items-center justify-center">
            <MailCheck className="h-12 w-12 text-muted-foreground mb-4 opacity-25" />
            <p className="text-sm text-center text-muted-foreground">
              {t('notifications.empty')}
            </p>
            <Button
              variant="outline"
              size="sm"
              className="mt-4"
              onClick={handleRefresh}>
              <RefreshCw
                className={`h-3.5 w-3.5 mr-2 ${
                  isRefreshing ? 'animate-spin' : ''
                }`}
              />
              {t('notifications.refresh')}
            </Button>
          </div>
        ) : (
          // Notification list with section headers
          <div className="flex flex-col">
            {/* Unread section if there are unread notifications */}
            {unreadNotifications.length > 0 && (
              <>
                <div className="bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground">
                  {t('notifications.unread')} ({unreadNotifications.length})
                </div>
                <ScrollArea
                  className={
                    unreadNotifications.length > 3 ? 'max-h-[200px]' : ''
                  }>
                  <div className="flex flex-col">
                    {unreadNotifications.map((notification) => (
                      <NotificationItem
                        key={notification._id}
                        notification={notification}
                        handleClick={handleNotificationClick}
                        getIcon={getNotificationIcon}
                        formatTime={formatRelativeTime}
                        markAsRead={markAsRead}
                      />
                    ))}
                  </div>
                </ScrollArea>
              </>
            )}

            {/* Read notifications section if there are any read notifications */}
            {notifications.some((n) => n.read) && (
              <>
                <div className="bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground">
                  {unreadNotifications.length > 0
                    ? t('notifications.previous')
                    : t('notifications.all')}
                </div>
                <ScrollArea className="max-h-[200px]">
                  <div className="flex flex-col">
                    {notifications
                      .filter((n) => n.read)
                      .map((notification) => (
                        <NotificationItem
                          key={notification._id}
                          notification={notification}
                          handleClick={handleNotificationClick}
                          getIcon={getNotificationIcon}
                          formatTime={formatRelativeTime}
                          markAsRead={markAsRead}
                        />
                      ))}
                  </div>
                </ScrollArea>
              </>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

interface NotificationItemProps {
  notification: Notification;
  handleClick: (notification: Notification) => void;
  getIcon: (type: string) => React.ReactNode;
  formatTime: (dateString: string) => string;
  markAsRead?: (id: string) => void;
}

const NotificationItem = ({
  notification,
  handleClick,
  getIcon,
  formatTime,
  markAsRead,
}: NotificationItemProps) => {
  const { _id, content, createdAt, templateId, read, action, payload } =
    notification;

  // Debug: log each item's action and actor

  // Get validation status if it exists in payload
  const { t } = useTranslation('common');
  const validationStatus = notification.payload?.current_status;

  // Handler for mark as read button click
  const handleMarkAsRead = (e: React.MouseEvent) => {
    e.stopPropagation(); // Prevent triggering the parent div's click handler
    if (markAsRead && !read) {
      markAsRead(_id);
    }
  };

  return (
    <div
      className={cn(
        'flex items-start p-3 border-b last:border-none hover:bg-muted/20 transition-colors',
        !read && 'bg-muted/10',
        action === 'created' &&
          'border-l-4 border-green-500 bg-green-100 dark:bg-green-900/20 pl-2',
        action === 'updated' &&
          'border-l-4 border-yellow-500 bg-yellow-100 dark:bg-yellow-900/20 pl-2',
        action === 'received' &&
          'border-l-4 border-blue-500 bg-blue-100 dark:bg-blue-900/20 pl-2'
      )}>
      <div className="flex-shrink-0 mt-1 mr-3">{getIcon(templateId)}</div>

      <div
        className="flex-1 min-w-0 cursor-pointer"
        onClick={() => handleClick(notification)}>
        <div className="flex justify-between items-baseline mb-1">
          <span className="text-xs font-medium">
            {validationStatus && (
              <span className="text-xs text-muted-foreground">
                {t(`statuses.${validationStatus}`, { defaultValue: validationStatus })}
              </span>
            )}
          </span>
          <span className="text-xs text-muted-foreground ml-2">
            {formatTime(createdAt)}
          </span>
        </div>
        <p className="text-sm text-foreground leading-snug">{content}</p>
      </div>

      {!read && markAsRead && (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 flex-shrink-0 mt-1 ml-1 text-muted-foreground hover:text-foreground"
          onClick={handleMarkAsRead}
          title={t('notifications.mark_read')}>
          <Check className="h-3.5 w-3.5" />
        </Button>
      )}
    </div>
  );
};
