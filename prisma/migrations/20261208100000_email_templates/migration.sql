ALTER TABLE "email_templates" ADD COLUMN "theme" TEXT NOT NULL DEFAULT 'indigo';
ALTER TABLE "email_settings" ADD COLUMN "address" JSONB;
ALTER TABLE "broadcasts" ADD COLUMN "theme" TEXT NOT NULL DEFAULT 'indigo';

CREATE TABLE "message_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "theme" TEXT NOT NULL DEFAULT 'indigo',
    "subject" TEXT NOT NULL,
    "heading" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "buttonLabel" TEXT,
    "buttonUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT,
    CONSTRAINT "message_templates_pkey" PRIMARY KEY ("id")
);
