import type { ListingEmbeddingInput } from './embedding-text';
import type {
  RetrievalInput,
  RetrievalResult,
} from './retrieval.types';

/**
 * Knowledge base: tenant-scoped listings + FAQ chunks, embedding management
 * and hybrid retrieval (structured filters → vector similarity).
 * Embedding columns live outside Prisma (raw SQL + pgvector); all vector ops
 * go through $queryRaw.
 */
export interface KnowledgeService {
  /**
   * Embed (or re-embed) one listing. Builds the deterministic embedding text
   * from structured fields + descriptions (+ area aliases), skips the model
   * call when the content hash is unchanged. Returns true when embedding ran.
   */
  embedListing(tenantId: string, listingId: string): Promise<boolean>;

  /** Same contract for FAQ chunks. Returns true when embedding ran. */
  embedFaqChunk(tenantId: string, chunkId: string): Promise<boolean>;

  /** Re-embed all active listings + FAQ chunks of a tenant. Queued internally. */
  reembedTenant(tenantId: string): Promise<{ listings: number; faqs: number }>;

  /**
   * Hybrid retrieval. Never throws for provider/DB failures: an explicit
   * { unavailable: true } result is returned so the pipeline can hand off.
   */
  retrieve(input: RetrievalInput): Promise<RetrievalResult>;
}

/** Internal: embed a batch of texts and persist vectors (used by the queue). */
export interface EmbeddingJobPayload {
  kind: 'listing' | 'faq';
  tenantId: string;
  id: string;
}

export type { ListingEmbeddingInput };
