-- CreateEnum
CREATE TYPE "ConfigAccess" AS ENUM ('read', 'draft', 'review');

-- CreateEnum
CREATE TYPE "ConfigState" AS ENUM ('draft', 'approved', 'published');

-- AlterTable
ALTER TABLE "Membership" ADD COLUMN     "configAccess" "ConfigAccess" NOT NULL DEFAULT 'read';

-- AlterTable
ALTER TABLE "AuditEvent" ADD COLUMN     "configVersion" INTEGER;

-- CreateTable
CREATE TABLE "ConfigRevision" (
    "tenantId" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "state" "ConfigState" NOT NULL DEFAULT 'draft',
    "brand" VARCHAR(60) NOT NULL,
    "author" UUID NOT NULL,
    "reviewer" UUID,
    "publisher" UUID,
    "restoredFrom" INTEGER,
    "effectiveAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ConfigRevision_pkey" PRIMARY KEY ("tenantId","version")
);

-- AddForeignKey
ALTER TABLE "ConfigRevision" ADD CONSTRAINT "ConfigRevision_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "ConfigRevision" ADD CONSTRAINT "valid_revision" CHECK (
  version > 0 AND ("restoredFrom" IS NULL OR "restoredFrom" BETWEEN 1 AND version - 1)
  AND length(trim(brand)) > 0 AND brand !~ '[<>]'
  AND (reviewer IS NULL OR author <> reviewer)
  AND (publisher IS NULL OR author <> publisher)
  AND (
    (state = 'draft' AND reviewer IS NULL AND publisher IS NULL AND "effectiveAt" IS NULL)
    OR (state = 'approved' AND reviewer IS NOT NULL AND publisher IS NULL AND "effectiveAt" IS NULL)
    OR (state = 'published' AND reviewer IS NOT NULL AND publisher IS NOT NULL AND "effectiveAt" IS NOT NULL)
  )
);
ALTER TABLE "ConfigRevision" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ConfigRevision" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_config ON "ConfigRevision"
  USING ("tenantId" = NULLIF(current_setting('mc.config_tenant', true), '')::uuid);
