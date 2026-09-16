import { ApiError } from './apiUtils';
import { API_BASE } from '@/lib/config';

const API_URL = `${API_BASE}/api`;

export interface Document {
  id: string;
  title: string;
  description: string | null;
  document_type: string;
  file: string;
  file_url: string;
  file_size: number;
  uploaded_by: string;
  uploaded_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface CreateDocumentData {
  title: string;
  description?: string;
  document_type: string;
  file: File;
}

// Helper function to make API requests
async function fetchDocumentsApi<T>(
  endpoint: string,
  options?: RequestInit
): Promise<T> {
  try {
    const response = await fetch(`${API_URL}${endpoint}`, {
      ...options,
      headers: {
        ...(options?.body && !(options.body instanceof FormData)
          ? { 'Content-Type': 'application/json' }
          : {}),
        ...(options?.headers || {}),
      },
      credentials: 'include',
    });

    if (!response.ok) {
      // Handle auth errors specifically
      if (response.status === 401 || response.status === 403) {
        console.error('Authentication error accessing documents');
        // Don't throw an error that would disrupt the page - just return empty data
        if (Array.isArray([])) {
          return [] as unknown as T;
        }
        return {} as T;
      }

      throw new ApiError(
        `API request failed: ${response.statusText}`,
        response.status
      );
    }

    // Check if the response is JSON
    const contentType = response.headers.get('content-type');
    if (contentType && contentType.includes('application/json')) {
      return await response.json();
    }

    // For non-JSON responses (like blob downloads)
    return response as unknown as T;
  } catch (error) {
    if (error instanceof ApiError) {
      throw error;
    }
    // For network errors, return empty data rather than throwing
    console.error('Network error fetching documents:', error);
    if (Array.isArray([])) {
      return [] as unknown as T;
    }
    return {} as T;
  }
}

// Documents API
export const documentsApi = {
  // Get all documents with filter options
  getAll: async (filters?: Record<string, any>): Promise<Document[]> => {
    try {
      let queryString = '';
      if (filters) {
        const params = new URLSearchParams();
        Object.entries(filters).forEach(([key, value]) => {
          if (value !== undefined && value !== null) {
            params.append(key, String(value));
          }
        });
        queryString = params.toString();
        if (queryString) {
          queryString = `?${queryString}`;
        }
      }
      return fetchDocumentsApi<Document[]>(
        `/documents/documents/${queryString}`
      );
    } catch (error) {
      console.error('Error fetching documents:', error);
      return [];
    }
  },

  // Get invoice documents
  getInvoiceDocuments: async (): Promise<Document[]> => {
    try {
      return fetchDocumentsApi<Document[]>('/invoicing/documents/');
    } catch (error) {
      console.error('Error fetching invoice documents:', error);
      return [];
    }
  },

  // Get advance documents
  getAdvanceDocuments: async (): Promise<Document[]> => {
    try {
      return fetchDocumentsApi<Document[]>('/invoicing/advance-documents/');
    } catch (error) {
      console.error('Error fetching advance documents:', error);
      return [];
    }
  },

  // Get document by ID
  getById: async (id: string): Promise<Document> => {
    return fetchDocumentsApi<Document>(`/documents/documents/${id}/`);
  },

  // Create a new document
  create: async (document: CreateDocumentData): Promise<Document> => {
    // Use FormData for file uploads
    const formData = new FormData();
    formData.append('file', document.file);
    formData.append('title', document.title);
    formData.append('document_type', document.document_type);
    if (document.description) {
      formData.append('description', document.description);
    }

    return fetchDocumentsApi<Document>('/documents/documents/', {
      method: 'POST',
      body: formData,
    });
  },

  // Update a document (metadata only, not the file)
  update: async (
    id: string,
    document: Partial<Document>
  ): Promise<Document> => {
    return fetchDocumentsApi<Document>(`/documents/documents/${id}/`, {
      method: 'PATCH',
      body: JSON.stringify(document),
    });
  },

  // Delete a document
  delete: async (id: string): Promise<void> => {
    return fetchDocumentsApi<void>(`/documents/documents/${id}/`, {
      method: 'DELETE',
    });
  },

  // Download a document
  download: async (id: string): Promise<Blob> => {
    try {
      // Check if it's an invoice document (UUIDs used in both invoices and documents)
      let isInvoice = false;
      try {
        // Try to get document from documents API first
        const docResponse = await fetch(
          `${API_URL}/documents/documents/${id}/`,
          {
            credentials: 'include',
          }
        );

        // If not found, it's probably an invoice document
        if (!docResponse.ok && docResponse.status === 404) {
          isInvoice = true;
        }
      } catch (error) {
        console.error('Error checking document type:', error);
        // If we can't determine, default to regular document
      }

      // Use the appropriate endpoint
      const endpoint = isInvoice
        ? `${API_URL}/invoicing/invoices/${id}/download/`
        : `${API_URL}/documents/documents/${id}/download/`;

      const response = await fetch(endpoint, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new ApiError('Failed to download document', response.status);
      }

      return await response.blob();
    } catch (error) {
      console.error('Error downloading document:', error);
      throw new ApiError('Failed to download document', 500);
    }
  },
};
