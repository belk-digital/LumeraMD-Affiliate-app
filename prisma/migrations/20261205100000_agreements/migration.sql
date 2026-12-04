-- CreateTable
CREATE TABLE "agreements" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "fileKey" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedBy" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "publishedBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agreement_acceptances" (
    "id" TEXT NOT NULL,
    "agreementId" TEXT NOT NULL,
    "affiliateId" TEXT,
    "salesRepSignupId" TEXT,
    "email" TEXT NOT NULL,
    "fullName" TEXT,
    "ipAddress" TEXT NOT NULL,
    "userAgent" TEXT,
    "source" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agreement_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "agreements_version_key" ON "agreements"("version");

-- CreateIndex
CREATE INDEX "agreement_acceptances_affiliateId_idx" ON "agreement_acceptances"("affiliateId");

-- CreateIndex
CREATE UNIQUE INDEX "agreement_acceptances_agreementId_affiliateId_key" ON "agreement_acceptances"("agreementId", "affiliateId");

-- CreateIndex
CREATE UNIQUE INDEX "agreement_acceptances_agreementId_salesRepSignupId_key" ON "agreement_acceptances"("agreementId", "salesRepSignupId");

-- AddForeignKey
ALTER TABLE "agreement_acceptances" ADD CONSTRAINT "agreement_acceptances_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "agreements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
