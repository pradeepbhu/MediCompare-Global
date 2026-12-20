BEGIN;

CREATE TABLE "StaffCredential" (
    "userId" UUID PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "salt" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "sealedSecret" TEXT NOT NULL,
    "lastStep" INTEGER NOT NULL DEFAULT -1
);

-- Invalidate staff sessions issued before mandatory MFA.
UPDATE "Session" SET "revokedAt" = CURRENT_TIMESTAMP
WHERE "revokedAt" IS NULL AND "userId" IN (SELECT id FROM "User" WHERE role = 'STAFF');

COMMIT;
