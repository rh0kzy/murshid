import type { LeadRecord, LeadUpsertInput } from './leads.types';

/**
 * Lead persistence and status evolution. TODO(leads): scoring rules decide
 * cold/warm/hot from qualification completeness, urgency and intent.
 */
export interface LeadsService {
  /** TODO(leads): create or merge the lead for this conversation/contact. */
  upsert(tenantId: string, input: LeadUpsertInput): Promise<LeadRecord>;

  /** TODO(leads): flip status (cold→warm→hot) per scoring rules. */
  setStatus(tenantId: string, leadId: string, status: LeadRecord['status']): Promise<void>;
}
