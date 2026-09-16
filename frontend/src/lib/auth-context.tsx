'use client';

import {
  createContext,
  useContext,
  useState,
  useEffect,
  ReactNode,
} from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { authApi, User, LoginCredentials } from './api';
import { ApiError } from './api';
import { Loader } from '@/components/ui/loader';
import { API_BASE } from '@/lib/config';

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (credentials: LoginCredentials) => Promise<void>;
  logout: () => Promise<void>;
  isTransitioning: boolean;
  updateUser: (userData: Partial<User>) => void;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isLoading: true,
  isAuthenticated: false,
  login: async () => {},
  logout: async () => {},
  isTransitioning: false,
  updateUser: () => {},
});

export const useAuth = () => useContext(AuthContext);

// List of public routes that don't require authentication
const publicRoutes = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
];

interface AuthProviderProps {
  children: ReactNode;
}

export const AuthProvider = ({ children }: AuthProviderProps) => {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const router = useRouter();
  const pathname = usePathname();

  // Method to update the user data
  const updateUser = (userData: Partial<User>) => {
    if (user) {
      setUser({ ...user, ...userData });
    }
  };

  // Periodic token refresh
  useEffect(() => {
    if (!user) return; // Only refresh if user is logged in

    const refreshInterval = setInterval(async () => {
      try {
        const response = await fetch(
          `${API_BASE}/api/auth/jwt/refresh/`,
          {
            method: 'POST',
            credentials: 'include',
          }
        );

        if (!response.ok) {
          console.error('Periodic token refresh failed');
          // If refresh fails, log out the user
          await logout();
        }
      } catch (error) {
        console.error('Error during periodic token refresh:', error);
        // If refresh fails, log out the user
        await logout();
      }
    }, 23 * 60 * 60 * 1000); // Refresh every 23 hours (before the 24-hour expiration)

    return () => clearInterval(refreshInterval);
  }, [user]);

  // Check if user is authenticated on mount
  useEffect(() => {
    const checkAuth = async () => {
      // Skip auth check if we're in the middle of a logout transition
      if (isTransitioning) {
        return;
      }

      try {
        // Silently try to get the user profile
        const userData = await authApi.getProfile(true);

        setUser(userData);

        // If we're on a public route but user is authenticated, redirect to dashboard
        if (publicRoutes.includes(pathname)) {
          router.push('/dashboard');
        }
      } catch (error) {
        // If not authenticated, ensure user is null and clean up any invalid tokens
        setUser(null);

        // Handle the case where cookies exist but the token is invalid
        if (error instanceof ApiError && error.status === 401) {
          // Clear invalid cookies through a silent logout
          try {
            await authApi.logout();
          } catch (logoutError) {
            console.error('Silent logout failed:', logoutError);
            // If logout API fails, clear cookies manually
            document.cookie =
              'authenticated=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
            document.cookie =
              'access_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
            document.cookie =
              'refresh_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
          }
        }

        // If we're not on a public route, redirect to login
        if (!publicRoutes.includes(pathname)) {
          router.push('/login');
        }
      } finally {
        setIsLoading(false);
      }
    };

    checkAuth();
  }, [pathname, router, isTransitioning]);

  // Login function
  const login = async (credentials: LoginCredentials) => {
    setIsLoading(true);
    setIsTransitioning(true);
    try {
      // Try to login, with one retry attempt if it fails
      let loginData;
      try {
        loginData = await authApi.login(credentials);
      } catch (initialError) {
        console.error(
          'Initial login attempt failed, retrying once:',
          initialError
        );
        // Wait a moment before retrying
        await new Promise((resolve) => setTimeout(resolve, 500));
        loginData = await authApi.login(credentials);
      }

      // Get user data after successful login
      const userData = await authApi.getProfile();
      setUser(userData);

      // Add a small delay to ensure cookies are properly set before redirecting
      await new Promise((resolve) => setTimeout(resolve, 300));

      // Redirect to dashboard
      console.log('Login successful, redirecting to dashboard...');
      router.push('/dashboard');

      // Delay resetting the transition flag until after navigation
      setTimeout(() => {
        setIsTransitioning(false);
        setIsLoading(false);
      }, 500);
    } catch (error) {
      setIsTransitioning(false);
      setIsLoading(false);
      throw error;
    }
  };

  // Logout function
  const logout = async () => {
    setIsLoading(true);
    setIsTransitioning(true);
    try {
      console.log('Starting logout process');
      await authApi.logout();

      // Always clear local state, regardless of API success
      setUser(null);

      // Wait a moment to ensure cookies are cleared before redirecting
      setTimeout(() => {
        console.log('Redirecting to login after logout');
        router.push('/login'); // Redirect to login after logout

        // Delay resetting the transition flag until after navigation
        setTimeout(() => {
          setIsTransitioning(false);
          setIsLoading(false);
        }, 500);
      }, 100);
    } catch (error) {
      console.error('Logout error:', error);
      // Even if logout fails on the server, clear local state
      setUser(null);

      // Clear cookies manually as a fallback
      document.cookie =
        'authenticated=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      document.cookie =
        'access_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';
      document.cookie =
        'refresh_token=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;';

      // Wait a moment to ensure cookies are cleared before redirecting
      setTimeout(() => {
        console.log('Redirecting to login after failed logout');
        router.push('/login');

        // Delay resetting the transition flag until after navigation
        setTimeout(() => {
          setIsTransitioning(false);
          setIsLoading(false);
        }, 500);
      }, 100);
    }
  };

  return (
    <>
      {(isLoading || isTransitioning) && <Loader fullPage />}
      <AuthContext.Provider
        value={{
          user,
          isLoading,
          isAuthenticated: !!user,
          login,
          logout,
          isTransitioning,
          updateUser,
        }}>
        {children}
      </AuthContext.Provider>
    </>
  );
};
