CREATE TABLE "EventReceipt" (
  "eventId" uuid PRIMARY KEY,
  "tenantId" uuid NOT NULL,
  status "CaseStatus" NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "EventReceipt_tenantId_createdAt_idx" ON "EventReceipt" ("tenantId","createdAt");
ALTER TABLE "EventReceipt" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EventReceipt" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_receipts ON "EventReceipt"
  USING ("tenantId" = NULLIF(current_setting('mc.tenant', true), '')::uuid);
