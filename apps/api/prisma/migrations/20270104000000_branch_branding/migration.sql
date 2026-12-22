BEGIN;
-- Existing revisions retain their version numbers and are organization-scoped.
ALTER TABLE "ConfigRevision"
 ADD COLUMN "scopeKey" text NOT NULL DEFAULT 'tenant',
 ADD COLUMN "branchId" uuid,
 ADD COLUMN inherit boolean NOT NULL DEFAULT false,
 DROP CONSTRAINT "ConfigRevision_pkey",
 ADD PRIMARY KEY ("tenantId","scopeKey",version),
 ADD CONSTRAINT "ConfigRevision_branchId_tenantId_fkey"
   FOREIGN KEY ("branchId","tenantId") REFERENCES "Branch"(id,"tenantId"),
 ADD CONSTRAINT valid_brand_scope CHECK (
   ("branchId" IS NULL AND "scopeKey"='tenant' AND NOT inherit)
   OR ("branchId" IS NOT NULL AND "scopeKey"="branchId"::text)
 );
CREATE POLICY branding_scope ON "ConfigRevision" AS RESTRICTIVE
 USING ("branchId" IS NULL OR "branchId"=NULLIF(current_setting('mc.config_branch',true),'')::uuid)
 WITH CHECK ("branchId" IS NOT DISTINCT FROM NULLIF(current_setting('mc.config_branch',true),'')::uuid);
ALTER TABLE "AuditEvent" ADD COLUMN "configBranchId" uuid;
COMMIT;
