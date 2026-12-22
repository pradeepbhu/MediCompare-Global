"use client";

import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { Mail, Smartphone, ShieldCheck } from "lucide-react";
import { api, type Session } from "./api";
import styles from "./identity-methods.module.css";

type Provider = "email" | "mobile" | "google" | "apple";
type Setup = { enrollmentId: string; secret: string };
type Challenge = { challengeId: string; state: string };
type Verified = { grant: string; action: "login" | "signup" | "link" };
type Stage = "choose" | "address" | "verify" | "login" | "signup" | "link";

const providers: { id: Provider; name: string }[] = [
  { id: "email", name: "Email code" },
  { id: "mobile", name: "Mobile number" },
  { id: "google", name: "Google sandbox" },
  { id: "apple", name: "Apple sandbox" },
];

const syntheticEmail = /^[a-z0-9._+\-]{1,64}@example\.test$/;
const syntheticMobile = /^(\+120255501\d{2}|\+447700900\d{3})$/;
const oneTimeCode = /^[0-9]{6}$/;

type Props = {
  token?: string;
  onSignedIn: (session: Session) => Promise<void>;
  onEnroll: (setup: Setup) => void;
  onBusy: (busy: boolean) => void;
};

export function IdentityMethods(props: Props) {
  return <IdentityFlow key={props.token ?? "guest"} {...props} />;
}

function IdentityFlow({ token, onSignedIn, onEnroll, onBusy }: Props) {
  const [stage, setStage] = useState<Stage>("choose");
  const [provider, setProvider] = useState<Provider>("email");
  const [address, setAddress] = useState("");
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [grant, setGrant] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const request = useRef<AbortController | null>(null);
  const currentInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (stage !== "choose") currentInput.current?.focus();
  }, [stage]);
  useEffect(() => () => request.current?.abort(), []);

  function reset(message = "") {
    setStage("choose");
    setAddress("");
    setChallenge(null);
    setGrant("");
    setCode("");
    setPassword("");
    setConsent(false);
    setError("");
    setNotice(message);
  }

  function choose(next: Provider) {
    reset();
    setProvider(next);
    setStage("address");
  }

  function validate() {
    if (stage === "address") {
      const valid =
        provider === "mobile"
          ? syntheticMobile.test(address.trim())
          : syntheticEmail.test(address.trim().toLowerCase());
      if (!valid) {
        setError(
          provider === "mobile"
            ? "Enter a reserved fictional number in international format."
            : "Enter a synthetic email address ending in @example.test.",
        );
        return false;
      }
    } else if (stage === "signup") {
      if (password.length < 12 || password.length > 128 || !consent) {
        setError(
          "Choose a password of 12–128 characters and accept the local demonstration conditions.",
        );
        return false;
      }
    } else if (!oneTimeCode.test(code)) {
      setError("Enter the six-digit code.");
      return false;
    }
    return true;
  }

  async function submit() {
    if (busy || request.current || stage === "choose" || !validate()) return;
    setError("");
    setNotice("");
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    onBusy(true);
    const send = <T,>(path: string, payload: unknown, bearer?: string) =>
      api<T>(
        "/auth/identity/" + path,
        {
          method: "POST",
          body: JSON.stringify(payload),
          signal: controller.signal,
        },
        bearer,
      );
    try {
      if (stage === "address") {
        const result = await send<Challenge>(
          "start",
          {
            provider,
            address:
              provider === "mobile"
                ? address.trim()
                : address.trim().toLowerCase(),
          },
          token,
        );
        if (controller.signal.aborted) return;
        setChallenge(result);
        setStage("verify");
      } else if (stage === "verify" && challenge) {
        const result = await send<Verified>(
          "verify",
          { ...challenge, code },
          token,
        );
        if (controller.signal.aborted) return;
        setChallenge(null);
        if (!token && result.action === "link") {
          reset(
            "Sign in to your existing account first to link this sign-in method.",
          );
          return;
        }
        setGrant(result.grant);
        setStage(token ? "link" : result.action);
      } else if (stage === "signup") {
        const setup = await send<Setup>("signup", {
          grant,
          password,
          consent: true,
        });
        if (controller.signal.aborted) return;
        reset();
        onEnroll(setup);
      } else if (stage === "login") {
        const session = await send<Session>("login", { grant, code });
        if (controller.signal.aborted) return;
        reset();
        await onSignedIn(session);
      } else if (stage === "link" && token) {
        await send<void>("link", { grant, code }, token);
        if (controller.signal.aborted) return;
        reset("New sign-in method linked to your account.");
      }
    } catch {
      if (controller.signal.aborted) return;
      const messages: Record<Exclude<Stage, "choose">, string> = {
        address:
          "Could not start verification. Check the fictional address and try again.",
        verify:
          "Could not verify that code. Check the local code or start again if it expired.",
        signup:
          "Could not create this account. Check the password or start verification again.",
        login:
          "Could not sign in. Check your unused authenticator code, or start verification again.",
        link: "Could not link this method. Check your unused authenticator code and active session.",
      };
      setError(messages[stage]);
    } finally {
      request.current = null;
      setCode("");
      setPassword("");
      setBusy(false);
      onBusy(false);
    }
  }

  function submitOnEnter(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      event.stopPropagation();
      void submit();
    }
  }

  const providerName = providers.find((option) => option.id === provider)!.name;
  const buttonLabel: Record<Exclude<Stage, "choose">, string> = {
    address: "Send local verification code",
    verify: "Verify code",
    signup: "Create account and set up authenticator",
    login: "Sign in with authenticator",
    link: "Link sign-in method",
  };

  return (
    <section
      className={styles.root}
      aria-label={token ? "Link sign-in methods" : "Other sign-in methods"}
    >
      <div className={styles.heading}>
        <ShieldCheck size={20} aria-hidden="true" />
        <h3>{token ? "Link a sign-in method" : "Other sign-in methods"}</h3>
      </div>
      <p className={styles.help}>
        Local sandbox. Use fictional identities only. Live Google and Apple
        sign-in are unavailable. Retrieve verification codes privately on this
        machine.
      </p>
      {notice && (
        <p className={styles.notice} role="status">
          {notice}
        </p>
      )}
      <fieldset className={styles.fields} disabled={busy}>
        {stage === "choose" ? (
          <div className={styles.options}>
            {providers.map(({ id, name }) => (
              <button
                key={id}
                type="button"
                className={styles.option}
                data-testid={"identity-provider-" + id}
                onClick={() => choose(id)}
              >
                {id === "email" && <Mail size={18} aria-hidden="true" />}
                {id === "mobile" && <Smartphone size={18} aria-hidden="true" />}
                {id === "google" && (
                  <span className={styles.mark} aria-hidden="true">
                    G
                  </span>
                )}
                {id === "apple" && <ShieldCheck size={18} aria-hidden="true" />}
                {name}
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className={styles.stepTitle}>
              <strong>{providerName}</strong>
              <button
                type="button"
                className={styles.back}
                onClick={() => reset()}
              >
                Start again
              </button>
            </div>
            {stage === "address" && (
              <label className={styles.field}>
                <span>
                  {provider === "mobile"
                    ? "Fictional mobile number"
                    : "Synthetic email address"}
                </span>
                <input
                  ref={currentInput}
                  type={provider === "mobile" ? "tel" : "email"}
                  data-testid="identity-address"
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={provider === "mobile" ? 13 : 77}
                  placeholder={
                    provider === "mobile" ? "+12025550100" : "name@example.test"
                  }
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                  onKeyDown={submitOnEnter}
                />
                <small>
                  {provider === "mobile"
                    ? "Reserved +12025550100–0199 or +447700900000–999 numbers."
                    : "Use an address ending in @example.test."}
                </small>
              </label>
            )}
            {stage === "verify" && challenge && (
              <>
                <p className={styles.help}>
                  Retrieve the six-digit verification code in your private
                  terminal.
                </p>
                <div className={styles.challenge}>
                  <code>pnpm otp:read {challenge.challengeId}</code>
                  <span>
                    Challenge ID:{" "}
                    <code data-testid="identity-challenge-id">
                      {challenge.challengeId}
                    </code>
                  </span>
                </div>
              </>
            )}
            {(stage === "login" || stage === "link") && (
              <p className={styles.help}>
                Confirm with the current unused six-digit code from your
                authenticator app.
              </p>
            )}
            {(stage === "verify" || stage === "login" || stage === "link") && (
              <label className={styles.field}>
                <span>
                  {stage === "verify"
                    ? "Verification code"
                    : "Authenticator code"}
                </span>
                <input
                  ref={currentInput}
                  data-testid={
                    stage === "verify"
                      ? "identity-verification-code"
                      : "identity-authenticator-code"
                  }
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(event) => setCode(event.target.value)}
                  onKeyDown={submitOnEnter}
                />
              </label>
            )}
            {stage === "signup" && (
              <>
                <p className={styles.help}>
                  Create your synthetic patient account, then confirm an
                  authenticator before signing in.
                </p>
                <label className={styles.field}>
                  <span>New password</span>
                  <input
                    ref={currentInput}
                    data-testid="identity-password"
                    type="password"
                    autoComplete="new-password"
                    minLength={12}
                    maxLength={128}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    onKeyDown={submitOnEnter}
                  />
                  <small>12–128 characters</small>
                </label>
                <label className={styles.consent}>
                  <input
                    type="checkbox"
                    data-testid="identity-consent"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                  />
                  <span>
                    I accept the local demonstration conditions and consent to
                    storing this synthetic account and its care requests.
                  </span>
                </label>
              </>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <button
              type="button"
              className={styles.primary}
              data-testid="identity-submit"
              disabled={busy}
              onClick={() => void submit()}
            >
              {busy ? "Please wait…" : buttonLabel[stage]}
            </button>
          </>
        )}
      </fieldset>
    </section>
  );
}
