-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "Role" AS ENUM ('PATIENT', 'STAFF');

-- CreateEnum
CREATE TYPE "ServiceType" AS ENUM ('OPD', 'SURGERY');

-- CreateEnum
CREATE TYPE "Journey" AS ENUM ('LOCAL', 'INTERCITY', 'INTERSTATE', 'INTERNATIONAL');

-- CreateEnum
CREATE TYPE "CaseStatus" AS ENUM ('REQUESTED', 'REVIEWING', 'CONFIRMED', 'DECLINED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "account" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "digest" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "membershipId" UUID,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("digest")
);

-- CreateTable
CREATE TABLE "Organization" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Membership" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeoLocation" (
    "id" UUID NOT NULL,
    "city" TEXT NOT NULL,
    "region" TEXT NOT NULL,
    "countryCode" CHAR(2) NOT NULL,
    "country" TEXT NOT NULL,

    CONSTRAINT "GeoLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketRoute" (
    "originId" UUID NOT NULL,
    "destinationId" UUID NOT NULL,
    "type" "ServiceType" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MarketRoute_pkey" PRIMARY KEY ("originId","destinationId","type")
);

-- CreateTable
CREATE TABLE "Branch" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "languages" TEXT[],
    "locationId" UUID NOT NULL,

    CONSTRAINT "Branch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Offer" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "branchId" UUID NOT NULL,
    "specialty" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "type" "ServiceType" NOT NULL,
    "priceMinor" INTEGER,
    "currency" CHAR(3) NOT NULL,
    "inclusions" TEXT[],
    "exclusions" TEXT[],
    "eligible" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Offer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CareCase" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "patientId" UUID NOT NULL,
    "offerId" UUID NOT NULL,
    "originId" UUID NOT NULL,
    "journey" "Journey" NOT NULL,
    "status" "CaseStatus" NOT NULL DEFAULT 'REQUESTED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "consentVersion" TEXT NOT NULL,
    "consentedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "idempotencyKey" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CareCase_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "tenantId" UUID,
    "caseId" UUID,
    "action" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OutboxEvent" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "caseId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "CaseStatus" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "consumedAt" TIMESTAMP(3),

    CONSTRAINT "OutboxEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_account_key" ON "User"("account");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_name_key" ON "Organization"("name");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_userId_tenantId_key" ON "Membership"("userId", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_id_userId_key" ON "Membership"("id", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "GeoLocation_countryCode_region_city_key" ON "GeoLocation"("countryCode", "region", "city");

-- CreateIndex
CREATE INDEX "MarketRoute_destinationId_type_enabled_idx" ON "MarketRoute"("destinationId", "type", "enabled");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_provider_key" ON "Branch"("provider");

-- CreateIndex
CREATE UNIQUE INDEX "Branch_id_tenantId_key" ON "Branch"("id", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_id_tenantId_key" ON "Offer"("id", "tenantId");

-- CreateIndex
CREATE UNIQUE INDEX "Offer_branchId_service_version_key" ON "Offer"("branchId", "service", "version");

-- CreateIndex
CREATE INDEX "CareCase_tenantId_createdAt_idx" ON "CareCase"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "CareCase_patientId_createdAt_idx" ON "CareCase"("patientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "CareCase_patientId_idempotencyKey_key" ON "CareCase"("patientId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_createdAt_idx" ON "AuditEvent"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_caseId_createdAt_idx" ON "AuditEvent"("caseId", "createdAt");

-- CreateIndex
CREATE INDEX "OutboxEvent_consumedAt_createdAt_idx" ON "OutboxEvent"("consumedAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "OutboxEvent_caseId_version_key" ON "OutboxEvent"("caseId", "version");

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_membershipId_userId_fkey" FOREIGN KEY ("membershipId", "userId") REFERENCES "Membership"("id", "userId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketRoute" ADD CONSTRAINT "MarketRoute_originId_fkey" FOREIGN KEY ("originId") REFERENCES "GeoLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketRoute" ADD CONSTRAINT "MarketRoute_destinationId_fkey" FOREIGN KEY ("destinationId") REFERENCES "GeoLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "GeoLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Branch" ADD CONSTRAINT "Branch_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Offer" ADD CONSTRAINT "Offer_branchId_tenantId_fkey" FOREIGN KEY ("branchId", "tenantId") REFERENCES "Branch"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareCase" ADD CONSTRAINT "CareCase_patientId_fkey" FOREIGN KEY ("patientId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareCase" ADD CONSTRAINT "CareCase_offerId_tenantId_fkey" FOREIGN KEY ("offerId", "tenantId") REFERENCES "Offer"("id", "tenantId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CareCase" ADD CONSTRAINT "CareCase_originId_fkey" FOREIGN KEY ("originId") REFERENCES "GeoLocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "Offer" ADD CONSTRAINT "nonnegative_price" CHECK ("priceMinor" >= 0);
ALTER TABLE "CareCase" ADD CONSTRAINT "consistent_revocation"
  CHECK (("status" = 'WITHDRAWN') = ("revokedAt" IS NOT NULL));

ALTER TABLE "CareCase" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CareCase" FORCE ROW LEVEL SECURITY;
CREATE POLICY case_access ON "CareCase"
  USING (
    "patientId" = NULLIF(current_setting('mc.patient', true), '')::uuid
    OR (
      "tenantId" = NULLIF(current_setting('mc.tenant', true), '')::uuid
      AND "revokedAt" IS NULL
    )
  );
