-- pgvector for the listings knowledge base.
-- Managed by raw SQL because Prisma has no native vector type; the column is
-- deliberately absent from schema.prisma and touched only via $queryRaw.

CREATE EXTENSION IF NOT EXISTS vector;

-- mistral-embed outputs 1024-dimension vectors.
ALTER TABLE "listings" ADD COLUMN IF NOT EXISTS "embedding" vector(1024);

-- HNSW index, cosine distance: serves ORDER BY embedding <=> $query.
-- HNSW is the pgvector default choice for <100k rows with fast inserts.
CREATE INDEX IF NOT EXISTS "listings_embedding_hnsw_idx"
  ON "listings" USING hnsw ("embedding" vector_cosine_ops);

-- Precondition for HNSW inserts on NULL rows is fine (NULLs are skipped),
-- but document the dimension contract: 1024 = mistral-embed. If the
-- embedding model changes, a new migration must recreate the column/index.
