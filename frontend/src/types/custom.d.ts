// Type declarations for modules without type definitions

// Auth context module
declare module '@/lib/auth-context' {
  export interface User {
    id?: number;
    userId?: number;
    [key: string]: any;
  }

  export interface AuthContextType {
    isAuthenticated: boolean;
    user: User | null;
    login: (credentials: any) => Promise<any>;
    logout: () => Promise<void>;
    [key: string]: any;
  }

  export function useAuth(): AuthContextType;
}

// Invoicing API module
declare module '@/lib/invoicingApi' {
  export interface Notification {
    _id: string;
    read: boolean;
    title?: string;
    message?: string;
    timestamp?: string;
    [key: string]: any;
  }
}
