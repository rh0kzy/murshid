-- Lead qualification, scoring, notifications, notes, retention/alert config.

-- New enums
CREATE TYPE "LeadScore" AS ENUM ('cold', 'warm', 'hot');
CREATE TYPE "LeadPipelineStatus" AS ENUM ('new', 'contacted', 'viewing_booked', 'won', 'lost', 'spam');
CREATE TYPE "BuyerType" AS ENUM ('end_user', 'investor');
CREATE TYPE "NotificationChannel" AS ENUM ('whatsapp', 'email', 'log');
CREATE TYPE "NotificationStatus" AS ENUM ('queued', 'sent', 'failed', 'skipped');
CREATE TYPE "NotificationTrigger" AS ENUM ('lead_hot', 'lead_upgraded', 'handoff', 'viewing_request');

-- Tenant config columns
ALTER TABLE "tenants"
  ADD COLUMN "alert_config" JSONB,
  ADD COLUMN "retention_config" JSONB;

-- Lead: migrate qualification score out of old status and add pipeline status + new fields
ALTER TABLE "leads" RENAME COLUMN "status" TO "old_status";

ALTER TABLE "leads"
  ADD COLUMN "buyer_type" "BuyerType",
  ADD COLUMN "language" TEXT,
  ADD COLUMN "source_channel" "Channel",
  ADD COLUMN "listing_of_interest" TEXT,
  ADD COLUMN "score" "LeadScore" NOT NULL DEFAULT 'cold',
  ADD COLUMN "score_reasons" JSONB,
  ADD COLUMN "previous_score" "LeadScore",
  ADD COLUMN "score_updated_at" TIMESTAMP(3),
  ADD COLUMN "status" "LeadPipelineStatus" NOT NULL DEFAULT 'new',
  ADD COLUMN "first_contact_at" TIMESTAMP(3),
  ADD COLUMN "last_alert_at" TIMESTAMP(3),
  ADD COLUMN "last_alert_reason" TEXT;

-- Preserve previous qualification into score (old status values were cold/warm/hot)
UPDATE "leads"
SET "score" = "old_status"::text::"LeadScore",
    "score_updated_at" = "updated_at";

ALTER TABLE "leads" DROP COLUMN "old_status";

-- Indexes (drop old status index name if present, recreate for pipeline status and add score)
DROP INDEX IF EXISTS "leads_tenant_id_status_idx";
CREATE INDEX "leads_tenant_id_status_idx" ON "leads"("tenant_id", "status");
CREATE INDEX "leads_tenant_id_score_idx" ON "leads"("tenant_id", "score");

-- Lead notes
CREATE TABLE "lead_notes" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "lead_id" TEXT NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "lead_notes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "lead_notes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "lead_notes_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "lead_notes_tenant_id_lead_id_idx" ON "lead_notes"("tenant_id", "lead_id");

-- Notifications
CREATE TABLE "notifications" (
  "id" TEXT NOT NULL,
  "tenant_id" TEXT NOT NULL,
  "lead_id" TEXT,
  "conversation_id" TEXT,
  "handoff_id" TEXT,
  "channel" "NotificationChannel" NOT NULL,
  "trigger" "NotificationTrigger" NOT NULL,
  "dedupe_key" TEXT NOT NULL,
  "status" "NotificationStatus" NOT NULL DEFAULT 'queued',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "last_error" TEXT,
  "skip_reason" TEXT,
  "payload" JSONB,
  "queued_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sent_at" TIMESTAMP(3),
  "failed_at" TIMESTAMP(3),
  "skipped_at" TIMESTAMP(3),
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "notifications_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "notifications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "notifications_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "leads"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "notifications_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "notifications_handoff_id_fkey" FOREIGN KEY ("handoff_id") REFERENCES "handoffs"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "notifications_tenant_id_status_queued_at_idx" ON "notifications"("tenant_id", "status", "queued_at");
CREATE INDEX "notifications_tenant_id_dedupe_key_queued_at_idx" ON "notifications"("tenant_id", "dedupe_key", "queued_at");
CREATE INDEX "notifications_tenant_id_trigger_created_at_idx" ON "notifications"("tenant_id", "trigger", "created_at");

-- Drop old LeadStatus enum (no longer referenced)
DROP TYPE "LeadStatus";
