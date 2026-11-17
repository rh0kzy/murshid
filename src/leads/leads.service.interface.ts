import type { LeadPipelineStatusValue, LeadListFilters, LeadRecord, LeadUpsertInput, LeadUpsertResult } from './leads.types';

export interface LeadsService {
  /** Create or merge the lead for (tenant, phone). Never overwrites known values with empty ones. */
  upsert(tenantId: string, input: LeadUpsertInput): Promise<LeadUpsertResult>;

  /** Agent-managed pipeline status. */
  setStatus(tenantId: string, leadId: string, status: LeadPipelineStatusValue): Promise<boolean>;

  list(tenantId: string, filters: LeadListFilters): Promise<LeadRecord[]>;
  get(tenantId: string, leadId: string): Promise<LeadRecord | null>;
  addNote(tenantId: string, leadId: string, body: string): Promise<{ id: string } | null>;

  /** Delete all lead data for a customer phone within tenant (privacy). Returns count deleted. */
  deleteByPhone(tenantId: string, phone: string): Promise<number>;
}
