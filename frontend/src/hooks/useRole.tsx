import React from 'react';
import { useEffect, useState } from 'react';
import { authApi } from '@/lib/api';
import { useRouter } from 'next/navigation';

// Defining what we expect from the API response
interface AuthUserResponse {
  id: number;
  email: string;
  name: string;
  is_active: boolean;
  is_staff: boolean;
  groups: string[];
  is_superuser: boolean;
  created_at: string;
  updated_at: string;
  [key: string]: any; // For any other properties we might not be explicitly handling
}

export type UserRole =
  | 'assistant'
  | 'accountant'
  | 'manager'
  | 'treasury'
  | 'admin'
  | 'reader';

export interface UserRoles {
  roles: UserRole[];
  isAssistant: boolean;
  isAccountant: boolean;
  isManager: boolean;
  isTreasury: boolean;
  isAdmin: boolean;
  isReader: boolean;
  canCreateInvoice: boolean;
  canValidateInvoice: boolean;
  canApproveInvoice: boolean;
  canCreatePayment: boolean;
  canValidatePayment: boolean;
  canApprovePayment: boolean;
  canExportPayment: boolean;
  canSendPayment: boolean;
  canPostPayment: boolean;
  canPostInvoice: boolean;
  canViewReports: boolean;
  canManageCurrencies: boolean;
  canCreateAdvance: boolean;
  isLoading: boolean;
  isAuthenticated: boolean;
  hasPermission: (role: UserRole) => boolean;
}

const defaultRoles: UserRoles = {
  roles: [],
  isAssistant: false,
  isAccountant: false,
  isManager: false,
  isTreasury: false,
  isAdmin: false,
  isReader: false,
  canCreateInvoice: false,
  canValidateInvoice: false,
  canApproveInvoice: false,
  canCreatePayment: false,
  canValidatePayment: false,
  canApprovePayment: false,
  canExportPayment: false,
  canSendPayment: false,
  canPostPayment: false,
  canPostInvoice: false,
  canViewReports: false,
  canManageCurrencies: false,
  canCreateAdvance: false,
  isLoading: true,
  isAuthenticated: false,
  hasPermission: () => false,
};

// Named export for the hook
export function useRole(): UserRoles {
  const [roles, setRoles] = useState<UserRoles>(defaultRoles);
  const router = useRouter();

  useEffect(() => {
    let isMounted = true;

    const fetchUserRoles = async () => {
      try {
        // Fetch user profile and explicitly type the response
        const response = await authApi.getProfile(true);
        const user = response as unknown as AuthUserResponse;

        if (!isMounted) return;

        // Get user groups
        const userRoles = user.groups || [];

        // Check for each role
        const isAssistant = userRoles.includes('assistant');
        const isAccountant = userRoles.includes('accountant');
        const isManager = userRoles.includes('manager');
        const isTreasury = userRoles.includes('treasury');
        const isReader = userRoles.includes('reader');
        const isAdmin =
          Boolean(user.is_staff) ||
          Boolean(user.is_superuser) ||
          userRoles.includes('admin');

        // Derived permissions - readers have no write permissions
        const canCreateInvoice = (isAssistant || isAdmin) && !isReader;
        const canValidateInvoice = (isAccountant || isAdmin) && !isReader;
        const canApproveInvoice = (isManager || isAdmin) && !isReader;
        const canCreatePayment = (isTreasury || isAdmin) && !isReader;
        const canValidatePayment = (isAccountant || isAdmin) && !isReader;
        const canApprovePayment = (isManager || isAdmin) && !isReader;
        const canExportPayment = (isTreasury || isAdmin) && !isReader;
        const canSendPayment = (isTreasury || isAdmin) && !isReader;
        const canPostPayment = (isAccountant || isAdmin) && !isReader;
        const canPostInvoice = (isAccountant || isAdmin) && !isReader;
        const canViewReports = isAccountant || isManager || isAdmin || isReader;
        const canManageCurrencies = isAdmin && !isReader;
        const canCreateAdvance = (isAssistant || isAdmin) && !isReader;

        // Helper function to check permissions
        const hasPermission = (role: UserRole) => {
          if (isAdmin && !isReader) return true;
          if (isReader && role === 'reader') return true;
          return userRoles.includes(role);
        };

        setRoles({
          roles: userRoles as UserRole[],
          isAssistant,
          isAccountant,
          isManager,
          isTreasury,
          isAdmin,
          isReader,
          canCreateInvoice,
          canValidateInvoice,
          canApproveInvoice,
          canCreatePayment,
          canValidatePayment,
          canApprovePayment,
          canExportPayment,
          canSendPayment,
          canPostPayment,
          canPostInvoice,
          canViewReports,
          canManageCurrencies,
          canCreateAdvance,
          isLoading: false,
          isAuthenticated: true,
          hasPermission,
        });
      } catch (error) {
        if (!isMounted) return;

        // Clear roles and set authenticated to false
        setRoles({
          ...defaultRoles,
          isLoading: false,
          isAuthenticated: false,
          hasPermission: () => false,
        });

        // Redirect to login page if not authenticated
        router.push('/login');
      }
    };

    fetchUserRoles();

    return () => {
      isMounted = false;
    };
  }, [router]);

  return roles;
}

// Default export to provide flexibility in imports
export default useRole;

// Higher-order component to protect routes based on roles
export function withRoleGuard(
  Component: React.ComponentType,
  requiredRoles: UserRole[]
) {
  return function WithRoleGuard(props: any) {
    const { isLoading, isAuthenticated, hasPermission, isReader } = useRole();
    const router = useRouter();

    useEffect(() => {
      if (!isLoading && !isAuthenticated) {
        router.push('/login');
      } else if (!isLoading && isAuthenticated) {
        // Readers can access any page, but other roles need specific permissions
        const hasAccess =
          isReader || requiredRoles.some((role) => hasPermission(role));
        if (!hasAccess) {
          router.push('/dashboard');
        }
      }
    }, [isLoading, isAuthenticated, router, isReader]);

    if (isLoading) {
      return null; // Will show loading state in parent component
    }

    if (!isAuthenticated) {
      return null; // Will redirect in the useEffect
    }

    // Readers can access any page, but other roles need specific permissions
    const hasAccess =
      isReader || requiredRoles.some((role) => hasPermission(role));
    if (!hasAccess) {
      return null; // Will redirect in the useEffect
    }

    return <Component {...props} />;
  };
}

// Custom hook for route protection in client components
export function useProtectedRoute(requiredRoles: UserRole[]) {
  const { isLoading, isAuthenticated, hasPermission, isReader } = useRole();
  const router = useRouter();

  useEffect(() => {
    if (!isLoading) {
      if (!isAuthenticated) {
        router.push('/login');
      } else {
        // Readers can access any page, but other roles need specific permissions
        const hasAccess =
          isReader || requiredRoles.some((role) => hasPermission(role));
        if (!hasAccess) {
          router.push('/invoices'); // same fallback as the layout guard
        }
      }
    }
  }, [
    isLoading,
    isAuthenticated,
    requiredRoles,
    router,
    hasPermission,
    isReader,
  ]);

  return {
    isLoading,
    isAuthenticated,
    hasAccess: isReader || requiredRoles.some((role) => hasPermission(role)),
  };
}
