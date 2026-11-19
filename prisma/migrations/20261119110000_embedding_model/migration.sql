-- Record which model produced each stored vector. Mixed-model vectors must
-- never be compared: the model id is part of content_hash, so changing the
-- embedding model invalidates every row and triggers a re-embed.
ALTER TABLE "listings" ADD COLUMN IF NOT EXISTS "embedding_model" TEXT;
ALTER TABLE "faq_chunks" ADD COLUMN IF NOT EXISTS "embedding_model" TEXT;

-- Vectors written before this migration came from mistral-embed (1024d).
UPDATE "listings" SET "embedding_model" = 'mistral-embed'
  WHERE "embedding" IS NOT NULL AND "embedding_model" IS NULL;
UPDATE "faq_chunks" SET "embedding_model" = 'mistral-embed'
  WHERE "embedding" IS NOT NULL AND "embedding_model" IS NULL;
