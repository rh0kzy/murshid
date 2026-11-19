-- Demo tenant flag: marks the single dedicated demo tenant so scripts and the
-- dashboard can isolate and label fake data. Real tenants keep the default.
ALTER TABLE "tenants" ADD COLUMN IF NOT EXISTS "is_demo" BOOLEAN NOT NULL DEFAULT false;
