import { API_BASE } from '@/lib/config';
// API service for interacting with the backend

// Base URL for API requests
const API_URL = `${API_BASE}/api`;

// Types
export interface User {
  id: number;
  email: string;
  name: string;
  is_active: boolean;
  is_staff: boolean;
  created_at: string;
  updated_at: string;
  groups?: string[]; // Add groups field to User interface
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface CreateUserData {
  email: string;
  name: string;
  password: string;
  password_confirm: string;
  is_active?: boolean;
  is_staff?: boolean;
  groups?: string[]; // Add groups to CreateUserData
}

export interface UpdateUserData {
  email?: string;
  name?: string;
  password?: string;
  password_confirm?: string;
  is_active?: boolean;
  is_staff?: boolean;
  groups?: string[]; // Add groups to UpdateUserData
}

// Error class for API errors
export class ApiError extends Error {
  status: number;
  errorDetails?: any;

  constructor(message: string, status: number, errorDetails?: any) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
    this.errorDetails = errorDetails;
  }
}

/**
 * Readable text of an API error: the server's messages ({"error": ...}, {"detail": ...}
 * or DRF field errors {"field": ["..."]}), else `fallback`.
 */
export function apiErrorText(error: any, fallback: string): string {
  const details = error?.errorDetails;
  if (details && typeof details === 'object') {
    if (typeof details.error === 'string') return details.error;
    if (typeof details.detail === 'string') return details.detail;
    const messages = Object.values(details)
      .flat()
      .filter((m) => typeof m === 'string') as string[];
    if (messages.length) return messages.join(' ');
  }
  return fallback;
}

// Helper function for making API requests
async function fetchApi<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  try {
    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers,
      credentials: 'include', // Important for cookies
    });

    // If we get a 401, try to refresh the token
    if (response.status === 401) {
      try {
        // Attempt to refresh the token
        const refreshResponse = await fetch(`${API_URL}/auth/jwt/refresh/`, {
          method: 'POST',
          credentials: 'include',
        });

        if (refreshResponse.ok) {
          // If refresh was successful, retry the original request
          return fetchApi<T>(endpoint, options);
        }
      } catch (refreshError) {
        console.error('Token refresh failed:', refreshError);
      }
    }

    // Check if the response is successful
    if (!response.ok) {
      const status = response.status;

      // Try to parse error message
      let errorMessage = 'API request failed';
      let errorDetails = null;

      try {
        const errorData = await response.json();
        console.error(
          'API Error Response:',
          JSON.stringify(errorData, null, 2)
        );
        errorMessage = errorData.message || errorData.detail || errorMessage;
        errorDetails = errorData; // Store the full error response
      } catch (parseError) {
        // If error parsing fails, try to get the text instead
        try {
          const errorText = await response.text();
          console.error('API Error Text:', errorText);
          errorMessage = errorText || errorMessage;
        } catch {
          // If both fail, use default message
        }
      }

      // Throw custom error with status and details
      throw new ApiError(errorMessage, status, errorDetails);
    }

    // Return empty object for 204 No Content responses
    if (response.status === 204) {
      return {} as T;
    }

    return await response.json();
  } catch (error) {
    // Rethrow the error, but make it a custom API error if it's not already
    if (error instanceof ApiError) {
      throw error;
    } else if (error instanceof Error) {
      throw new ApiError(error.message, 0);
    } else {
      throw new ApiError('Unknown error occurred', 0);
    }
  }
}

// Auth API
export const authApi = {
  // Cache for user profile
  _cachedProfile: null as User | null,
  _cachedProfileTime: 0,

  // Login and get JWT tokens (stored in cookies)
  login: async (credentials: LoginCredentials) => {
    try {
      console.log('Attempting login...');
      const response = await fetch(`${API_URL}/auth/jwt/create/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include', // Important for cookies
        body: JSON.stringify(credentials),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        console.error('Login failed:', response.status, response.statusText);
        console.error('Response data:', data);

        if (response.status === 401) {
          throw new ApiError('Invalid email or password', 401);
        } else if (response.status === 400) {
          throw new ApiError(
            data.detail || 'Please check your credentials and try again',
            400
          );
        } else {
          throw new ApiError(
            data.detail ||
              `Login failed: ${response.status} ${response.statusText}`,
            response.status
          );
        }
      }

      // Check if cookies were set
      console.log('Login successful, checking cookies...');
      setTimeout(() => {
        console.log('Cookies after login:', document.cookie);
      }, 100);

      return data;
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError(
        error instanceof Error ? error.message : 'Unknown login error',
        0
      );
    }
  },

  // Logout and clear cookies
  logout: async () => {
    try {
      console.log('Logging out...');
      const response = await fetch(`${API_URL}/auth/jwt/logout/`, {
        method: 'POST',
        credentials: 'include', // Important for cookies
        headers: {
          'Content-Type': 'application/json',
        },
      });

      // Always clear cookies client-side, regardless of server response
      const cookies = ['access_token', 'refresh_token', 'authenticated'];
      cookies.forEach((cookieName) => {
        document.cookie = `${cookieName}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
      });

      console.log('Cookies cleared after logout');

      if (!response.ok) {
        console.warn(
          `Logout API returned ${response.status}, but cookies were cleared client-side`
        );
      }

      return { detail: 'Successfully logged out.' };
    } catch (error) {
      console.error('Logout error:', error);

      // Still clear cookies even if the API call fails
      const cookies = ['access_token', 'refresh_token', 'authenticated'];
      cookies.forEach((cookieName) => {
        document.cookie = `${cookieName}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
      });

      console.log('Cookies cleared after failed logout');
      return { detail: 'Logged out (client-side only)' };
    }
  },

  // Get current user profile
  getProfile: async (silentCheck = false): Promise<User> => {
    // Simple caching mechanism to prevent rapid duplicate requests
    const now = Date.now();

    // Use cached profile if available and less than 2 seconds old
    if (
      authApi._cachedProfile &&
      now - authApi._cachedProfileTime < 2000 &&
      silentCheck
    ) {
      return authApi._cachedProfile;
    }

    try {
      if (!silentCheck) {
        console.log('Fetching user profile...');
      }
      const response = await fetch(`${API_URL}/auth/users/me/`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include', // Important for cookies
      });

      if (!response.ok) {
        if (!silentCheck) {
          console.error(
            'Profile fetch failed:',
            response.status,
            response.statusText
          );
          const errorBody = await response.text();
          console.error('Error body:', errorBody);
        }
        throw new ApiError(
          `Failed to get profile: ${response.status} ${response.statusText}`,
          response.status
        );
      }

      const profile = await response.json();

      // Cache the profile
      authApi._cachedProfile = profile;
      authApi._cachedProfileTime = now;

      return profile;
    } catch (error) {
      if (!silentCheck) {
        console.error('Profile fetch error:', error);
      }
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError(
        error instanceof Error
          ? error.message
          : 'Unknown error fetching profile',
        0
      );
    }
  },

  // Check if user is authenticated
  checkAuth: async (): Promise<boolean> => {
    try {
      await fetchApi<User>('/auth/users/me/');
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        // Silent handling for authentication failures
        return false;
      }
      // Rethrow other errors
      throw error;
    }
  },

  // Change password
  changePassword: async (
    currentPassword: string,
    newPassword: string,
    confirmPassword: string
  ): Promise<any> => {
    try {
      console.log('Changing password...');
      const response = await fetch(`${API_URL}/auth/users/set_password/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include', // Important for cookies
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
          re_new_password: confirmPassword, // Djoser uses this format for password confirmation
        }),
      });

      if (!response.ok) {
        console.error(
          'Password change failed:',
          response.status,
          response.statusText
        );

        let errorMessage = 'Failed to change password';
        let errorDetails = null;

        try {
          const errorData = await response.json();
          console.error(
            'Password change error:',
            JSON.stringify(errorData, null, 2)
          );
          errorMessage = errorData.detail || errorMessage;
          errorDetails = errorData;
        } catch (parseError) {
          // If error parsing fails, try to get the text
          try {
            const errorText = await response.text();
            console.error('Password change error text:', errorText);
            errorMessage = errorText || errorMessage;
          } catch {
            // Use default error message
          }
        }

        throw new ApiError(errorMessage, response.status, errorDetails);
      }

      // Return a simple success object
      return { detail: 'Password changed successfully' };
    } catch (error) {
      if (error instanceof ApiError) {
        throw error;
      }
      throw new ApiError(
        error instanceof Error
          ? error.message
          : 'Unknown error changing password',
        0
      );
    }
  },
};

// Users API for admin operations
export const usersApi = {
  // Get all users (admin only)
  getAll: async (): Promise<User[]> => {
    return fetchApi<User[]>('/users/');
  },

  // Get single user by ID
  getById: async (id: number): Promise<User> => {
    return fetchApi<User>(`/users/${id}/`);
  },

  // Create new user (admin only)
  create: async (userData: CreateUserData): Promise<User> => {
    return fetchApi<User>('/users/', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  },

  // Update user (admin only)
  update: async (id: number, userData: UpdateUserData): Promise<User> => {
    return fetchApi<User>(`/users/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(userData),
    });
  },

  // Delete user (admin only)
  delete: async (id: number): Promise<void> => {
    return fetchApi<void>(`/users/${id}/`, {
      method: 'DELETE',
    });
  },

  // Activate user
  activate: async (id: number): Promise<void> => {
    return fetchApi<void>(`/users/${id}/activate/`, {
      method: 'PATCH',
    });
  },

  // Deactivate user
  deactivate: async (id: number): Promise<void> => {
    return fetchApi<void>(`/users/${id}/deactivate/`, {
      method: 'PATCH',
    });
  },

  // Get all available roles/groups
  getRoles: async (): Promise<string[]> => {
    return fetchApi<string[]>('/roles/');
  },

  // Update user roles/groups
  updateRoles: async (id: number, groups: string[]): Promise<User> => {
    return fetchApi<User>(`/users/${id}/groups/`, {
      method: 'PATCH',
      body: JSON.stringify({ groups }),
    });
  },
};

// Audit Trails API for admin operations
export const auditApi = {
  // Get audit trails (admin only)
  getAuditTrails: async (params?: {
    model_type?: string;
    start_date?: string;
    end_date?: string;
    user_id?: number;
    limit?: number;
    offset?: number;
  }): Promise<{
    count: number;
    next: string | null;
    previous: string | null;
    results: Array<{
      id: string;
      model_type: string;
      object: {
        id: string;
        number?: string;
        reference?: string;
        supplier: string;
        amount: string;
      };
      from_status: string;
      to_status: string;
      changed_at: string;
      changed_by_id: number | null;
      changed_by_name: string | null;
    }>;
  }> => {
    let queryString = '';
    if (params) {
      const searchParams = new URLSearchParams();
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, String(value));
        }
      });
      queryString = searchParams.toString();
      if (queryString) {
        queryString = `?${queryString}`;
      }
    }
    return fetchApi<any>(`/invoicing/audit-trails/${queryString}`);
  },
};
