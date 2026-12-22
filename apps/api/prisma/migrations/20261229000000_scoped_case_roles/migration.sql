BEGIN;
CREATE TABLE "CaseRole" (
  id uuid PRIMARY KEY, "tenantId" uuid NOT NULL, "branchId" uuid NOT NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 3 AND 48),
  "canReview" boolean NOT NULL DEFAULT false,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(id,"tenantId"), UNIQUE("tenantId",name),
  FOREIGN KEY ("branchId","tenantId") REFERENCES "Branch"(id,"tenantId")
);
ALTER TABLE "StaffInvitation" ADD COLUMN "caseRoleId" uuid,
  ADD FOREIGN KEY ("caseRoleId","tenantId") REFERENCES "CaseRole"(id,"tenantId");
ALTER TABLE "Membership" ADD COLUMN "caseRoleId" uuid,
  ADD FOREIGN KEY ("caseRoleId","tenantId") REFERENCES "CaseRole"(id,"tenantId"),
  ADD CONSTRAINT scoped_role CHECK ("caseRoleId" IS NULL OR (NOT "teamAdmin" AND "configAccess"='read'));
ALTER TABLE "CaseRole" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CaseRole" FORCE ROW LEVEL SECURITY;
CREATE POLICY role_catalog ON "CaseRole" FOR SELECT USING (
  "tenantId"=NULLIF(current_setting('mc.invite_tenant',true),'')::uuid
  OR EXISTS(SELECT 1 FROM "StaffInvitation" i WHERE i."caseRoleId"="CaseRole".id
    AND i."recipientId"=NULLIF(current_setting('mc.invitee',true),'')::uuid)
  OR id=NULLIF(current_setting('mc.case_role',true),'')::uuid
);
CREATE POLICY create_role ON "CaseRole" FOR INSERT WITH CHECK (
  "tenantId"=NULLIF(current_setting('mc.invite_tenant',true),'')::uuid);
CREATE POLICY branch_limit ON "CareCase" AS RESTRICTIVE USING (
  NULLIF(current_setting('mc.case_branch',true),'') IS NULL OR
  EXISTS (SELECT 1 FROM "Offer" o WHERE o.id="CareCase"."offerId"
    AND o."branchId"=NULLIF(current_setting('mc.case_branch',true),'')::uuid)
);
CREATE OR REPLACE FUNCTION public.activate_invitation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF OLD."acceptedAt" IS NOT NULL OR OLD."revokedAt" IS NOT NULL OR
     NEW."recipientId" IS DISTINCT FROM NULLIF(current_setting('mc.invitee',true),'')::uuid OR
     OLD."expiresAt" <= clock_timestamp() AT TIME ZONE 'UTC' OR
     NOT EXISTS (SELECT 1 FROM public."Membership" m WHERE m."userId"=OLD."issuerId"
       AND m."tenantId"=OLD."tenantId" AND m.active AND m."teamAdmin") THEN
    RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='23514';
  END IF;
  INSERT INTO public."Membership" (id,"tenantId","userId","invitationId","caseRoleId","caseReadOnly")
    VALUES (gen_random_uuid(), OLD."tenantId",OLD."recipientId",OLD.id,OLD."caseRoleId",
      CASE WHEN OLD."caseRoleId" IS NULL THEN false ELSE NOT (SELECT r."canReview" FROM public."CaseRole" r WHERE r.id=OLD."caseRoleId" AND r."tenantId"=OLD."tenantId") END);
  RETURN NEW;
END $$;
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='mc_api') THEN
  GRANT SELECT, INSERT ON "CaseRole" TO mc_api;
  GRANT INSERT ("caseRoleId") ON "StaffInvitation" TO mc_api;
 END IF;
END $$;
COMMIT;
