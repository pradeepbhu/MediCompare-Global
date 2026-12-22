"use client";

import { type FormEvent, useState } from "react";
import { IdentityMethods } from "./identity-methods";
import { ShieldCheck } from "lucide-react";
import { api, type Session } from "./api";

type Step = "login" | "register" | "verify" | "recover" | "enroll" | "codes";
type Enrollment = { enrollmentId: string; secret: string };

function CodeField({ label }: { label: string }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input
        name="code"
        inputMode="numeric"
        autoComplete="one-time-code"
        required
        pattern="[0-9]{6}"
        maxLength={6}
      />
    </label>
  );
}

export function AccountAccess({
  busy,
  setBusy,
  error,
  setError,
  forRequest,
  onConnected,
  onCancel,
  setRecoveryPending,
}: {
  busy: boolean;
  setBusy: (value: boolean) => void;
  error: string;
  setError: (value: string) => void;
  forRequest: boolean;
  onConnected: (session: Session, individual: boolean) => Promise<void>;
  onCancel: () => void;
  setRecoveryPending: (value: boolean) => void;
}) {
  const [step, setStep] = useState<Step>("login");
  const [email, setEmail] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [stored, setStored] = useState(false);
  const [notice, setNotice] = useState("");

  function switchStep(next: Step) {
    setError("");
    setNotice("");
    setChallengeId("");
    setEnrollment(null);
    setCodes([]);
    setStored(false);
    setStep(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      if (step === "login") {
        const session = await api<Session>("/auth/patient", {
          method: "POST",
          body: JSON.stringify({
            account: String(data.get("account")).trim().toLowerCase(),
            password: data.get("password"),
            code: data.get("code"),
          }),
        });
        await onConnected(session, true);
      } else if (step === "register") {
        const result = await api<{ challengeId: string }>("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            email: email.trim().toLowerCase(),
            password: data.get("password"),
            consent: true,
          }),
        });
        setChallengeId(result.challengeId);
        setStep("verify");
      } else if (step === "verify") {
        setEnrollment(
          await api<Enrollment>("/auth/verify", {
            method: "POST",
            body: JSON.stringify({ challengeId, code: data.get("code") }),
          }),
        );
        setChallengeId("");
        setStep("enroll");
      } else if (step === "recover") {
        setEnrollment(
          await api<Enrollment>("/auth/recover", {
            method: "POST",
            body: JSON.stringify({
              email: email.trim().toLowerCase(),
              password: data.get("password"),
              recoveryCode: String(data.get("recoveryCode"))
                .trim()
                .toLowerCase(),
            }),
          }),
        );
        setStep("enroll");
      } else if (step === "enroll" && enrollment) {
        const result = await api<{ recoveryCodes: string[] }>("/auth/enroll", {
          method: "POST",
          body: JSON.stringify({
            enrollmentId: enrollment.enrollmentId,
            code: data.get("code"),
          }),
        });
        setEnrollment(null);
        setCodes(result.recoveryCodes);
        setRecoveryPending(true);
        setStep("codes");
      }
    } catch {
      const message: Record<Step, string> = {
        login:
          "Could not sign in. Check your account, password and unused authenticator code, then try again.",
        register:
          "Could not start registration. Check the account details and try again.",
        verify:
          "Could not verify your email. Check the verification code. Start again if the challenge expired.",
        recover:
          "Could not recover your account. Check your email and unused recovery code.",
        enroll:
          "Could not confirm your authenticator. Check its current code. Start again if enrollment expired.",
        codes: "Unable to continue.",
      };
      setError(message[step]);
    } finally {
      form.reset();
      setBusy(false);
    }
  }

  async function viewDemo() {
    setBusy(true);
    setError("");
    try {
      await onConnected(
        await api<Session>("/auth/demo", {
          method: "POST",
          body: JSON.stringify({ account: "patient" }),
        }),
        false,
      );
    } catch {
      setError("Unable to open the shared demo history.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="account-access">
      <div className="account-intro">
        <ShieldCheck size={30} aria-hidden="true" />
        <h3>
          {
            {
              login: "Sign in securely",
              register: "Create a patient account",
              verify: "Verify your email",
              recover: "Recover your account",
              enroll: "Set up your authenticator",
              codes: "Keep your recovery codes",
            }[step]
          }
        </h3>
        {step === "login" && (
          <p>
            {forRequest
              ? "Sign in to send your care request. Your selected care, origin and consent will be kept for you to review."
              : "Access your private care requests with your individual account."}
          </p>
        )}
      </div>
      {notice && (
        <p role="status" className="route-banner">
          {notice}
        </p>
      )}
      {step === "codes" ? (
        <div className="account-form">
          <p>
            Store these one-time codes in a secure place. Each code can be used
            to recover access if your authenticator is lost. They are shown only
            now.
          </p>
          <ul className="recovery-codes">
            {codes.map((code) => (
              <li key={code}>
                <code data-testid="recovery-code">{code}</code>
              </li>
            ))}
          </ul>
          <label className="consent-box">
            <input
              type="checkbox"
              checked={stored}
              onChange={(event) => setStored(event.target.checked)}
            />
            <span>I have stored my recovery codes</span>
          </label>
          <button
            className="button button-primary"
            disabled={!stored}
            onClick={() => {
              setRecoveryPending(false);
              switchStep("login");
              setNotice(
                "Authenticator confirmed. Wait for the next 30-second code in your app before signing in.",
              );
            }}
          >
            Continue to sign in
          </button>
        </div>
      ) : (
        <form key={step} className="account-form" onSubmit={submit}>
          <fieldset disabled={busy}>
            {step === "login" && (
              <>
                <label className="field">
                  <span>Patient account</span>
                  <input
                    name="account"
                    maxLength={77}
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    defaultValue={email}
                  />
                </label>
                <label className="field">
                  <span>Password</span>
                  <input
                    name="password"
                    type="password"
                    required
                    maxLength={256}
                    autoComplete="current-password"
                  />
                </label>
                <CodeField label="Authenticator code" />
              </>
            )}
            {(step === "register" || step === "recover") && (
              <>
                <p className="fineprint">
                  {step==="recover"?"Use the original synthetic email or mobile number registered for this account.":"Use a synthetic address ending in @example.test for this local demonstration."}
                </p>
                <label className="field">
                  <span>{step==="recover"?"Registered email or mobile number":"Email"}</span>
                  <input
                    name="email"
                    type={step==="recover"?"text":"email"}
                    maxLength={77}
                    pattern={step==="recover"?undefined:"[a-zA-Z0-9._+\\-]{1,64}@example[.]test"}
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                  />
                </label>
                <label className="field">
                  <span>
                    {step === "recover" ? "New password" : "Password"}
                  </span>
                  <input
                    name="password"
                    type="password"
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                  />
                  <small>12–128 characters</small>
                </label>
                {step === "register" ? (
                  <label className="consent-box">
                    <input name="consent" type="checkbox" required />
                    <span>
                      I accept the local demonstration conditions and consent to
                      storing this synthetic account and selected care requests.
                      I will use fictional information only.
                    </span>
                  </label>
                ) : (
                  <label className="field">
                    <span>Recovery code</span>
                    <input
                      name="recoveryCode"
                      required
                      minLength={32}
                      maxLength={32}
                      pattern="[a-fA-F0-9]{32}"
                      autoComplete="off"
                      autoCapitalize="none"
                    />
                  </label>
                )}
              </>
            )}
            {step === "verify" && (
              <>
                <p>
                  Enter the six-digit email verification code. Local development
                  delivers codes to a private local fixture.
                </p>
                <p className="fineprint">
                  Retrieve your code with{" "}
                  <code>pnpm otp:read &lt;challengeId&gt;</code>.
                </p>
                <p className="account-key">
                  Challenge ID{" "}
                  <code data-testid="challenge-id">{challengeId}</code>
                </p>
                <CodeField label="Verification code" />
              </>
            )}
            {step === "enroll" && enrollment && (
              <>
                <p>
                  Open your authenticator app and add a time-based account using
                  the setup key below. Enter the current six-digit code to
                  confirm. Keep this key private.
                </p>
                <p className="account-key">
                  Setup key{" "}
                  <code data-testid="setup-key">{enrollment.secret}</code>
                </p>
                <CodeField label="Authenticator code" />
              </>
            )}
            <button
              className="button button-primary"
              type="submit"
              disabled={busy}
            >
              {busy
                ? "Please wait…"
                : {
                    login: forRequest ? "Sign in" : "Sign in to My care",
                    register: "Send verification code",
                    verify: "Verify email",
                    recover: "Recover account",
                    enroll: "Confirm authenticator",
                  }[step]}
            </button>
          </fieldset>
        </form>
      )}
      {error && (
        <p className="error-message" role="alert">
          {error}
        </p>
      )}
      {step === "login" ? (
        <>
          <div className="account-links">
            <button
              className="text-button"
              disabled={busy}
              onClick={() => switchStep("register")}
            >
              Create account
            </button>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => switchStep("recover")}
            >
              Recover account
            </button>
          </div>
          <IdentityMethods onBusy={setBusy} onSignedIn={session=>onConnected(session,true)} onEnroll={setup=>{
            switchStep("enroll"); setEnrollment(setup);
          }}/>
          {!forRequest && (
            <div className="account-demo">
              <p>
                Shared demo history contains fictional records visible to
                everyone on this machine. Viewing only.
              </p>
              <button
                className="button button-outline"
                disabled={busy}
                onClick={() => void viewDemo()}
              >
                View shared demo history
              </button>
            </div>
          )}
        </>
      ) : (
        step !== "codes" && (
          <button
            className="text-button"
            disabled={busy}
            onClick={() => switchStep("login")}
          >
            Back to sign in
          </button>
        )
      )}
      {step !== "codes" && (
        <button className="text-button" disabled={busy} onClick={onCancel}>
          Continue as guest
        </button>
      )}
    </div>
  );
}
