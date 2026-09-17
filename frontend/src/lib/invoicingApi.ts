import { ApiError } from './api';
import { uuid } from '@/lib/utils';
import { API_BASE } from '@/lib/config';

// Base URL for API requests
const API_URL = API_BASE;

// Function to get the auth token - cookies are used in this app, so this is a placeholder
function getToken(): string {
  // This app uses HttpOnly cookies for auth, so no token to extract
  // This function exists for compatibility with the fetch API pattern
  return '';
}

// Extended RequestInit interface to include isFormData
interface ExtendedRequestInit extends RequestInit {
  isFormData?: boolean;
}

// Types for invoicing system
export interface Currency {
  code: string;
  name: string;
  symbol: string;
  decimal_places?: number;
  active?: boolean;
}

export interface BankAccount {
  id?: string;
  code?: string;
  name?: string;
  account_number: string;
  account_name?: string;
  bank_name: string;
  swift_code?: string;
  iban?: string;
  branch?: string;
  branch_code?: string;
  routing_number?: string;
  account_type?: string;
  currency?: string;
  currency_details?: Currency;
  is_default?: boolean;
  is_default_account?: boolean;
  is_active?: boolean;
}

export interface InvoiceLine {
  id?: string;
  line_no: number;
  code_art: string;
  gl_account: string;
  qty: number;
  unit_price: number;
  tva: number;
  amount_ht: number;
}

export interface Invoice {
  id: string;
  code_tiers: string;
  currency: string;
  currency_details?: Currency;
  fx_rate: number;
  total_ht: number;
  total_ttc: number;
  status: string;
  status_display?: string;
  created_by: number;
  created_by_name?: string;
  created_at: string;
  invoice_date: string;
  invoice_number: string;
  remaining_amount: number;
  lines: InvoiceLine[];
}

export interface CreateInvoiceData {
  code_tiers: string;
  currency: string;
  fx_rate: number;
  invoice_date: string;
  invoice_number: string;
  lines: InvoiceLine[];
  document_type?: string;
  document?: File;
}

export interface Advance {
  id: string;
  code_tiers: string;
  currency: string;
  currency_details?: Currency;
  fx_rate: number;
  amount: number;
  remaining_amount: number;
  status: string;
  status_display?: string;
  created_by: number;
  created_at: string;
  reference: string;
}

export interface PaymentLine {
  id?: string;
  invoice: string;
  invoice_details?: {
    invoice_number: string;
    total_ttc: number;
    remaining_amount: number;
    currency: string;
  };
  amount_applied: number;
  inv_fx_rate: number;
  advance?: string;
}

export interface PaymentBatch {
  id: string;
  batch_number?: string;
  code_tiers: string;
  currency: string;
  currency_details?: Currency;
  fx_rate: number;
  total_amount: number;
  bank_account: string;
  payment_date: string;
  status: string;
  status_display?: string;
  type: string;
  description?: string;
  created_by: number;
  created_at: string;
  payment_lines?: PaymentLine[];
  lines?: PaymentLine[];
  export_date?: string;
  invoice_count?: number;
  company_bank_account?: string;
  supplier_bank_account?: string;
  company_bank_account_details?: BankAccount;
  supplier_bank_account_details?: BankAccount;
}

export interface CreatePaymentBatchData {
  code_tiers: string;
  currency: string;
  fx_rate: number;
  bank_account: string;
  company_bank_account?: string;
  payment_date: string;
  type: 'single' | 'batch';
}

export interface AddInvoiceToPaymentData {
  invoice_id: string;
  amount_applied: number;
}

export interface PaymentData {
  invoice_id: string;
  amount_applied: number;
  apply_advance: boolean;
  advance_amount: number;
}

// Add this interface to describe the status history data
export interface StatusHistoryEntry {
  id: string;
  from_status: string;
  to_status: string;
  changed_at: string;
  changed_by: string | null;
}

// Add GLAccount interface after the StatusHistoryEntry interface
export interface GLAccount {
  code: string;
  name: string;
  description?: string;
  type: 'asset' | 'liability' | 'equity' | 'revenue' | 'expense';
  account_class: string;
  subclass?: string;
  is_active: boolean;
  allow_posting: boolean;
  parent_account?: {
    code: string;
    name: string;
  };
  parent_account_code?: string;
  level: number;
}

// Add VATRate interface
export interface VATRate {
  code: string;
  name: string;
  description?: string;
  rate: number;
  gl_account?: string;
  is_active: boolean;
  country?: string;
  applicable_for_sales: boolean;
  applicable_for_purchases: boolean;
  is_default: boolean;
  is_reduced: boolean;
  is_exempt: boolean;
  is_zero_rated: boolean;
  effective_date?: string;
  expiry_date?: string;
  created_at?: string;
  updated_at?: string;
}

// Helper function for API requests
export async function fetchInvoicingApi<T>(
  url: string,
  options?: ExtendedRequestInit
): Promise<T> {
  // Don't set Content-Type header when sending FormData
  // Let browser set it automatically with correct boundary
  const isFormData = options?.body instanceof FormData;

  const headers = isFormData
    ? { ...options?.headers }
    : {
        'Content-Type': 'application/json',
        ...options?.headers,
      };

  try {
    console.log(`API Request to ${url}`, {
      method: options?.method || 'GET',
      body: options?.body ? (isFormData ? 'FormData' : options.body) : null,
    });

    const response = await fetch(`${url}`, {
      ...options,
      headers,
      credentials: 'include', // Important for cookies
    });

    // Check if the response is successful
    if (!response.ok) {
      const status = response.status;

      // Try to parse error message
      let errorMessage = 'API request failed';
      let errorDetails = null;
      try {
        const errorData = await response.json();
        console.log('API Error Response:', errorData);
        errorMessage = errorData.message || errorData.detail || errorMessage;
        errorDetails = errorData;
      } catch (e) {
        // If error parsing fails, use default message
        console.log('Failed to parse error response:', e);
      }

      console.error(
        `API Error (${status}) on ${url}:`,
        errorMessage,
        errorDetails
      );

      // Create a custom error object that includes both message and details
      const apiError = new ApiError(errorMessage, status);
      // Attach the error details as a property
      apiError.errorDetails = errorDetails;
      throw apiError;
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

// Currencies API
export const currenciesApi = {
  // Get all currencies
  getAll: async (activeOnly = false): Promise<Currency[]> => {
    const queryParams = activeOnly ? '?active=true' : '';
    return fetchInvoicingApi<Currency[]>(
      `${API_URL}/api/invoicing/currencies/${queryParams}`
    );
  },

  // Get currency by code
  getByCode: async (code: string): Promise<Currency> => {
    return fetchInvoicingApi<Currency>(
      `${API_URL}/api/invoicing/currencies/${code}/`
    );
  },

  // Create currency (admin only)
  create: async (currency: Currency): Promise<Currency> => {
    return fetchInvoicingApi<Currency>(`${API_URL}/api/invoicing/currencies/`, {
      method: 'POST',
      body: JSON.stringify(currency),
    });
  },

  // Update currency (admin only)
  update: async (
    code: string,
    currency: Partial<Currency>
  ): Promise<Currency> => {
    return fetchInvoicingApi<Currency>(
      `${API_URL}/api/invoicing/currencies/${code}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(currency),
      }
    );
  },

  // Delete currency (admin only)
  delete: async (code: string): Promise<void> => {
    return fetchInvoicingApi<void>(
      `${API_URL}/api/invoicing/currencies/${code}/`,
      {
        method: 'DELETE',
      }
    );
  },
};

// Invoices API
export const invoicesApi = {
  // Get all invoices with filter options
  getAll: async (filters?: Record<string, any>): Promise<Invoice[]> => {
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
    return fetchInvoicingApi<Invoice[]>(
      `${API_URL}/api/invoicing/invoices/${queryString}`
    );
  },

  // Get invoice by ID
  getById: async (id: string): Promise<Invoice> => {
    return fetchInvoicingApi<Invoice>(
      `${API_URL}/api/invoicing/invoices/${id}/`
    );
  },

  // Create invoice (assistant)
  create: async (invoice: CreateInvoiceData | FormData): Promise<Invoice> => {
    // Check if we're dealing with FormData
    if (invoice instanceof FormData) {
      return fetchInvoicingApi<Invoice>(`${API_URL}/api/invoicing/invoices/`, {
        method: 'POST',
        body: invoice,
      });
    }

    // Otherwise handle as CreateInvoiceData
    if (invoice.document) {
      const formData = new FormData();

      // Add document and document_type
      formData.append('document', invoice.document);
      if (invoice.document_type) {
        formData.append('document_type', invoice.document_type);
      }

      // Add other fields
      formData.append('code_tiers', invoice.code_tiers);
      formData.append('currency', invoice.currency);
      formData.append('fx_rate', invoice.fx_rate.toString());
      formData.append('invoice_date', invoice.invoice_date);
      formData.append('invoice_number', invoice.invoice_number);

      // Add lines as JSON string
      formData.append('lines', JSON.stringify(invoice.lines));

      return fetchInvoicingApi<Invoice>(`${API_URL}/api/invoicing/invoices/`, {
        method: 'POST',
        body: formData,
      });
    } else {
      // Regular JSON request without document
      return fetchInvoicingApi<Invoice>(`${API_URL}/api/invoicing/invoices/`, {
        method: 'POST',
        body: JSON.stringify(invoice),
      });
    }
  },

  // Update invoice (for draft invoices only)
  update: async (
    id: string,
    invoice: Partial<CreateInvoiceData>
  ): Promise<Invoice> => {
    return fetchInvoicingApi<Invoice>(
      `${API_URL}/api/invoicing/invoices/${id}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(invoice),
      }
    );
  },

  // Delete invoice (for draft invoices only)
  delete: async (id: string): Promise<void> => {
    return fetchInvoicingApi<void>(`${API_URL}/api/invoicing/invoices/${id}/`, {
      method: 'DELETE',
    });
  },

  // Validate invoice (accountant)
  validate: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/invoices/${id}/validate/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  // Approve invoice (manager)
  approve: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/invoices/${id}/approve/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  // Send back invoice to draft (accountant)
  sendBack: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/invoices/${id}/send_back/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  // Post invoice (accountant)
  post: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/invoices/${id}/post/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  // Get payment history for an invoice
  getPaymentHistory: async (id: string): Promise<any> => {
    return fetchInvoicingApi<any>(
      `${API_URL}/api/invoicing/invoices/${id}/payment_history/`
    );
  },

  // Mark invoice as partially paid (treasury)
  markPaidPartial: async (
    id: string,
    paymentData: {
      payment_date: string;
      payment_method: string;
      reference_number?: string;
      amount: number;
      notes?: string;
    }
  ): Promise<{
    status: string;
    payment_id: string;
    remaining_amount: number;
  }> => {
    return fetchInvoicingApi<{
      status: string;
      payment_id: string;
      remaining_amount: number;
    }>(`${API_URL}/api/invoicing/invoices/${id}/mark_paid_partial/`, {
      method: 'PATCH',
      body: JSON.stringify(paymentData),
    });
  },

  // Mark invoice as fully paid (treasury)
  markPaidFull: async (
    id: string,
    paymentData: {
      payment_date: string;
      payment_method: string;
      reference_number?: string;
      amount: number;
      notes?: string;
    }
  ): Promise<{ status: string; payment_id: string }> => {
    return fetchInvoicingApi<{ status: string; payment_id: string }>(
      `${API_URL}/api/invoicing/invoices/${id}/mark_paid_full/`,
      {
        method: 'PATCH',
        body: JSON.stringify(paymentData),
      }
    );
  },
};

// Advances API
export const advancesApi = {
  // Get all advances with filter options
  getAll: async (filters?: Record<string, any>): Promise<Advance[]> => {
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
    return fetchInvoicingApi<Advance[]>(
      `${API_URL}/api/invoicing/advances/${queryString}`
    );
  },

  // Get advance by ID
  getById: async (id: string): Promise<Advance> => {
    return fetchInvoicingApi<Advance>(
      `${API_URL}/api/invoicing/advances/${id}/`
    );
  },

  // Create advance
  create: async (advance: any): Promise<Advance> => {
    return fetchInvoicingApi<Advance>(`${API_URL}/api/invoicing/advances/`, {
      method: 'POST',
      body: JSON.stringify(advance),
    });
  },

  // Update advance
  update: async (id: string, advance: Partial<Advance>): Promise<Advance> => {
    return fetchInvoicingApi<Advance>(
      `${API_URL}/api/invoicing/advances/${id}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(advance),
      }
    );
  },

  // Delete advance
  delete: async (id: string): Promise<void> => {
    return fetchInvoicingApi<void>(`${API_URL}/api/invoicing/advances/${id}/`, {
      method: 'DELETE',
    });
  },

  // Validate advance
  validate: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/advances/${id}/validate/`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
  },

  // Approve advance
  approve: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/advances/${id}/approve/`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
  },

  // Post advance
  post: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/advances/${id}/post/`,
      {
        method: 'POST',
        body: JSON.stringify({}),
      }
    );
  },
};

// Reports API
export const reportsApi = {
  // Get unpaid invoices report
  getUnpaidInvoices: async (
    filters?: Record<string, any>
  ): Promise<Invoice[]> => {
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
    return fetchInvoicingApi<Invoice[]>(
      `${API_URL}/api/invoicing/reports/unpaid/${queryString}`
    );
  },

  // Download unpaid invoices Excel report
  downloadUnpaidInvoicesExcel: async (filters?: Record<string, any>) => {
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

    // Direct browser to download file using a link
    window.open(
      `${API_URL}/api/invoicing/reports/unpaid-excel/${queryString}`,
      '_blank'
    );
  },
};

// Payments API
export const paymentsApi = {
  // Get all payment batches with filter options
  getAll: async (filters?: Record<string, any>): Promise<PaymentBatch[]> => {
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
    return fetchInvoicingApi<PaymentBatch[]>(
      `${API_URL}/api/invoicing/payments/${queryString}`
    );
  },

  // Get payment batch by ID
  getById: async (id: string): Promise<PaymentBatch> => {
    return fetchInvoicingApi<PaymentBatch>(
      `${API_URL}/api/invoicing/payments/${id}/`
    );
  },

  // Create payment batch
  create: async (payment: CreatePaymentBatchData): Promise<PaymentBatch> => {
    return fetchInvoicingApi<PaymentBatch>(
      `${API_URL}/api/invoicing/payments/`,
      {
        method: 'POST',
        body: JSON.stringify(payment),
      }
    );
  },

  // Update payment batch
  update: async (
    id: string,
    payment: Partial<PaymentBatch>
  ): Promise<PaymentBatch> => {
    return fetchInvoicingApi<PaymentBatch>(
      `${API_URL}/api/invoicing/payments/${id}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(payment),
      }
    );
  },

  // Delete payment batch
  delete: async (id: string): Promise<void> => {
    return fetchInvoicingApi<void>(`${API_URL}/api/invoicing/payments/${id}/`, {
      method: 'DELETE',
    });
  },

  // Add invoice to payment batch
  addInvoice: async (
    id: string,
    data: AddInvoiceToPaymentData
  ): Promise<PaymentBatch> => {
    return fetchInvoicingApi<PaymentBatch>(
      `${API_URL}/api/invoicing/payments/${id}/add_invoice/`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  // Send payment batch to bank
  send: async (
    id: string,
    companyBankId?: string,
    supplierBankId?: string
  ): Promise<{ status: string }> => {
    const payload: Record<string, any> = {};

    // Include bank account IDs if provided
    if (companyBankId) {
      payload.company_bank_account = companyBankId;
    }

    if (supplierBankId) {
      payload.supplier_bank_account = supplierBankId;
    }

    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/payments/${id}/send/`,
      {
        method: 'PATCH',
        body: JSON.stringify(payload),
      }
    );
  },

  // Mark payment batch as processing
  markProcessing: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/payments/${id}/mark_processing/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  markPaid: async (id: string, fxRate?: number): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/payments/${id}/mark_paid/`,
      {
        method: 'PATCH',
        body: JSON.stringify(fxRate ? { fx_rate: fxRate } : {}),
      }
    );
  },

  // Post payment batch to accounting
  post: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/payments/${id}/post/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  // Validate payment batch
  validate: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/payments/${id}/validate/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  // Approve payment batch
  approve: async (id: string): Promise<{ status: string }> => {
    return fetchInvoicingApi<{ status: string }>(
      `${API_URL}/api/invoicing/payments/${id}/approve/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  // Export payment batch to file
  export: async (id: string): Promise<{ export_date: string }> => {
    return fetchInvoicingApi<{ export_date: string }>(
      `${API_URL}/api/invoicing/payments/${id}/export/`,
      {
        method: 'PATCH',
        body: JSON.stringify({}),
      }
    );
  },

  // Download payment batch as CSV
  downloadCSV: async (id: string) => {
    // Direct browser to download file using a link
    window.open(
      `${API_URL}/api/invoicing/payments/${id}/download-csv/`,
      '_blank'
    );
  },

  // Download payment order PDF
  downloadPDF: async (
    id: string,
    companyBankId?: string,
    supplierBankId?: string
  ): Promise<Blob> => {
    // Include bank account IDs as query parameters if provided
    let url = `${API_URL}/api/invoicing/payments/${id}/pdf/`;
    const params = new URLSearchParams();

    if (companyBankId) {
      params.append('company_bank_account', companyBankId);
    }

    if (supplierBankId) {
      params.append('supplier_bank_account', supplierBankId);
    }

    if (params.toString()) {
      url += `?${params.toString()}`;
    }

    const response = await fetch(url, {
      method: 'GET',
      credentials: 'include', // Include cookies for authentication
    });

    if (!response.ok) {
      throw new Error('Failed to download PDF');
    }

    return response.blob();
  },

  // Get PDF URL for viewing in app (without downloading)
  getPDFViewUrl: async (
    id: string,
    companyBankId?: string,
    supplierBankId?: string
  ): Promise<string> => {
    const pdfBlob = await paymentsApi.downloadPDF(
      id,
      companyBankId,
      supplierBankId
    );
    // Create a URL for the blob that can be used for viewing
    return window.URL.createObjectURL(pdfBlob);
  },

  // Get existing PDF URL without generating a new file
  getExistingPDFUrl: async (id: string): Promise<string> => {
    // Use a different endpoint that retrieves the existing PDF without regenerating
    const url = `${API_URL}/api/invoicing/payments/${id}/existing-pdf/`;

    const response = await fetch(url, {
      method: 'GET',
      credentials: 'include', // Include cookies for authentication
    });

    if (!response.ok) {
      throw new Error('Failed to retrieve existing PDF');
    }

    const pdfBlob = await response.blob();
    // Create a URL for the blob that can be used for viewing
    return window.URL.createObjectURL(pdfBlob);
  },

  // Get existing DOCX URL without generating a new file
  getExistingDOCXUrl: async (id: string): Promise<string> => {
    // Use a different endpoint that retrieves the existing DOCX without regenerating
    const url = `${API_URL}/api/invoicing/payments/${id}/existing-docx/`;

    const response = await fetch(url, {
      method: 'GET',
      credentials: 'include', // Include cookies for authentication
    });

    if (!response.ok) {
      throw new Error('Failed to retrieve existing DOCX');
    }

    const docxBlob = await response.blob();
    // Create a URL for the blob that can be used for viewing or downloading
    return window.URL.createObjectURL(docxBlob);
  },

  // Create payment batch from selected invoices
  createPaymentBatch: async (
    invoiceIds: string[],
    paymentData?: PaymentData[]
  ): Promise<any> => {
    console.log('Creating payment batch with invoice IDs:', invoiceIds);
    const payload: Record<string, any> = {
      invoice_ids: invoiceIds,
      payment_date: new Date().toISOString().split('T')[0], // Today's date in YYYY-MM-DD format
    };

    // Include payment data if provided
    if (paymentData && paymentData.length > 0) {
      payload.payment_data = paymentData;
    }

    console.log('Payment batch request payload:', payload);

    return fetchInvoicingApi<any>(
      `${API_URL}/api/invoicing/create-payment-batch/`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  },

  getCompanyBankAccounts: async () => {
    const response = await fetchInvoicingApi<any[]>(
      `${API_URL}/api/invoicing/company-bank-accounts/`
    );
    return response;
  },

  getSupplierBankDetails: async (supplierCode: string) => {
    const response = await fetchInvoicingApi<any>(
      `${API_URL}/api/invoicing/supplier-bank-accounts/by_supplier?supplier_code=${supplierCode}`
    );
    return response;
  },
};

// Define the Notification interface
export interface Notification {
  _id: string;
  content: string;
  created_at: string;
  read: boolean;
  notification_type: string;
  action?: string;
  payload?: any;
}

// Mock data for notifications when the real API is unavailable
const mockNotifications: Notification[] = [
  {
    _id: uuid(),
    content: 'Your invoice #INV-2023-001 has been approved',
    created_at: new Date(Date.now() - 1000 * 60 * 30).toISOString(), // 30 minutes ago
    read: false,
    notification_type: 'invoice',
    payload: {
      invoice_id: '123456',
      current_status: 'approved',
    },
  },
  {
    _id: uuid(),
    content: 'Payment received for invoice #INV-2023-002',
    created_at: new Date(Date.now() - 1000 * 60 * 120).toISOString(), // 2 hours ago
    read: true,
    notification_type: 'payment',
    payload: {
      payment_id: '789012',
      amount: 1250.0,
      currency: 'USD',
    },
  },
  {
    _id: uuid(),
    content: 'System maintenance scheduled for tonight at 2:00 AM',
    created_at: new Date(Date.now() - 1000 * 60 * 60 * 6).toISOString(), // 6 hours ago
    read: false,
    notification_type: 'system',
    payload: {
      maintenance_id: 'MAINT-2023-05',
      duration: '2 hours',
    },
  },
];

// Notifications API implementation
export const notificationsApi = {
  async getAll(): Promise<Notification[]> {
    try {
      const response = await fetchInvoicingApi<{ data: Notification[] }>(
        '/notifications/feed'
      );
      return response.data || [];
    } catch (error) {
      console.warn('Falling back to mock notifications data');
      return mockNotifications;
    }
  },

  async getUnreadCount(): Promise<{ count: number }> {
    try {
      const response = await fetchInvoicingApi<{ data: { count: number } }>(
        '/notifications/unseen'
      );
      return { count: response.data?.count || 0 };
    } catch (error) {
      console.warn('Falling back to mock unread count');
      return { count: mockNotifications.filter((n) => !n.read).length };
    }
  },

  async markAsRead(notificationId: string): Promise<void> {
    try {
      await fetchInvoicingApi(`/notifications/${notificationId}/read`, {
        method: 'POST',
      });
    } catch (error) {
      console.warn('Mock: Marking notification as read locally');
      const notification = mockNotifications.find(
        (n) => n._id === notificationId
      );
      if (notification) {
        notification.read = true;
      }
    }
  },

  async markAllAsRead(): Promise<void> {
    try {
      // This endpoint might not exist yet
      await fetchInvoicingApi('/notifications/mark-all-read', {
        method: 'POST',
      });
    } catch (error) {
      console.warn('Mock: Marking all notifications as read locally');
      mockNotifications.forEach((n) => {
        n.read = true;
      });
    }
  },

  async delete(notificationId: string): Promise<void> {
    try {
      // This endpoint might not exist yet
      await fetchInvoicingApi(`/notifications/${notificationId}`, {
        method: 'DELETE',
      });
    } catch (error) {
      console.warn('Mock: Deleting notification locally');
      const index = mockNotifications.findIndex(
        (n) => n._id === notificationId
      );
      if (index !== -1) {
        mockNotifications.splice(index, 1);
      }
    }
  },
};

// Supplier interface
export interface Supplier {
  code: string;
  legal_name: string;
  vat_number?: string;
  address_street?: string;
  address_city?: string;
  address_postal_code?: string;
  address_country?: string;
  currency: string;
  default_gl?: string;
  payment_terms: number;
  payment_terms_eom?: boolean;
  credit_limit?: number;
  default_bank_account_id?: string;
  default_contact_id?: string;
  category?: string;
  industry?: string;
  website?: string;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface SupplierContact {
  id: string;
  supplier: string;
  is_primary: boolean;
  first_name: string;
  last_name: string;
  position?: string;
  department?: string;
  email?: string;
  phone?: string;
  mobile?: string;
  preferred_language?: string;
  preferred_contact_method?: string;
  is_active: boolean;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface SupplierBankAccount {
  id: string;
  supplier: string;
  is_default: boolean;
  account_name: string;
  account_number: string;
  bank_name: string;
  branch?: string;
  currency: string;
  swift_code?: string;
  iban?: string;
  routing_number?: string;
  bank_address?: string;
  is_active: boolean;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

// Suppliers API
export const suppliersApi = {
  async getAll(): Promise<Supplier[]> {
    return fetchInvoicingApi<Supplier[]>(`${API_URL}/api/invoicing/suppliers/`);
  },

  async get(code: string): Promise<Supplier> {
    return fetchInvoicingApi<Supplier>(
      `${API_URL}/api/invoicing/suppliers/${code}/`
    );
  },

  async create(data: Partial<Supplier>): Promise<Supplier> {
    return fetchInvoicingApi<Supplier>(`${API_URL}/api/invoicing/suppliers/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  async update(code: string, data: Partial<Supplier>): Promise<Supplier> {
    return fetchInvoicingApi<Supplier>(
      `${API_URL}/api/invoicing/suppliers/${code}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
  },

  async delete(code: string): Promise<void> {
    return fetchInvoicingApi<void>(
      `${API_URL}/api/invoicing/suppliers/${code}/`,
      {
        method: 'DELETE',
      }
    );
  },

  // Batch import suppliers from file
  async batchImport(file: File): Promise<any> {
    const formData = new FormData();
    formData.append('file', file);
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/batch-import/suppliers/`,
      {
        method: 'POST',
        body: formData,
        isFormData: true,
      }
    );
  },

  // Supplier Contacts API
  async getContacts(code: string): Promise<SupplierContact[]> {
    return fetchInvoicingApi<SupplierContact[]>(
      `${API_URL}/api/invoicing/suppliers/${code}/contacts/`
    );
  },

  async getContact(code: string, contactId: string): Promise<SupplierContact> {
    return fetchInvoicingApi<SupplierContact>(
      `${API_URL}/api/invoicing/suppliers/${code}/contacts/${contactId}/`
    );
  },

  async createContact(
    code: string,
    data: Partial<SupplierContact>
  ): Promise<SupplierContact> {
    return fetchInvoicingApi<SupplierContact>(
      `${API_URL}/api/invoicing/suppliers/${code}/contacts/`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  async updateContact(
    code: string,
    contactId: string,
    data: Partial<SupplierContact>
  ): Promise<SupplierContact> {
    return fetchInvoicingApi<SupplierContact>(
      `${API_URL}/api/invoicing/suppliers/${code}/contacts/${contactId}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
  },

  async deleteContact(code: string, contactId: string): Promise<void> {
    return fetchInvoicingApi<void>(
      `${API_URL}/api/invoicing/suppliers/${code}/contacts/${contactId}/`,
      {
        method: 'DELETE',
      }
    );
  },

  // Supplier Bank Accounts API
  async getBankAccounts(code: string): Promise<SupplierBankAccount[]> {
    return fetchInvoicingApi<SupplierBankAccount[]>(
      `${API_URL}/api/invoicing/suppliers/${code}/bank-accounts/`
    );
  },

  async getBankAccount(
    code: string,
    bankAccountId: string
  ): Promise<SupplierBankAccount> {
    return fetchInvoicingApi<SupplierBankAccount>(
      `${API_URL}/api/invoicing/suppliers/${code}/bank-accounts/${bankAccountId}/`
    );
  },

  async createBankAccount(
    code: string,
    data: Partial<SupplierBankAccount>
  ): Promise<SupplierBankAccount> {
    return fetchInvoicingApi<SupplierBankAccount>(
      `${API_URL}/api/invoicing/suppliers/${code}/bank-accounts/`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      }
    );
  },

  async updateBankAccount(
    code: string,
    bankAccountId: string,
    data: Partial<SupplierBankAccount>
  ): Promise<SupplierBankAccount> {
    return fetchInvoicingApi<SupplierBankAccount>(
      `${API_URL}/api/invoicing/suppliers/${code}/bank-accounts/${bankAccountId}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
  },

  async deleteBankAccount(code: string, bankAccountId: string): Promise<void> {
    return fetchInvoicingApi<void>(
      `${API_URL}/api/invoicing/suppliers/${code}/bank-accounts/${bankAccountId}/`,
      {
        method: 'DELETE',
      }
    );
  },
};


// Append query parameters to a path or absolute URL (works with a relative API base)
function withQuery(path: string, params?: Record<string, unknown>): string {
  if (!params) return path;
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null) qs.append(key, String(value));
  });
  const query = qs.toString();
  return query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path;
}

// GL Accounts API
export const glAccountsApi = {
  getAll: async (params?: Record<string, any>): Promise<GLAccount[]> => {
    return fetchInvoicingApi(withQuery(`${API_URL}/api/invoicing/gl-accounts/`, params));
  },

  // Get GL account by code
  getOne: async (code: string): Promise<GLAccount> => {
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/gl-accounts/${encodeURIComponent(code)}/`
    );
  },

  getById: async (id: number): Promise<GLAccount> => {
    return fetchInvoicingApi(`${API_URL}/api/invoicing/gl-accounts/${id}/`);
  },

  getExpenseAccounts: async (): Promise<GLAccount[]> => {
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/gl-accounts/expense-accounts/`
    );
  },

  create: async (data: GLAccount): Promise<GLAccount> => {
    return fetchInvoicingApi(`${API_URL}/api/invoicing/gl-accounts/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  update: async (
    code: string,
    data: Partial<GLAccount>
  ): Promise<GLAccount> => {
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/gl-accounts/${encodeURIComponent(code)}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
  },

  delete: async (code: string): Promise<void> => {
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/gl-accounts/${encodeURIComponent(code)}/`,
      {
        method: 'DELETE',
      }
    );
  },

  // Batch import GL accounts from file
  batchImport: async (file: File): Promise<any> => {
    const formData = new FormData();
    formData.append('file', file);
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/batch-import/gl-accounts/`,
      {
        method: 'POST',
        body: formData,
        isFormData: true,
      }
    );
  },
};

// Status History API
export const statusHistoryApi = {
  getHistory: async (
    modelType: 'invoice' | 'payment' | 'advance',
    objectId: string
  ): Promise<StatusHistoryEntry[]> => {
    return fetchInvoicingApi<StatusHistoryEntry[]>(
      `${API_URL}/api/invoicing/status-history/${modelType}/${objectId}/`
    );
  },

  // New method to get history for multiple objects in one request
  getBulkHistory: async (
    objectIds: { type: 'invoice' | 'payment' | 'advance'; id: string }[]
  ): Promise<Record<string, StatusHistoryEntry[]>> => {
    return fetchInvoicingApi<Record<string, StatusHistoryEntry[]>>(
      `${API_URL}/api/invoicing/status-history/bulk/`,
      {
        method: 'POST',
        body: JSON.stringify({ object_ids: objectIds }),
      }
    );
  },
};

// Articles API
export const articlesApi = {
  // Get all articles with filter options
  getAll: async (filters?: Record<string, any>): Promise<any[]> => {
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
    return fetchInvoicingApi<any[]>(
      `${API_URL}/api/invoicing/articles/${queryString}`
    );
  },

  // Get article by code
  getByCode: async (code: string): Promise<any> => {
    return fetchInvoicingApi<any>(
      `${API_URL}/api/invoicing/articles/${encodeURIComponent(code)}/`
    );
  },

  // Create article (admin/assistant only)
  create: async (article: any): Promise<any> => {
    return fetchInvoicingApi<any>(`${API_URL}/api/invoicing/articles/`, {
      method: 'POST',
      body: JSON.stringify(article),
    });
  },

  // Update article (admin/assistant only)
  update: async (code: string, article: any): Promise<any> => {
    return fetchInvoicingApi<any>(
      `${API_URL}/api/invoicing/articles/${encodeURIComponent(code)}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(article),
      }
    );
  },

  // Delete article (admin/assistant only)
  delete: async (code: string): Promise<void> => {
    return fetchInvoicingApi<void>(
      `${API_URL}/api/invoicing/articles/${encodeURIComponent(code)}/`,
      {
        method: 'DELETE',
      }
    );
  },

  // Batch import articles from file
  batchImport: async (file: File): Promise<any> => {
    const formData = new FormData();
    formData.append('file', file);
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/batch-import/articles/`,
      {
        method: 'POST',
        body: formData,
        isFormData: true,
      }
    );
  },
};

// VAT Rates API
export const vatRatesApi = {
  getAll: async (params?: Record<string, any>): Promise<VATRate[]> => {
    return fetchInvoicingApi(withQuery(`${API_URL}/api/invoicing/vat-rates/`, params));
  },

  get: async (code: string): Promise<VATRate> => {
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/vat-rates/${encodeURIComponent(code)}/`
    );
  },

  create: async (data: Partial<VATRate>): Promise<VATRate> => {
    return fetchInvoicingApi(`${API_URL}/api/invoicing/vat-rates/`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  update: async (code: string, data: Partial<VATRate>): Promise<VATRate> => {
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/vat-rates/${encodeURIComponent(code)}/`,
      {
        method: 'PATCH',
        body: JSON.stringify(data),
      }
    );
  },

  delete: async (code: string): Promise<void> => {
    return fetchInvoicingApi(
      `${API_URL}/api/invoicing/vat-rates/${encodeURIComponent(code)}/`,
      {
        method: 'DELETE',
      }
    );
  },
};

// Company interfaces
export interface Company {
  code: string;
  name: string;
  legal_name: string;
  tax_id: string;
  vat_number?: string;
  address_street?: string;
  address_city?: string;
  address_postal_code?: string;
  address_country?: string;
  website?: string;
  industry?: string;
  company_size?: string;
  year_founded?: number;
  default_currency: string;
  currency?: string;
  default_bank_account_code?: string;
  default_contact_id?: string;
  is_active: boolean;
}

export interface CompanyContact {
  id: string;
  company: string;
  is_primary: boolean;
  first_name: string;
  last_name: string;
  position?: string;
  department?: string;
  email?: string;
  phone?: string;
  mobile?: string;
  is_active: boolean;
  notes?: string;
  created_at?: string;
  updated_at?: string;
}

export interface CompanyBankAccount {
  code: string;
  name: string;
  company: string;
  account_number: string;
  gl_account?: string | null;
  gl_account_name?: string | null;
  bank_name: string;
  branch?: string;
  currency: string;
  swift_code?: string;
  bank_address_street?: string;
  bank_address_city?: string;
  bank_address_postal_code?: string;
  bank_address_country?: string;
  is_default_account: boolean;
  is_active: boolean;
  account_type?: string;
  contact_person?: string;
  contact_phone?: string;
  online_banking?: boolean;
  notes?: string;
  opening_date?: string;
  opening_balance?: number;
  last_reconciled?: string;
}

// Companies API
export const companiesApi = {
  async getAll(): Promise<Company[]> {
    return await fetchInvoicingApi<Company[]>(
      `${API_URL}/api/invoicing/companies/`
    );
  },

  async get(code: string): Promise<Company> {
    return await fetchInvoicingApi<Company>(
      `${API_URL}/api/invoicing/companies/${code}/`
    );
  },

  async create(data: Partial<Company>): Promise<Company> {
    return await fetchInvoicingApi<Company>(
      `${API_URL}/api/invoicing/companies/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }
    );
  },

  async update(code: string, data: Partial<Company>): Promise<Company> {
    return await fetchInvoicingApi<Company>(
      `${API_URL}/api/invoicing/companies/${code}/`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }
    );
  },

  async delete(code: string): Promise<void> {
    await fetchInvoicingApi<void>(
      `${API_URL}/api/invoicing/companies/${code}/`,
      {
        method: 'DELETE',
      }
    );
  },

  async getContacts(code: string): Promise<CompanyContact[]> {
    return await fetchInvoicingApi<CompanyContact[]>(
      `${API_URL}/api/invoicing/companies/${code}/contacts/`
    );
  },

  async getContact(code: string, contactId: string): Promise<CompanyContact> {
    return await fetchInvoicingApi<CompanyContact>(
      `${API_URL}/api/invoicing/companies/${code}/contacts/${contactId}/`
    );
  },

  async createContact(
    code: string,
    data: Partial<CompanyContact>
  ): Promise<CompanyContact> {
    return await fetchInvoicingApi<CompanyContact>(
      `${API_URL}/api/invoicing/companies/${code}/contacts/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }
    );
  },

  async updateContact(
    code: string,
    contactId: string,
    data: Partial<CompanyContact>
  ): Promise<CompanyContact> {
    return await fetchInvoicingApi<CompanyContact>(
      `${API_URL}/api/invoicing/companies/${code}/contacts/${contactId}/`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }
    );
  },

  async deleteContact(code: string, contactId: string): Promise<void> {
    await fetchInvoicingApi<void>(
      `${API_URL}/api/invoicing/companies/${code}/contacts/${contactId}/`,
      {
        method: 'DELETE',
      }
    );
  },

  async getBankAccounts(code: string): Promise<CompanyBankAccount[]> {
    return await fetchInvoicingApi<CompanyBankAccount[]>(
      `${API_URL}/api/invoicing/companies/${code}/bank-accounts/`
    );
  },

  async getBankAccount(
    code: string,
    bankAccountCode: string
  ): Promise<CompanyBankAccount> {
    return await fetchInvoicingApi<CompanyBankAccount>(
      `${API_URL}/api/invoicing/companies/${code}/bank-accounts/${bankAccountCode}/`
    );
  },

  async createBankAccount(
    code: string,
    data: Partial<CompanyBankAccount>
  ): Promise<CompanyBankAccount> {
    return await fetchInvoicingApi<CompanyBankAccount>(
      `${API_URL}/api/invoicing/companies/${code}/bank-accounts/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }
    );
  },

  async updateBankAccount(
    code: string,
    bankAccountCode: string,
    data: Partial<CompanyBankAccount>
  ): Promise<CompanyBankAccount> {
    return await fetchInvoicingApi<CompanyBankAccount>(
      `${API_URL}/api/invoicing/companies/${code}/bank-accounts/${bankAccountCode}/`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      }
    );
  },

  async deleteBankAccount(
    code: string,
    bankAccountCode: string
  ): Promise<void> {
    await fetchInvoicingApi<void>(
      `${API_URL}/api/invoicing/companies/${code}/bank-accounts/${bankAccountCode}/`,
      {
        method: 'DELETE',
      }
    );
  },
};

// Helper function to convert object to query string
const objectToQueryString = (obj: Record<string, any>): string => {
  const params = new URLSearchParams();
  Object.entries(obj).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      params.append(key, String(value));
    }
  });
  const queryString = params.toString();
  return queryString ? `?${queryString}` : '';
};

// Create API client
const apiClient = {
  async get<T>(url: string): Promise<T> {
    return fetchInvoicingApi<T>(`${API_URL}${url}`);
  },
  async post<T>(url: string, data: any): Promise<T> {
    return fetchInvoicingApi<T>(`${API_URL}${url}`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  async put<T>(url: string, data: any): Promise<T> {
    return fetchInvoicingApi<T>(`${API_URL}${url}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  async delete<T>(url: string): Promise<T> {
    return fetchInvoicingApi<T>(`${API_URL}${url}`, {
      method: 'DELETE',
    });
  },
};

// Define base invoice interface for the Payment interface
export interface BaseInvoice {
  code_tiers: string;
  currency: string;
  fx_rate: number;
  status: string;
  created_by: number;
  created_at: string;
}

// Double Entry Transactions Interface
export interface DoubleEntryParams {
  invoice_date_from?: string;
  invoice_date_to?: string;
  payment_date_from?: string;
  payment_date_to?: string;
  supplier_code?: string;
}

export interface DoubleEntryTransactionLine {
  gl_account: string;
  debit: number;
  credit: number;
  description: string;
  currency?: string;
  amount_currency?: number;
  exchange_rate?: number;
}

export interface DoubleEntryTransaction {
  date: string;
  description: string;
  reference: string;
  transaction_type: string;
  total_debit: number;
  total_credit: number;
  is_balanced: boolean;
  lines: DoubleEntryTransactionLine[];
}

export interface DoubleEntryTransactionsResponse {
  transactions: DoubleEntryTransaction[];
  summary: {
    transaction_count: number;
    total_debit: number;
    total_credit: number;
    is_balanced: boolean;
  };
}

// Accounting API
export const accountingApi = {
  // Get double entry transactions with optional filters
  async getDoubleEntryTransactions(
    params?: DoubleEntryParams
  ): Promise<DoubleEntryTransactionsResponse> {
    const queryParams = objectToQueryString(params || {});
    const url = `${API_URL}/api/invoicing/double-entry-transactions/${
      queryParams ? `?${queryParams}` : ''
    }`;

    return fetchInvoicingApi<DoubleEntryTransactionsResponse>(url);
  },

  // Get accounting export data in JSON format
  async getAccountingExport(
    params?: DoubleEntryParams
  ): Promise<DoubleEntryTransactionsResponse> {
    const queryParams = objectToQueryString(params || {});
    const url = `${API_URL}/api/invoicing/accounting-export/${
      queryParams ? `?${queryParams}` : ''
    }`;

    return fetchInvoicingApi<DoubleEntryTransactionsResponse>(url);
  },

  // Generate URL for Excel export
  getAccountingExportExcelUrl(params?: DoubleEntryParams): string {
    const queryParams = objectToQueryString(params || {});
    return `${API_URL}/api/invoicing/accounting-export-excel${queryParams}`;
  },
};

export default {
  currenciesApi,
  invoicesApi,
  paymentsApi,
  advancesApi,
  reportsApi,
  notificationsApi,
  suppliersApi,
  articlesApi,
  vatRatesApi,
  glAccountsApi,
  statusHistoryApi,
  accountingApi,
};
