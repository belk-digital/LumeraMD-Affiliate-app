ALTER TABLE "membership_plan_configs" ADD COLUMN "billingInterval" TEXT NOT NULL DEFAULT 'month';
ALTER TABLE "customer_signups" ADD COLUMN "billingInterval" TEXT;

-- Everyone who has already paid keeps being billed monthly. Members who never paid (including free
-- ones) have no interval yet and take the plan's current one when they first pay.
UPDATE "customer_signups" SET "billingInterval" = 'month'
WHERE EXISTS (SELECT 1 FROM "membership_payments" p WHERE p."customerId" = "customer_signups"."id");
