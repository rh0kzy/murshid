-- WhatsApp Cloud API integration: message typing, media refs, outbound
-- delivery tracking, and the 24-hour customer service window anchor.

-- Anchor for the 24h customer service window (updated on every inbound message).
ALTER TABLE "conversations" ADD COLUMN "last_inbound_at" TIMESTAMP(3);

-- What arrived: text | audio | image | interactive | location | unsupported.
ALTER TABLE "messages" ADD COLUMN "type" TEXT NOT NULL DEFAULT 'text';

-- Media references (voice notes, images). Download + transcription later.
ALTER TABLE "messages" ADD COLUMN "media_id" TEXT;
ALTER TABLE "messages" ADD COLUMN "media_mime_type" TEXT;

-- Outbound delivery lifecycle, updated by WhatsApp status webhooks.
ALTER TABLE "messages" ADD COLUMN "delivery_status" TEXT;
ALTER TABLE "messages" ADD COLUMN "failure_reason" TEXT;

ALTER TYPE "UsageKind" ADD VALUE IF NOT EXISTS 'message';
