BEGIN;
ALTER TABLE "StaffCredential" ADD COLUMN "recoveryHashes" text[] NOT NULL DEFAULT '{}';

-- Only reserve an unused synthetic name. No password or membership exists yet.
CREATE FUNCTION public.reserve_staff(handle text, issuer uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE subject uuid;
BEGIN
 IF handle !~ '^new-[a-z0-9-]{3,48}$' OR NOT EXISTS (
   SELECT FROM public."Membership" WHERE "userId"=issuer AND active AND "teamAdmin"
   AND "tenantId"=nullif(current_setting('mc.invite_tenant',true),'')::uuid
 ) THEN RETURN NULL; END IF;
 INSERT INTO public."User"(id,account,name,role) VALUES(gen_random_uuid(),handle,handle,'STAFF')
 ON CONFLICT DO NOTHING RETURNING id INTO subject;
 RETURN subject;
END $$;

CREATE FUNCTION public.pair_staff(subject uuid, invitation uuid, new_salt text, password_hash text,
 sealed text, consumed_step integer, hashes text[], proof text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE stamp timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
 IF cardinality(hashes) IS DISTINCT FROM 8 OR consumed_step IS NULL OR consumed_step<0 OR
   NOT EXISTS (SELECT FROM public."User" WHERE id=subject AND role='STAFF' AND account LIKE 'new-%')
   THEN RETURN false; END IF;
 IF proof IS NULL THEN
   IF subject IS DISTINCT FROM nullif(current_setting('mc.invitee',true),'')::uuid OR
     EXISTS(SELECT FROM public."Membership" WHERE "userId"=subject)
     THEN RETURN false; END IF;
   UPDATE public."StaffInvitation" SET "acceptedAt"=stamp WHERE id=invitation AND "recipientId"=subject
     AND "expiresAt">stamp AND "acceptedAt" IS NULL AND "revokedAt" IS NULL;
   IF NOT FOUND THEN RETURN false; END IF;
   INSERT INTO public."StaffCredential"("userId",salt,"passwordHash","sealedSecret","lastStep","recoveryHashes")
     VALUES(subject,new_salt,password_hash,sealed,consumed_step,hashes);
 ELSE
   UPDATE public."StaffCredential" SET salt=new_salt,"passwordHash"=password_hash,
    "sealedSecret"=sealed,"lastStep"=consumed_step,"recoveryHashes"=hashes
    WHERE "userId"=subject AND proof=ANY("recoveryHashes") AND EXISTS(
     SELECT FROM public."Membership" WHERE "userId"=subject AND active AND "invitationId"=invitation);
   IF NOT FOUND THEN RETURN false; END IF;
   UPDATE public."Session" SET "revokedAt"=stamp WHERE "userId"=subject AND "revokedAt" IS NULL;
 END IF;
 RETURN true;
END $$;
REVOKE EXECUTE ON FUNCTION public.reserve_staff(text,uuid), public.pair_staff(uuid,uuid,text,text,text,integer,text[],text) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='mc_api') THEN
 GRANT EXECUTE ON FUNCTION public.reserve_staff(text,uuid), public.pair_staff(uuid,uuid,text,text,text,integer,text[],text) TO mc_api;
 END IF;
END $$;
COMMIT;
