import type { RetrievalThresholds } from './retrieval.constants';

/** Embeddable FAQ chunk (subset of the Prisma row). */
export interface FaqEmbeddingInput {
  id: string;
  title: string;
  content: string;
}

/** Structured pre-filters, applied in SQL BEFORE vector ranking. */
export interface RetrievalFilters {
  purpose?: 'sale' | 'rent';
  priceMin?: number;
  priceMax?: number;
  bedrooms?: number;
  /** Free-text area — canonicalized via the tenant's alias table. */
  area?: string;
  propertyType?: string;
}

export interface RetrievalInput {
  tenantId: string;
  query: string;
  filters?: RetrievalFilters;
  topK?: number;
  /**
   * When true and the filtered listing search returns nothing, retry once
   * without the price bounds (structural filters kept). Callers set this only
   * when the budget came from conversation memory rather than the customer's
   * current turn — a budget stated in the current turn is a hard constraint
   * and must never be relaxed.
   */
  relaxBudgetOnEmpty?: boolean;
}

export type ConfidenceLevel = 'high' | 'medium' | 'low';

export interface ListingHit {
  kind: 'listing';
  listingId: string;
  reference: string;
  title: string;
  score: number;
  /** Structured summary for the reply step / debugging. */
  listing: {
    purpose: string;
    price: string;
    currency: string;
    area: string;
    bedrooms: number | null;
    sizeSqft: number;
    status: string;
    paymentPlanNotes: string | null;
    portalUrl: string | null;
  };
}

export interface FaqHit {
  kind: 'faq';
  chunkId: string;
  title: string;
  language: string;
  content: string;
  score: number;
}

export interface RetrievalResult {
  listings: ListingHit[];
  faqs: FaqHit[];
  confidence: ConfidenceLevel;
  topScore: number | null;
  /** Lead of #1 over #2 across all hits (null when fewer than 2 hits). */
  gap: number | null;
  /** True when embeddings/search failed — the pipeline should hand off. */
  unavailable: boolean;
  unavailableReason?: string;
}

export interface RetrievalThresholdsProvider {
  getThresholds(tenantId: string): Promise<RetrievalThresholds>;
}
