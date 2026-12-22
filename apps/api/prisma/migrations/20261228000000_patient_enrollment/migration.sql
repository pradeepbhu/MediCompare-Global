BEGIN;
ALTER TABLE "Membership" ADD COLUMN "caseReadOnly" boolean NOT NULL DEFAULT false,
  ADD CONSTRAINT observer_scope CHECK (NOT "caseReadOnly" OR (NOT "teamAdmin" AND "configAccess"='read'));
ALTER TABLE "PatientCredential"
  ADD COLUMN "emailVerifiedAt" timestamp(3),
  ADD COLUMN "consentVersion" text,
  ADD COLUMN "consentedAt" timestamp(3),
  ADD COLUMN "recoveryHashes" text[] NOT NULL DEFAULT '{}';

-- An authenticated application process may enroll a synthetic patient, never staff.
-- Recheck recovery proof under the same credential lock as login and logout.
CREATE FUNCTION public.enroll_patient(subject uuid, address text, new_salt text, password_hash text,
  sealed text, consumed_step integer, hashes text[], proof text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE stamp timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF address IS NULL OR address !~ '^[a-z0-9._+-]{1,64}@example[.]test$'
     OR cardinality(hashes) IS DISTINCT FROM 8 OR consumed_step IS NULL OR consumed_step < 0
     THEN RETURN false; END IF;
  IF proof IS NULL THEN
    INSERT INTO public."User"(id,account,name,role) VALUES(subject,address,'Individual patient','PATIENT')
      ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN false; END IF;
    INSERT INTO public."PatientCredential"("userId",salt,"passwordHash","sealedSecret","lastStep",
      "emailVerifiedAt","consentVersion","consentedAt","recoveryHashes")
    VALUES(subject,new_salt,password_hash,sealed,consumed_step,stamp,'local-v1',stamp,hashes);
  ELSE
    UPDATE public."PatientCredential" c SET salt=new_salt,"passwordHash"=password_hash,
      "sealedSecret"=sealed,"lastStep"=consumed_step,"recoveryHashes"=hashes
      WHERE c."userId"=subject AND c."emailVerifiedAt" IS NOT NULL
      AND proof=ANY(c."recoveryHashes") AND EXISTS (
        SELECT 1 FROM public."User" u WHERE u.id=subject AND u.account=address AND u.role='PATIENT');
    IF NOT FOUND THEN RETURN false; END IF;
    UPDATE public."Session" SET "revokedAt"=stamp WHERE "userId"=subject AND "revokedAt" IS NULL;
  END IF;
  INSERT INTO public."AuditEvent"(id,"actorId",action)
    VALUES(gen_random_uuid(),subject,CASE WHEN proof IS NULL THEN 'patient.enrolled' ELSE 'patient.recovered' END);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.enroll_patient(uuid,text,text,text,text,integer,text[],text) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='mc_api') THEN
  GRANT EXECUTE ON FUNCTION public.enroll_patient(uuid,text,text,text,text,integer,text[],text) TO mc_api;
 END IF;
END $$;
COMMIT;
