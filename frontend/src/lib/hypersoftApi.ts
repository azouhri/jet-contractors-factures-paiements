import { API_BASE } from '@/lib/config';
import { fetchInvoicingApi } from './invoicingApi';

const BASE = `${API_BASE}/api/invoicing/hypersoft-sync`;

export type SyncStatus = 'running' | 'done' | 'failed';

export interface SyncRun {
  id: string;
  kind: 'analyse' | 'import';
  status: SyncStatus;
  source_path: string;
  accounting_only?: boolean;
  folder: string;
  step: string;
  message: string;
  summary: Record<string, any>;
  analysis: string | null;
  created_by_name: string;
  created_at: string;
  finished_at: string | null;
  has_report: boolean;
  imported: boolean;
}

export interface SyncOverview {
  config: {
    source_configured: boolean;
    source_dir: string;
    folders: string[];
    current_folder: string | null;
  };
  runs: SyncRun[];
}

/** Error text sent by the API ({"error": "..."}), else the generic message. */
export function syncErrorMessage(error: any, fallback: string): string {
  return error?.errorDetails?.error || error?.errorDetails?.detail || error?.message || fallback;
}

export const hypersoftApi = {
  overview: () => fetchInvoicingApi<SyncOverview>(`${BASE}/`),

  get: (id: string) => fetchInvoicingApi<SyncRun>(`${BASE}/${id}/`),

  analyse: (path: string, accountingOnly = false) =>
    fetchInvoicingApi<SyncRun>(`${BASE}/analyser/`, {
      method: 'POST',
      body: JSON.stringify({ chemin: path, comptabilite_seulement: accountingOnly }),
    }),

  importAnalysis: (analysisId: string) =>
    fetchInvoicingApi<SyncRun>(`${BASE}/${analysisId}/importer/`, { method: 'POST' }),

  downloadReport: async (run: SyncRun) => {
    const response = await fetch(`${BASE}/${run.id}/rapport/`, { credentials: 'include' });
    if (!response.ok) throw new Error('report');
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `synchro_${run.folder || 'hypersoft'}_${run.kind}.xlsx`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  },
};
