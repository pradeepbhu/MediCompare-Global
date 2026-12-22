import { expect, test } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { TOTP } from "otpauth";
test.use({ screenshot: "off", trace: "off", video: "off" });
test("sandbox Google signup and repeat sign-in require separate proofs", async ({
  page,
}) => {
  await page.goto("/");
  if (new URL(page.url()).origin !== "http://127.0.0.1:3000")
    throw Error("Local test only");
  const email = randomUUID() + "@example.test";
  const password = () => randomBytes(22).toString("hex");
  const dialog = page.getByRole("dialog");
  const click = (name: string) =>
    dialog.getByRole("button", { name, exact: true }).click();
  const fill = (name: string, value: string) =>
    dialog.getByLabel(name, { exact: true }).fill(value);
  await page.getByRole("button", { name: "My care", exact: true }).click();
  const field = (name: string) => dialog.getByTestId("identity-" + name);
  const submit = () => field("submit").click();
  async function prove() {
    await field("provider-google").click();
    await field("address").fill(email);
    await submit();
    const id = await field("challenge-id").innerText();
    if (!/^[\da-f-]{36}$/.test(id)) throw Error("Invalid challenge");
    const { code } = JSON.parse(
      readFileSync(".local/otp/" + id + ".json", "utf8"),
    );
    await field("verification-code").fill(code);
    await submit();
  }
  await prove();
  await field("password").fill(password());
  await field("consent").check();
  await submit();
  async function pair() {
    const secret = await dialog.getByTestId("setup-key").innerText();
    const otp = new TOTP({ secret });
    await fill(
      "Authenticator code",
      otp.generate({ timestamp: Date.now() - 30000 }),
    );
    await click("Confirm authenticator");
    const codes = dialog.getByTestId("recovery-code");
    await expect(codes).toHaveCount(8);
    await dialog.getByRole("checkbox").check();
    await click("Continue to sign in");
    return otp;
  }
  const otp = await pair();
  await prove();
  await field("authenticator-code").fill(otp.generate());
  await submit();
  await expect(dialog.getByText("No care requests yet")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await click("Sign out on all devices");
  await expect(dialog.getByLabel("Patient account")).toBeVisible();
});
