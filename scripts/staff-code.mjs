import { readFileSync, statSync } from "node:fs";
import { TOTP } from "otpauth";

const account = process.argv[2];
if (
  process.env.NODE_ENV === "production" ||
  !process.stdout.isTTY ||
  process.env.CI
)
  throw Error("Run only from an interactive local development terminal");
if (
  !["delhi", "delhi-reviewer", "lucknow", "dubai", "regional"].includes(account)
)
  throw Error("Choose delhi, delhi-reviewer, lucknow, dubai or regional");
const file = ".local/staff.json";
if (statSync(file).mode & 0o077)
  throw Error("Staff fixture permissions must be private");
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
