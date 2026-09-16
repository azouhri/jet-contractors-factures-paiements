import { useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '@/lib/auth-context';
import { Notification } from '@/lib/invoicingApi';
import { API_BASE } from '@/lib/config';

// Polling configuration
const POLLING_ENABLED = true;
const POLLING_INTERVAL = 60000; // Poll every 60 seconds
const MAX_POLLING_FAILURES = 3; // Maximum consecutive polling failures before pausing

// Backend API configuration
const BACKEND_URL = API_BASE;
const API_BASE_PATH = '/api/notifications';

// Hook for managing notifications using HTTP polling
const useNotifications = () => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unseenCount, setUnseenCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const { isAuthenticated } = useAuth();
  const [isPolling, setIsPolling] = useState(POLLING_ENABLED);
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const pollingFailuresRef = useRef(0);

  // Function to fetch notifications via HTTP
  const fetchNotifications = useCallback(async () => {
    if (!isAuthenticated || !POLLING_ENABLED || !isPolling) return;

    try {
      // Adding unread_only=true query parameter to fetch only unread notifications
      const endpoint = `${BACKEND_URL}${API_BASE_PATH}/feed?unread_only=true`;

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };

      const response = await fetch(endpoint, {
        method: 'GET',
        headers,
        credentials: 'include', // Include cookies for authentication
      });

      if (response.ok) {
        const responseData = await response.json();

        // Update notifications state - the API returns { data: [...notifications] }
        if (responseData.data) {
          setNotifications(responseData.data || []);
        } else if (responseData.notifications || responseData.items) {
          setNotifications(
            responseData.notifications || responseData.items || []
          );
        }

        // Update unseen count if available
        if (typeof responseData.unseen_count === 'number') {
          setUnseenCount(responseData.unseen_count);
        } else {
          // Calculate unseen count from notifications
          const notifications =
            responseData.data ||
            responseData.notifications ||
            responseData.items ||
            [];
          const unseenCount = notifications.filter((n: any) => !n.read).length;
          setUnseenCount(unseenCount);
        }

        setError(null);
        // Reset failure counter on success
        pollingFailuresRef.current = 0;
      } else {
        handlePollingFailure(`API returned ${response.status}`);
      }
    } catch (err) {
      handlePollingFailure(err instanceof Error ? err.message : String(err));
    }
  }, [isAuthenticated, isPolling]);

  // Handle polling failures
  const handlePollingFailure = useCallback((errorMessage: string) => {
    pollingFailuresRef.current += 1;
    if (pollingFailuresRef.current >= MAX_POLLING_FAILURES) {
      setError(`Notification service unavailable: ${errorMessage}`);

      // Temporarily pause polling
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }

      // Try again after a longer delay
      setTimeout(() => {
        pollingFailuresRef.current = 0;
        startPolling();
      }, POLLING_INTERVAL * 5); // Wait 5x the normal interval
    }
  }, []);

  // Start polling
  const startPolling = useCallback(() => {
    if (
      !isAuthenticated ||
      !POLLING_ENABLED ||
      !isPolling ||
      pollingIntervalRef.current
    )
      return;

    // Fetch immediately on first load
    fetchNotifications();

    // Then set up interval
    pollingIntervalRef.current = setInterval(
      fetchNotifications,
      POLLING_INTERVAL
    );
  }, [isAuthenticated, isPolling, fetchNotifications]);

  // Start/stop polling
  useEffect(() => {
    if (isAuthenticated && isPolling) {
      startPolling();
    }

    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [isAuthenticated, isPolling, startPolling]);

  // Handle page visibility changes to refresh notifications when the user returns to the tab
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        isAuthenticated &&
        isPolling
      ) {
        // Refresh notifications when the user returns to the tab
        fetchNotifications();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [isAuthenticated, isPolling, fetchNotifications]);

  // Mark a notification as read
  const markAsRead = useCallback(
    async (notificationId: string) => {
      try {
        const endpoint = `${BACKEND_URL}${API_BASE_PATH}/${notificationId}/read`;

        const response = await fetch(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
          // The API expects an empty body for this endpoint
          body: JSON.stringify({}),
        });

        if (!response.ok) {
          // If in development mode, update state anyway for better UX
          if (process.env.NODE_ENV !== 'development') {
            return; // Don't update state in production if API call failed
          }
        }
      } catch (err) {
        // If in development mode, update state anyway for better UX
        if (process.env.NODE_ENV !== 'development') {
          return; // Don't update state in production if API call failed
        }
      }

      // Update local state
      setNotifications((prev) =>
        prev.map((notif) =>
          notif._id === notificationId ? { ...notif, read: true } : notif
        )
      );

      // If marking as read, potentially update the unseen count
      const isUnread =
        notifications.find((n) => n._id === notificationId)?.read === false;
      if (isUnread) {
        setUnseenCount((prev) => Math.max(0, prev - 1));
      }
    },
    [notifications]
  );

  // Mark all as read
  const markAllAsRead = useCallback(async () => {
    try {
      // Use the direct mark-all-read endpoint
      const endpoint = `${BACKEND_URL}${API_BASE_PATH}/mark-all-read`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({}),
      });

      if (!response.ok) {
        if (process.env.NODE_ENV !== 'development') {
          // Don't update state in production if API call failed
          return;
        }
      } else {
      }
    } catch (err) {
      if (process.env.NODE_ENV !== 'development') {
        // Don't update state in production if API call failed
        return;
      }
    }

    // Always update local state (optimistic update)
    setNotifications((prev) =>
      prev.map((notification) => ({
        ...notification,
        read: true,
      }))
    );

    // Reset unread count
    setUnseenCount(0);
  }, [notifications]);

  // Delete a notification
  const deleteNotification = useCallback(
    async (notificationId: string) => {
      try {
        // Use the DELETE endpoint
        const endpoint = `${BACKEND_URL}${API_BASE_PATH}/${notificationId}`;

        const response = await fetch(endpoint, {
          method: 'DELETE',
          headers: {
            'Content-Type': 'application/json',
          },
          credentials: 'include',
        });

        if (!response.ok) {
          if (process.env.NODE_ENV !== 'development') {
            // Don't update state in production if API call failed
            return;
          }
        } else {
        }
      } catch (err) {
        if (process.env.NODE_ENV !== 'development') {
          // Don't update state in production if API call failed
          return;
        }
      }

      // Always update local state for better UX (optimistic update)
      setNotifications((prev) =>
        prev.filter((notif) => notif._id !== notificationId)
      );

      // If we're deleting an unread notification, decrement the counter
      const isUnread =
        notifications.find((n) => n._id === notificationId)?.read === false;
      if (isUnread) {
        setUnseenCount((prev) => Math.max(0, prev - 1));
      }
    },
    [notifications]
  );

  // Return the API
  return {
    notifications,
    unseenCount,
    isPolling,
    error,
    markAsRead,
    markAllAsRead,
    deleteNotification,
    resetUnseenCount: () => setUnseenCount(0),
    refreshNotifications: fetchNotifications,
  };
};

export default useNotifications;
