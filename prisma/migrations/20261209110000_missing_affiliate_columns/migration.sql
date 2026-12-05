-- These two columns were added to the older databases outside the migration history, so a database
-- built from the migrations alone was missing them. "IF NOT EXISTS" makes this a no-op elsewhere.
ALTER TABLE "affiliates" ADD COLUMN IF NOT EXISTS "shopifyDiscountValue" DOUBLE PRECISION NOT NULL DEFAULT 10;
ALTER TABLE "affiliates" ADD COLUMN IF NOT EXISTS "suspendReason" TEXT;
