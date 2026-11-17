/** Buyer qualification, extracted by the LLM from the conversation. */
export interface LeadRecord {
  id: string;
  tenantId: string;
  conversationId?: string;
  intent?: 'buy' | 'rent';
  budgetMin?: number;
  budgetMax?: number;
  currency?: string;
  area?: string;
  bedrooms?: number;
  propertyType?: string;
  /** Purchase/rental timeline as free text ('this month', 'Q3', ...). */
  timeline?: string;
  isInvestor?: boolean;
  name?: string;
  phone?: string;
  status: 'cold' | 'warm' | 'hot';
}

export interface LeadUpsertInput extends Partial<Omit<LeadRecord, 'id' | 'tenantId' | 'status'>> {
  conversationId?: string;
  channelContactRef: string;
}
