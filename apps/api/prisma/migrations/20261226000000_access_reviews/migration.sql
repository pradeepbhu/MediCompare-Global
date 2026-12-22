BEGIN;
ALTER TABLE "Membership"
  ADD COLUMN "invitationId" uuid REFERENCES "StaffInvitation"(id) ON DELETE SET NULL ON UPDATE CASCADE,
  ADD COLUMN "reviewedAt" timestamp(3),
  ADD COLUMN "revokedAt" timestamp(3),
  ADD CONSTRAINT review_state CHECK ("revokedAt" IS NULL OR (NOT active AND "reviewedAt" IS NOT NULL));
CREATE UNIQUE INDEX "Membership_invitationId_key" ON "Membership"("invitationId");
CREATE INDEX "Session_membershipId_revokedAt_idx" ON "Session"("membershipId","revokedAt");

-- Respect forced invitation RLS even for the migration owner.
DO $$
DECLARE org uuid;
BEGIN
  FOR org IN SELECT id FROM "Organization" LOOP
    PERFORM set_config('mc.invite_tenant',org::text,true);
    UPDATE "Membership" m SET "invitationId"=i.id FROM "StaffInvitation" i
      WHERE m."tenantId"=org AND i."tenantId"=org AND i."recipientId"=m."userId"
        AND i."acceptedAt" IS NOT NULL AND NOT m."teamAdmin" AND m."configAccess"='read';
  END LOOP;
END $$;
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
  INSERT INTO public."Membership" (id,"tenantId","userId","invitationId") VALUES (gen_random_uuid(), OLD."tenantId",OLD."recipientId",OLD.id);
  RETURN NEW;
END $$;

CREATE FUNCTION public.review_coordinator(token_hash text, target uuid, expected timestamp, remove_access boolean)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE
  actor uuid;
  org uuid;
  subject uuid;
  stamp timestamp(3);
  previous timestamp(3);
  enabled boolean;
BEGIN
  SELECT s."userId",a."tenantId" INTO actor,org
    FROM public."Session" s
    JOIN public."Membership" a ON a.id=s."membershipId" AND a."userId"=s."userId"
    JOIN public."User" u ON u.id=a."userId"
    WHERE s.digest=token_hash AND s."revokedAt" IS NULL AND s."expiresAt">clock_timestamp() AT TIME ZONE 'UTC'
      AND u.role='STAFF' AND a.active AND a."teamAdmin"
      AND a."tenantId"=NULLIF(current_setting('mc.invite_tenant',true),'')::uuid
    FOR SHARE OF s,a;
  IF NOT FOUND OR remove_access IS NULL THEN RETURN 'missing'; END IF;
  -- Same serialization point as login and organization switching.
  SELECT c."userId" INTO subject FROM public."StaffCredential" c
    JOIN public."Membership" m ON m."userId"=c."userId"
    WHERE m.id=target AND m."tenantId"=org AND c."userId"<>actor
      AND m."invitationId" IS NOT NULL AND NOT m."teamAdmin"
    FOR UPDATE OF c;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  SELECT m."reviewedAt",m.active INTO previous,enabled
    FROM public."Membership" m
    JOIN public."StaffInvitation" i ON i.id=m."invitationId"
    JOIN public."User" u ON u.id=m."userId"
    WHERE m.id=target AND m."tenantId"=org AND i."tenantId"=org
      AND m."userId"=subject AND i."recipientId"=subject AND i."acceptedAt" IS NOT NULL
      AND NOT m."teamAdmin" AND m."configAccess"='read' AND u.role='STAFF'
    FOR UPDATE OF m;
  IF NOT FOUND THEN RETURN 'missing'; END IF;
  IF NOT enabled OR previous IS DISTINCT FROM expected THEN RETURN 'stale'; END IF;
  stamp := greatest(clock_timestamp() AT TIME ZONE 'UTC', previous + interval '1 millisecond');
  UPDATE public."Membership" SET "reviewedAt"=stamp,active=NOT remove_access,
    "revokedAt"=CASE WHEN remove_access THEN stamp END WHERE id=target;
  IF remove_access THEN
    UPDATE public."Session" SET "revokedAt"=stamp WHERE "membershipId"=target
      AND "userId"=subject AND "revokedAt" IS NULL;
  END IF;
  INSERT INTO public."AuditEvent"(id,"actorId","tenantId",action)
    VALUES(gen_random_uuid(),actor,org,
      (CASE WHEN remove_access THEN 'membership.revoked.' ELSE 'membership.retained.' END)||target::text);
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION public.review_coordinator(text,uuid,timestamp,boolean) FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mc_api') THEN
    GRANT EXECUTE ON FUNCTION public.review_coordinator(text,uuid,timestamp,boolean) TO mc_api;
  END IF;
END $$;
COMMIT;
