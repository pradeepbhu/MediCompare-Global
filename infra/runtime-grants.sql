-- Applied by the local bootstrap administrator after migrations.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM mc_worker, mc_api;
GRANT USAGE ON SCHEMA public TO mc_worker, mc_api;
GRANT SELECT ON "Organization", "User", "Membership", "StaffCredential",
  "Offer", "Branch", "MarketRoute", "GeoLocation" TO mc_api;
GRANT UPDATE ("lastStep") ON "StaffCredential" TO mc_api;
GRANT SELECT, INSERT, UPDATE ("revokedAt") ON "Session" TO mc_api;
GRANT SELECT, INSERT, UPDATE (status, version, "revokedAt", "updatedAt") ON "CareCase" TO mc_api;
GRANT SELECT, INSERT, UPDATE (state, reviewer, publisher, "effectiveAt", "updatedAt") ON "ConfigRevision" TO mc_api;
GRANT INSERT ON "AuditEvent", "OutboxEvent" TO mc_api;
GRANT SELECT (id) ON "Organization" TO mc_worker;
GRANT SELECT (id, "tenantId", status, "createdAt", "consumedAt"), UPDATE ("consumedAt") ON "OutboxEvent" TO mc_worker;
GRANT INSERT, SELECT ON "EventReceipt" TO mc_worker;

-- Migration owner retains maintenance access. Runtime roles are non-owners.
ALTER TABLE "OutboxEvent" ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS dispatch_scope ON "OutboxEvent";
CREATE POLICY dispatch_scope ON "OutboxEvent" TO mc_worker
  USING ("tenantId" = NULLIF(current_setting('mc.tenant', true), '')::uuid);
DROP POLICY IF EXISTS enqueue_scope ON "OutboxEvent";
CREATE POLICY enqueue_scope ON "OutboxEvent" FOR INSERT TO mc_api
  WITH CHECK (EXISTS (
    SELECT 1 FROM "CareCase" c WHERE c.id = "OutboxEvent"."caseId"
    AND c."tenantId" = "OutboxEvent"."tenantId" AND c.version = "OutboxEvent".version
    AND c.status = "OutboxEvent".status
  ));
GRANT SELECT, INSERT (id,"tenantId","issuerId","recipientId","expiresAt"), UPDATE ("acceptedAt","revokedAt") ON "StaffInvitation" TO mc_api;
GRANT EXECUTE ON FUNCTION public.review_coordinator(text,uuid,timestamp,boolean) TO mc_api;
GRANT SELECT, UPDATE ("lastStep") ON "PatientCredential" TO mc_api;
  GRANT EXECUTE ON FUNCTION public.enroll_patient(uuid,text,text,text,text,integer,text[],text) TO mc_api;
  GRANT SELECT, INSERT ON "CaseRole" TO mc_api;
  GRANT INSERT ("caseRoleId") ON "StaffInvitation" TO mc_api;
GRANT SELECT, INSERT ON "PatientIdentity" TO mc_api;
 GRANT EXECUTE ON FUNCTION public.reserve_staff(text,uuid), public.pair_staff(uuid,uuid,text,text,text,integer,text[],text) TO mc_api;
 GRANT EXECUTE ON FUNCTION public.access_history(text,uuid) TO mc_api;
 GRANT UPDATE ("retiredAt") ON "CaseRole" TO mc_api;
