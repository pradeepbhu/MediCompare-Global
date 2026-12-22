import { readFileSync, lstatSync } from "node:fs";
import { TOTP } from "otpauth";

const account = process.argv[2];
if (
  process.env.NODE_ENV === "production" ||
  !process.stdout.isTTY ||
  process.env.CI
)
  throw Error("Run only from an interactive local development terminal");
if (
  ![
    "patient-local",
    "delhi",
    "delhi-admin",
    "delhi-reviewer",
    "lucknow",
    "dubai",
    "regional",
    "desk-observer",
    "desk-suspended",
    "desk-revoked",
    "desk-invitee",
  ].includes(account)
)
  throw Error(
    "Choose patient-local, delhi, delhi-admin, delhi-reviewer, lucknow, dubai, regional, desk-observer, desk-suspended, desk-revoked or desk-invitee",
  );
const file =
  account === "patient-local"
    ? ".local/patient.json"
    : account === "delhi-admin"
      ? ".local/admin.json"
      : account.startsWith("desk-")
        ? ".local/demo-accounts.json"
        : ".local/staff.json";
const info = lstatSync(file);
if (!info.isFile() || info.mode & 0o077)
  throw Error("Fixture permissions must be private");
const fixture = JSON.parse(readFileSync(file, "utf8"))[account];
if (!fixture)
  throw Error("Run the local database setup to provision this fixture");
const now = Date.now();
console.log("Synthetic local account only. Keep these values private.");
console.log("Account", account);
console.log("Password", fixture.password);
console.log(
  "Authenticator code",
  new TOTP({ secret: fixture.secret }).generate({ timestamp: now }),
);
console.log(
  "Next code in",
  30 - (Math.floor(now / 1000) % 30),
  "seconds. Each code may be used once.",
);
