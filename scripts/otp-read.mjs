import { lstatSync, readFileSync } from "node:fs";
const id = process.argv[2];
if (
  process.env.NODE_ENV === "production" ||
  !process.stdout.isTTY ||
  process.env.CI ||
  !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(
    id,
  )
)
  throw Error(
    "Use a private interactive development terminal with a challenge ID",
  );
const file = (process.env.MC_OTP_DIR ?? ".local/otp") + "/" + id + ".json";
try {
  const info = lstatSync(file);
  if (!info.isFile() || info.mode & 0o077) throw Error();
  const { expires, code } = JSON.parse(readFileSync(file, "utf8"));
  if (!(expires > Date.now()) || !/^\d{6}$/.test(code)) throw Error();
  console.log("Local sandbox verification code", code);
} catch {
  throw Error("Code unavailable, already used or expired");
}
