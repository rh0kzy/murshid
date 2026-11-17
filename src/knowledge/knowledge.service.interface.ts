/**
 * Listings knowledge base — RAG over the tenant's listings.
 * The embedding column is NOT in the Prisma schema: it is managed by raw
 * SQL migration (pgvector) and touched only through $queryRaw here, which
 * keeps Prisma types clean and the vector ops explicit.
 */
export interface KnowledgeMatch {
  listingId: string;
  reference: string;
  title: string;
  /** Cosine similarity score, higher = more similar. */
  score: number;
}

export interface KnowledgeService {
  /**
   * TODO(knowledge): embed the listing description + structured fields and
   * persist into listings.embedding via $queryRaw
   * (`UPDATE listings SET embedding = $1::vector WHERE id = $2 AND tenant_id = $3`).
   */
  embedListing(tenantId: string, listingId: string, text: string): Promise<void>;

  /**
   * TODO(knowledge): similarity search, strictly tenant-scoped:
   *   SELECT id, reference, title, 1 - (embedding <=> $1::vector) AS score
   *   FROM listings
   *   WHERE tenant_id = $2 AND status = 'active'
   *   ORDER BY embedding <=> $1::vector
   *   LIMIT $3;
   * The HNSW index (vector_cosine_ops) from the pgvector migration serves this.
   */
  searchSimilar(
    tenantId: string,
    queryEmbedding: number[],
    limit: number,
  ): Promise<KnowledgeMatch[]>;
}
