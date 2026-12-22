import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import EmbeddedPostgres from "embedded-postgres";

for (const service of ["api", "worker"]) {
  test(
    service +
      " runtime has no ownership, privilege inheritance or schema creation",
    async () => {
      const env = parseEnv(readFileSync(".local/" + service + ".env", "utf8"));
      const url = new URL(env[service.toUpperCase() + "_DATABASE_URL"]);
      const user = "mc_" + service;
      assert.ok(
        url.username === user &&
          url.hostname === "127.0.0.1" &&
          url.port === "55432" &&
          url.pathname === "/medicompare_demo",
      );
      const cluster = new EmbeddedPostgres({
        user,
        password: url.password,
        port: 55432,
      });
      const client = cluster.getPgClient("medicompare_demo", "127.0.0.1");
      await client.connect();
      try {
        const {
          rows: [row],
        } =
          await client.query(`SELECT current_user AS role, rolsuper OR rolbypassrls OR rolcreatedb OR rolcreaterole OR
      pg_has_role(current_user,'mc_app','MEMBER') OR has_schema_privilege('public','CREATE') OR
      EXISTS (SELECT 1 FROM pg_class WHERE relowner=pg_roles.oid AND relnamespace='public'::regnamespace)
      AS privileged FROM pg_roles WHERE rolname=current_user`);
        assert.deepEqual(row, { role: user, privileged: false });
        const denied = [
          'SELECT * FROM "AuditEvent" LIMIT 0',
          'UPDATE "AuditEvent" SET action=action WHERE false',
          'DELETE FROM "Session" WHERE false',
          'UPDATE "Membership" SET active=true WHERE false',
          'DELETE FROM "CareCase" WHERE false',
          'UPDATE "PatientCredential" SET "sealedSecret"="sealedSecret" WHERE false',
          'UPDATE "Membership" SET "reviewedAt"=null WHERE false',
          'UPDATE "StaffCredential" SET salt=salt WHERE false',
        ];
        if (service === "api") {
          denied.push(
            'SELECT * FROM "OutboxEvent" LIMIT 0',
            'SELECT * FROM "EventReceipt" LIMIT 0',
            'UPDATE "CareCase" SET "tenantId"="tenantId" WHERE false',
            'UPDATE "ConfigRevision" SET brand=brand WHERE false',
          );
          for (const table of ["ConfigRevision", "CareCase", "StaffInvitation"])
            assert.equal(
              (await client.query('SELECT 1 FROM "' + table + '" LIMIT 1'))
                .rowCount,
              0,
            );
        } else {
          denied.push(
            'SELECT * FROM "PatientCredential" LIMIT 0',
            "SELECT public.review_coordinator(NULL,NULL,NULL,false)",
          );
          assert.equal(
            (await client.query('SELECT id FROM "OutboxEvent" LIMIT 1'))
              .rowCount,
            0,
          );
        }
        for (const statement of denied)
          await assert.rejects(client.query(statement), { code: "42501" });
      } finally {
        await client.end();
      }
    },
  );
}
