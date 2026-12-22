BEGIN;
CREATE TABLE "PatientCredential" (
  "userId" uuid PRIMARY KEY REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  salt text NOT NULL,
  "passwordHash" text NOT NULL,
  "sealedSecret" text NOT NULL,
  "lastStep" integer NOT NULL DEFAULT -1
);
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='mc_api') THEN
    GRANT SELECT, UPDATE ("lastStep") ON "PatientCredential" TO mc_api;
  END IF;
END $$;
COMMIT;
