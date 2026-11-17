/** Validated listing input (create/update/import). */
export interface ListingInput {
  reference: string;
  title: string;
  propertyType: string;
  purpose: 'sale' | 'rent';
  price: number;
  currency?: string;
  area: string;
  bedrooms?: number | null;
  sizeSqft: number;
  status?: 'draft' | 'active' | 'reserved' | 'sold' | 'rented' | 'archived';
  viewingAvailability?: string | null;
  paymentPlanNotes?: string | null;
  photoUrl?: string | null;
  portalUrl?: string | null;
  description: string;
  descriptionAr?: string | null;
  descriptionEn?: string | null;
}

export interface ImportRowError {
  reference: string;
  row: number;
  reason: string;
}

/** Idempotency report for bulk imports (CSV or JSON). */
export interface ImportReport {
  created: number;
  updated: number;
  skipped: number;
  failed: ImportRowError[];
  /** Embedding jobs queued (re-embedding never happens in the request). */
  embeddingJobsQueued: number;
}

export interface ListingRecord {
  id: string;
  reference: string;
  title: string;
  propertyType: string;
  purpose: string;
  price: number;
  currency: string;
  area: string;
  bedrooms: number | null;
  sizeSqft: number;
  status: string;
  viewingAvailability: string | null;
  paymentPlanNotes: string | null;
  photoUrl: string | null;
  portalUrl: string | null;
  description: string;
  descriptionAr: string | null;
  descriptionEn: string | null;
}
