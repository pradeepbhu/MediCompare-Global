BEGIN;
-- The table lock covers the owner-only backfill. Runtime RLS remains enabled.
ALTER TABLE "CaseRole" ADD COLUMN permissions text[];
ALTER TABLE "CaseRole" NO FORCE ROW LEVEL SECURITY;
UPDATE "CaseRole" SET permissions = CASE WHEN "canReview"
  THEN ARRAY['case.read','case.review'] ELSE ARRAY['case.read'] END;
ALTER TABLE "CaseRole" FORCE ROW LEVEL SECURITY;
ALTER TABLE "CaseRole" ALTER COLUMN permissions SET NOT NULL,
  ADD CONSTRAINT case_permissions CHECK (
    permissions = CASE WHEN "canReview" THEN ARRAY['case.read','case.review']
                       ELSE ARRAY['case.read'] END
  );

-- Old servers can still insert canReview while the new image is starting.
CREATE FUNCTION public.legacy_case_permissions() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
  IF NEW.permissions IS NULL THEN
    NEW.permissions := CASE WHEN NEW."canReview" THEN ARRAY['case.read','case.review']
                            ELSE ARRAY['case.read'] END;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER legacy_case_permissions BEFORE INSERT ON "CaseRole"
  FOR EACH ROW EXECUTE FUNCTION public.legacy_case_permissions();

-- Branch roles are checked independently of the application status controls.
CREATE POLICY scoped_case_review ON "CareCase" AS RESTRICTIVE FOR UPDATE USING (
  NULLIF(current_setting('mc.case_role',true),'') IS NULL OR EXISTS (
    SELECT FROM "CaseRole" r WHERE r.id=NULLIF(current_setting('mc.case_role',true),'')::uuid
      AND r."tenantId"="CareCase"."tenantId"
      AND r."branchId"=NULLIF(current_setting('mc.case_branch',true),'')::uuid
      AND 'case.review'=ANY(r.permissions)
  )
);
COMMIT;
