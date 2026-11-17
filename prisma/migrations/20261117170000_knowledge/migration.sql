-- Knowledge base v1: FAQ chunks, area aliases, listing bilingual descriptions,
-- content hashes for change-aware re-embedding, and per-tenant retrieval config.
-- Vector columns stay in raw SQL (Prisma has no native vector type).

-- Bilingual listing descriptions (optional) + change detection hash.
ALTER TABLE "listings" ADD COLUMN "description_ar" TEXT;
ALTER TABLE "listings" ADD COLUMN "description_en" TEXT;
ALTER TABLE "listings" ADD COLUMN "content_hash" TEXT;

-- Per-tenant retrieval thresholds: { high, low, gap } (see knowledge/retrieval.constants.ts).
ALTER TABLE "tenants" ADD COLUMN "retrieval_config" JSONB;

-- Agency FAQs and policies as retrieval chunks.
CREATE TABLE "faq_chunks" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "language" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "content_hash" TEXT,
  "status" TEXT NOT NULL DEFAULT 'active',
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,

  CONSTRAINT "faq_chunks_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "faq_chunks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE
);
CREATE INDEX "faq_chunks_tenant_id_idx" ON "faq_chunks"("tenant_id");
ALTER TABLE "faq_chunks" ADD COLUMN "embedding" vector(1024);
CREATE INDEX "faq_chunks_embedding_hnsw_idx" ON "faq_chunks" USING hnsw ("embedding" vector_cosine_ops);

-- Community/area name aliases across Arabic, English and common spellings.
CREATE TABLE "area_aliases" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "canonical_name" TEXT NOT NULL,
  "alias" TEXT NOT NULL,
  "language" TEXT,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "area_aliases_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "area_aliases_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE
);
CREATE UNIQUE INDEX "area_aliases_tenant_alias_key" ON "area_aliases"("tenant_id", "alias");
CREATE INDEX "area_aliases_tenant_id_idx" ON "area_aliases"("tenant_id");
