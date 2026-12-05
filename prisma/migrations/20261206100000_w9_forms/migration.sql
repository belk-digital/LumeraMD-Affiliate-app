-- AlterTable
ALTER TABLE "affiliate_settings" ADD COLUMN     "w9Required" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "w9_forms" (
    "id" TEXT NOT NULL,
    "affiliateId" TEXT,
    "salesRepSignupId" TEXT,
    "fileKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileType" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "rejectReason" TEXT,
    "reviewedBy" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "uploadedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "w9_forms_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "w9_forms_affiliateId_idx" ON "w9_forms"("affiliateId");

-- CreateIndex
CREATE INDEX "w9_forms_salesRepSignupId_idx" ON "w9_forms"("salesRepSignupId");
