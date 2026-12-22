import { expect, test } from "@playwright/test";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { TOTP } from "otpauth";
test.use({ screenshot: "off", trace: "off", video: "off" });
test("guest registers, pairs an authenticator, recovers and signs in again", async ({
  page,
}) => {
  await page.goto("/");
  if (new URL(page.url()).origin !== "http://127.0.0.1:3000")
    throw Error("Local test only");
  const email = randomUUID() + "@example.test";
  const password = () => randomBytes(22).toString("hex");
  const next = password();
  const dialog = page.getByRole("dialog");
  const click = (name: string) =>
    dialog.getByRole("button", { name, exact: true }).click();
  const fill = (name: string, value: string) =>
    dialog.getByLabel(name, { exact: true }).fill(value);
  await page.getByRole("button", { name: "My care", exact: true }).click();
  await click("Create account");
  await dialog.locator("input[name=email]").fill(email);
  await dialog.locator("input[name=password]").fill(password());
  await dialog.getByRole("checkbox").check();
  await click("Send verification code");
  const id = await dialog.getByTestId("challenge-id").innerText();
  if (!/^[\da-f-]{36}$/.test(id)) throw Error("Invalid challenge");
  const { code } = JSON.parse(
    readFileSync(".local/otp/" + id + ".json", "utf8"),
  );
  await fill("Verification code", code);
  await click("Verify email");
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
    const recovery = await codes.first().innerText();
    await dialog.getByRole("checkbox").check();
    await click("Continue to sign in");
    return { otp, recovery };
  }
  const { recovery } = await pair();
  await click("Recover account");
  await dialog.locator("input[name=email]").fill(email);
  await dialog.locator("input[name=password]").fill(next);
  await fill("Recovery code", recovery);
  await click("Recover account");
  const { otp } = await pair();
  await fill("Patient account", email);
  await fill("Password", next);
  await fill("Authenticator code", otp.generate());
  await click("Sign in to My care");
  await expect(dialog.getByText("No care requests yet")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await click("Sign out on all devices");
  await expect(dialog.getByLabel("Patient account")).toBeVisible();
});
