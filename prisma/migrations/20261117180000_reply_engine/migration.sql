-- Reply engine: conversation memory, debounced turns, richer handoff reasons,
-- per-tenant reply config and per-call usage metadata.

ALTER TYPE "ConversationStatus" ADD VALUE IF NOT EXISTS 'handed_off';

ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'retrieval_unavailable';
ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'negative_sentiment';
ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'complaint';
ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'negotiation';
ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'legal_mortgage_visa';
ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'repeated_failure';
ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'verifier_mismatch';
ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'media_unsupported';
ALTER TYPE "HandoffReason" ADD VALUE IF NOT EXISTS 'loop_limit';

ALTER TABLE "tenants" ADD COLUMN "reply_config" JSONB;

ALTER TABLE "conversations"
  ADD COLUMN "summary" TEXT,
  ADD COLUMN "entities" JSONB,
  ADD COLUMN "opt_out_at" TIMESTAMP(3),
  ADD COLUMN "unclear_turns" INTEGER NOT NULL DEFAULT 0;

ALTER TABLE "messages"
  ADD COLUMN "reply_turn_at" TIMESTAMP(3),
  ADD COLUMN "reply_turn_id" TEXT;

CREATE INDEX "messages_conversation_id_direction_reply_turn_at_idx"
  ON "messages"("conversation_id", "direction", "reply_turn_at");

ALTER TABLE "usage_logs"
  ADD COLUMN "step" TEXT,
  ADD COLUMN "latency_ms" INTEGER;
