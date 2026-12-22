BEGIN;
ALTER TABLE "PatientCredential" ADD COLUMN "phoneVerifiedAt" timestamp(3);
CREATE TABLE "PatientIdentity" (
  provider text NOT NULL CHECK (provider IN ('mobile','email','mock-google','mock-apple','google','apple')),
  subject text NOT NULL,
  "userId" uuid NOT NULL REFERENCES "PatientCredential"("userId") ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (provider,subject), UNIQUE ("userId",provider)
);
CREATE OR REPLACE FUNCTION public.enroll_patient(subject uuid, address text, new_salt text, password_hash text,
  sealed text, consumed_step integer, hashes text[], proof text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE stamp timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF address IS NULL OR address !~ '^([a-z0-9._+-]{1,64}@example[.]test|[+]120255501[0-9]{2}|[+]447700900[0-9]{3})$'
     OR cardinality(hashes) IS DISTINCT FROM 8 OR consumed_step IS NULL OR consumed_step < 0
     THEN RETURN false; END IF;
  IF proof IS NULL THEN
    INSERT INTO public."User"(id,account,name,role) VALUES(subject,address,'Individual patient','PATIENT')
      ON CONFLICT DO NOTHING;
    IF NOT FOUND THEN RETURN false; END IF;
    INSERT INTO public."PatientCredential"("userId",salt,"passwordHash","sealedSecret","lastStep",
      "emailVerifiedAt","phoneVerifiedAt","consentVersion","consentedAt","recoveryHashes")
    VALUES(subject,new_salt,password_hash,sealed,consumed_step,CASE WHEN address NOT LIKE '+%' THEN stamp END,
      CASE WHEN address LIKE '+%' THEN stamp END,'local-v1',stamp,hashes);
  ELSE
    UPDATE public."PatientCredential" c SET salt=new_salt,"passwordHash"=password_hash,
      "sealedSecret"=sealed,"lastStep"=consumed_step,"recoveryHashes"=hashes
      WHERE c."userId"=subject AND (c."emailVerifiedAt" IS NOT NULL OR c."phoneVerifiedAt" IS NOT NULL)
      AND proof=ANY(c."recoveryHashes") AND EXISTS (
        SELECT 1 FROM public."User" u WHERE u.id=subject AND u.account=address AND u.role='PATIENT');
    IF NOT FOUND THEN RETURN false; END IF;
    UPDATE public."Session" SET "revokedAt"=stamp WHERE "userId"=subject AND "revokedAt" IS NULL;
  END IF;
  INSERT INTO public."AuditEvent"(id,"actorId",action)
    VALUES(gen_random_uuid(),subject,CASE WHEN proof IS NULL THEN 'patient.enrolled' ELSE 'patient.recovered' END);
  RETURN true;
END $$;
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='mc_api') THEN
   GRANT SELECT, INSERT ON "PatientIdentity" TO mc_api;
 END IF;
END $$;
COMMIT;
