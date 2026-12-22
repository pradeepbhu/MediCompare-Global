BEGIN;
-- Review history is a narrow projection. The runtime role cannot read the raw audit table.
CREATE INDEX "AuditEvent_access_lookup" ON "AuditEvent" ("tenantId",action,"createdAt" DESC);
CREATE FUNCTION public.access_history(token_hash text, target uuid)
RETURNS TABLE(kind text, occurred timestamp)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT event.kind, log."createdAt"
  FROM public."Session" s
  JOIN public."Membership" admin ON admin.id=s."membershipId" AND admin."userId"=s."userId"
  JOIN public."User" actor ON actor.id=admin."userId" AND actor.role='STAFF'
  JOIN public."Membership" m ON m."tenantId"=admin."tenantId" AND m.id=target
  JOIN public."User" recipient ON recipient.id=m."userId" AND recipient.role='STAFF'
  JOIN public."StaffInvitation" i ON i.id=m."invitationId" AND i."tenantId"=m."tenantId"
    AND i."recipientId"=m."userId" AND i."acceptedAt" IS NOT NULL
  CROSS JOIN LATERAL (VALUES
    ('invited', 'invitation.created.'||i.id::text),
    ('accepted', 'invitation.accepted.'||i.id::text),
    ('activated', 'auth.staff.enrolled.'||i.id::text),
    ('retained', 'membership.retained.'||m.id::text),
    ('revoked', 'membership.revoked.'||m.id::text)
  ) event(kind,action)
  JOIN public."AuditEvent" log ON log."tenantId"=admin."tenantId" AND log.action=event.action
  WHERE s.digest=token_hash AND s."revokedAt" IS NULL
    AND s."expiresAt">statement_timestamp() AT TIME ZONE 'UTC'
    AND admin.active AND admin."teamAdmin" AND NOT m."teamAdmin" AND m."configAccess"='read'
    AND admin."tenantId"=NULLIF(current_setting('mc.invite_tenant',true),'')::uuid
  ORDER BY log."createdAt" DESC, log.id DESC LIMIT 10
$$;
REVOKE EXECUTE ON FUNCTION public.access_history(text,uuid) FROM PUBLIC;
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='mc_api') THEN
 GRANT EXECUTE ON FUNCTION public.access_history(text,uuid) TO mc_api;
 END IF;
END $$;
COMMIT;
