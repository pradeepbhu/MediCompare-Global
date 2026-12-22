import { useState, type FormEvent } from "react";

type Setup = { enrollmentId: string; secret: string; organization: string };
type Stage = "start" | "setup" | "recover" | "confirm" | "saved";
export function StaffPairing({
  recover,
  docker,
  api,
  close,
}: {
  recover: boolean;
  docker: boolean;
  api: <T>(path: string, options: RequestInit) => Promise<T>;
  close: (account?: string) => void;
}) {
  const [stage, setStage] = useState<Stage>(recover ? "recover" : "start");
  const [account, setAccount] = useState("");
  const [challengeId, setChallenge] = useState("");
  const [setup, setSetup] = useState<Setup | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const title = {
    start: "Activate your invitation",
    setup: "Verify your invitation",
    recover: "Recover staff access",
    confirm: "Pair your authenticator",
    saved: "Save your recovery codes",
  }[stage];
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    if (stage === "saved") {
      close(account);
      return;
    }
    const fields = new FormData(e.currentTarget);
    const post = <T,>(body: object) =>
      api<T>("/auth/staff/" + stage, {
        method: "POST",
        body: JSON.stringify(body),
      });
    setBusy(true);
    setError("");
    try {
      if (stage === "start") {
        const result = await post<{ challengeId: string }>({ account });
        setChallenge(result.challengeId);
        setStage("setup");
      } else if (stage === "confirm" && setup) {
        const result = await post<{ codes: string[] }>({
          enrollmentId: setup.enrollmentId,
          code: fields.get("code"),
        });
        setSetup(null);
        setCodes(result.codes);
        setStage("saved");
      } else {
        const password = fields.get("password");
        const result = await post<Setup>(
          recover
            ? {
                account,
                password,
                recoveryCode: String(fields.get("recoveryCode")).trim(),
              }
            : { challengeId, password, code: fields.get("code") },
        );
        setChallenge("");
        setSetup(result);
        setStage("confirm");
      }
    } catch {
      setError(
        "Could not complete this step. Check your details and try again. If your invitation or code expired, return to sign in and restart.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      className="signin-form staff-pairing"
      onSubmit={submit}
      method="post"
      autoComplete="off"
    >
      <span className="label-muted">STAFF ACCESS</span>
      <h2 aria-live="polite">{title}</h2>
      {(stage === "start" || stage === "recover") && (
        <p className="muted">
          For independently enrolled demonstration staff only.{" "}
          {recover
            ? "Use an unused recovery code. Confirmation signs out every session and replaces all previous codes."
            : "Use the new account name from your team administrator."}
        </p>
      )}
      <fieldset disabled={busy} key={stage}>
        <legend className="sr-only">{title}</legend>
        <div className="credential-fields">
          {(stage === "start" || stage === "recover") && (
            <>
              <label htmlFor="pair-account">Invited account</label>
              <input
                id="pair-account"
                data-testid="staff-account"
                required
                value={account}
                onChange={(e) =>
                  setAccount(e.target.value.trim().toLowerCase())
                }
                placeholder="new-coordinator"
                maxLength={64}
                autoCapitalize="none"
                spellCheck={false}
              />
            </>
          )}
          {stage === "setup" && (
            <>
              <p>
                Run this command in a private terminal from your project folder.
              </p>
              <code>
                {docker
                  ? ".local/dc exec -w /workspace api node scripts/otp-read.mjs "
                  : "pnpm otp:read "}
                <span data-testid="staff-challenge-id">{challengeId}</span>
              </code>
              <label htmlFor="pair-code">Invitation verification code</label>
              <input
                id="pair-code"
                data-testid="staff-code"
                name="code"
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                autoComplete="one-time-code"
              />
            </>
          )}
          {stage === "recover" && (
            <>
              <label htmlFor="pair-backup">Recovery code</label>
              <input
                id="pair-backup"
                name="recoveryCode"
                data-testid="staff-recovery-code"
                type="password"
                required
                autoComplete="off"
              />
            </>
          )}
          {(stage === "setup" || stage === "recover") && (
            <>
              <label htmlFor="pair-password">
                New password (12–128 characters)
              </label>
              <input
                id="pair-password"
                name="password"
                data-testid="staff-password"
                type="password"
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                required
              />
            </>
          )}
          {stage === "confirm" && setup && (
            <>
              <strong>
                {account} · {setup.organization}
              </strong>
              <p>
                In your authenticator app, add a time-based account with this
                private setup key. Use six digits and a 30-second period.
              </p>
              <code data-testid="staff-setup-key">{setup.secret}</code>
              <label htmlFor="pair-token">New authenticator code</label>
              <input
                id="pair-token"
                data-testid="staff-authenticator"
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
                required
                autoComplete="one-time-code"
              />
              <label className="pair-check">
                <input data-testid="staff-accept" type="checkbox" required />
                {recover
                  ? "I agree to replace my authenticator and sign out all sessions."
                  : "I accept this invitation to " + setup.organization + "."}
              </label>
            </>
          )}
          {stage === "saved" && (
            <>
              <p>
                Keep each single-use code somewhere private. You will only see
                them once.
              </p>
              {codes.map((value, index) => (
                <code data-testid="staff-backup-code" key={index}>
                  {value}
                </code>
              ))}
              <label className="pair-check">
                <input data-testid="staff-saved" type="checkbox" required />I
                saved my recovery codes securely.
              </label>
            </>
          )}
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="message error">
          {error}
        </p>
      )}
      <button
        type="submit"
        className="button primary wide"
        disabled={busy}
        data-testid="staff-submit"
      >
        {busy
          ? "Please wait…"
          : {
              start: "Send local verification code",
              setup: "Verify and continue",
              recover: "Verify recovery code",
              confirm: recover
                ? "Replace authenticator"
                : "Accept and activate",
              saved: "Continue to sign in",
            }[stage]}
      </button>
      {stage !== "saved" && (
        <button
          className="button wide"
          type="button"
          disabled={busy}
          onClick={() => close()}
        >
          Return to sign in
        </button>
      )}
    </form>
  );
}
