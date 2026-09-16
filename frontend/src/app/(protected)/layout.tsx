'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useRole } from '@/hooks/useRole';
import { canAccessRoute, FALLBACK_ROUTE } from '@/lib/route-access';
import { DashboardLayout } from '@/components/layout/dashboard-layout';
import { PageLoader } from '@/components/ui/loader';

interface ProtectedLayoutProps {
  children: React.ReactNode;
}



export default function ProtectedLayout({ children }: ProtectedLayoutProps) {
  const roles = useRole();
  const { isAuthenticated, isLoading } = roles;
  const router = useRouter();
  const pathname = usePathname();

  const forbidden = !isLoading && isAuthenticated && !canAccessRoute(pathname, roles);

  useEffect(() => {
    // If not authenticated and not loading, redirect to login
    if (!isLoading && !isAuthenticated) {
      router.push('/login');
      return;
    }
    if (forbidden) {
      router.replace(FALLBACK_ROUTE);
    }
  }, [isLoading, isAuthenticated, forbidden, router]);

  // Show loader while checking authentication
  if (isLoading) {
    return <PageLoader />;
  }

  // Only render layout if authenticated and allowed on this route
  if (!isAuthenticated || forbidden) {
    return null; // Will redirect in the useEffect
  }

  return <DashboardLayout>{children}</DashboardLayout>;
}
