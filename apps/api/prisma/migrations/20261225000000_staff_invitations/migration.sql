BEGIN;
ALTER TABLE "Membership" ADD COLUMN "teamAdmin" boolean NOT NULL DEFAULT false;
ALTER TABLE "Membership" ADD CONSTRAINT team_admin_read_only CHECK (NOT "teamAdmin" OR "configAccess"='read');
CREATE TABLE "StaffInvitation" (
  id uuid PRIMARY KEY,
  "tenantId" uuid NOT NULL REFERENCES "Organization"(id),
  "issuerId" uuid NOT NULL REFERENCES "User"(id),
  "recipientId" uuid NOT NULL REFERENCES "User"(id),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" timestamp(3) NOT NULL,
  "acceptedAt" timestamp(3),
  "revokedAt" timestamp(3),
  CHECK ("recipientId" <> "issuerId" AND "expiresAt" > "createdAt"),
  CHECK ("acceptedAt" IS NULL OR ("revokedAt" IS NULL AND "acceptedAt" < "expiresAt"))
);
CREATE INDEX "StaffInvitation_tenantId_createdAt_idx" ON "StaffInvitation" ("tenantId","createdAt");
CREATE INDEX "StaffInvitation_recipientId_createdAt_idx" ON "StaffInvitation" ("recipientId","createdAt");
ALTER TABLE "StaffInvitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StaffInvitation" FORCE ROW LEVEL SECURITY;
CREATE POLICY invitation_scope ON "StaffInvitation" USING (
  "tenantId"=NULLIF(current_setting('mc.invite_tenant',true),'')::uuid
  OR "recipientId"=NULLIF(current_setting('mc.invitee',true),'')::uuid
);

-- The API cannot write Membership directly. On acceptance the trigger adds
-- exactly one ordinary coordinator, never an administrator or approver.
CREATE FUNCTION public.activate_invitation() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
  IF OLD."acceptedAt" IS NOT NULL OR OLD."revokedAt" IS NOT NULL OR
     NEW."recipientId" IS DISTINCT FROM NULLIF(current_setting('mc.invitee',true),'')::uuid OR
     OLD."expiresAt" <= clock_timestamp() AT TIME ZONE 'UTC' OR
     NOT EXISTS (SELECT 1 FROM public."Membership" m WHERE m."userId"=OLD."issuerId"
       AND m."tenantId"=OLD."tenantId" AND m.active AND m."teamAdmin") THEN
    RAISE EXCEPTION 'Invitation unavailable' USING ERRCODE='23514';
  END IF;
  INSERT INTO public."Membership" (id,"tenantId","userId") VALUES (gen_random_uuid(), OLD."tenantId",OLD."recipientId");
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.activate_invitation() FROM PUBLIC;
CREATE TRIGGER enroll_coordinator AFTER UPDATE OF "acceptedAt" ON "StaffInvitation"
  FOR EACH ROW WHEN (NEW."acceptedAt" IS NOT NULL) EXECUTE FUNCTION public.activate_invitation();
DO $$ BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='mc_api') THEN
    GRANT SELECT, INSERT (id,"tenantId","issuerId","recipientId","expiresAt"), UPDATE ("acceptedAt","revokedAt") ON "StaffInvitation" TO mc_api;
  END IF;
END $$;
COMMIT;
