BEGIN;
ALTER TABLE "CaseRole" ADD COLUMN "retiredAt" timestamp(3);
CREATE POLICY retire_branch_role ON "CaseRole" FOR UPDATE
  USING ("tenantId"=NULLIF(current_setting('mc.invite_tenant',true),'')::uuid AND "retiredAt" IS NULL)
  WITH CHECK ("tenantId"=NULLIF(current_setting('mc.invite_tenant',true),'')::uuid AND "retiredAt" IS NOT NULL);

-- Serialize new invitations with retirement, including inserts by older API versions.
CREATE FUNCTION public.require_active_case_role() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  PERFORM 1 FROM public."CaseRole"
    WHERE id=NEW."caseRoleId" AND "tenantId"=NEW."tenantId" AND "retiredAt" IS NULL FOR SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Role unavailable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER active_case_role BEFORE INSERT ON "StaffInvitation"
  FOR EACH ROW WHEN (NEW."caseRoleId" IS NOT NULL) EXECUTE FUNCTION public.require_active_case_role();
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='mc_api') THEN
 GRANT UPDATE ("retiredAt") ON "CaseRole" TO mc_api;
 END IF;
END $$;
COMMIT;
