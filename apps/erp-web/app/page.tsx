"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BrandSettings,
  type BrandConfig,
  type ConfigChange,
} from "./brand-settings";
import {
  Invitations,
  type InvitationAction,
  type InvitationInbox,
} from "./invitations";
import {
  AccessReviews,
  type AccessReviewAction,
  type AccessReviewList,
} from "./access-reviews";

import { StaffPairing } from "./staff-pairing";

type View =
  "overview" | "queue" | "settings" | "invitations" | "access-reviews";
const viewLabels: Record<View, string> = {
  overview: "Overview",
  queue: "Request queue",
  settings: "Brand settings",
  invitations: "Invitations",
  "access-reviews": "Access reviews",
};
const configPath = (branchId?: string | null) =>
  branchId ? "/config?branchId=" + encodeURIComponent(branchId) : "/config";
const platformBrand = "MediCompare Global";
type Status =
  "REQUESTED" | "REVIEWING" | "CONFIRMED" | "DECLINED" | "WITHDRAWN";
type StaffAction = "REVIEWING" | "CONFIRMED" | "DECLINED";
type CareCase = {
  id: string;
  provider: string;
  service: string;
  type: "OPD" | "SURGERY";
  origin: string;
  destination: string;
  journey: "LOCAL" | "INTERCITY" | "INTERSTATE" | "INTERNATIONAL";
  status: Status;
  version: number;
  createdAt: string;
  updatedAt: string;
};
type Session = {
  token: string;
  user: { name: string; role: "STAFF"; organization: string };
  memberships: {
    id: string;
    organization: string;
    configAccess: BrandConfig["access"];
    teamAdmin: boolean;
    caseReadOnly: boolean;
  }[];
  membershipId: string;
};

const statusLabels: Record<Status, string> = {
  REQUESTED: "New request",
  REVIEWING: "In review",
  CONFIRMED: "Confirmed",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
};
const journeyLabels: Record<CareCase["journey"], string> = {
  LOCAL: "Local care",
  INTERCITY: "Intercity",
  INTERSTATE: "Interstate",
  INTERNATIONAL: "International",
};
const serviceLabels: Record<CareCase["type"], string> = {
  OPD: "Outpatient",
  SURGERY: "Surgery",
};
const statuses: Status[] = ["REQUESTED", "REVIEWING", "CONFIRMED", "DECLINED"];
const activeStatuses = ["REQUESTED", "REVIEWING"] as Status[];

class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
  }
}

async function api<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
  noContent = false,
): Promise<T> {
  const response = await fetch(`/v1${path}`, {
    ...options,
    cache: "no-store",
    headers: {
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new ApiError(
      typeof error.message === "string"
        ? error.message
        : "The request could not be completed. Try again.",
      response.status,
      typeof error.code === "string" ? error.code : undefined,
    );
  }
  if (response.status === 204 || noContent) return undefined as T;
  return response.json() as Promise<T>;
}

function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Unable to connect. Make sure the local API is running, then try again.";
}

function Brand({ name = platformBrand }: { name?: string }) {
  return (
    <div className="brand">
      <span className="brand-mark" aria-hidden="true">
        <span>+</span>
      </span>
      <div className="brand-wordmark" data-testid="workspace-brand">
        {name === platformBrand ? (
          <>
            MediCompare <span>GLOBAL</span>
          </>
        ) : (
          name
        )}
      </div>
    </div>
  );
}

function StatusPill({ status }: { status: Status }) {
  return (
    <span className={`status status-${status.toLowerCase()}`}>
      <span aria-hidden="true" />
      {statusLabels[status]}
    </span>
  );
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function allowedActions(status: Status): StaffAction[] {
  if (status === "REQUESTED") return ["REVIEWING"];
  if (status === "REVIEWING") return ["CONFIRMED", "DECLINED"];
  return [];
}

const actionLabels: Record<StaffAction, string> = {
  REVIEWING: "Start review",
  CONFIRMED: "Confirm request",
  DECLINED: "Decline request",
};

export default function StaffWorkspace() {
  const [pairing, setPairing] = useState<"enroll" | "recover" | null>(null);
  const [docker, setDocker] = useState(false);
  useEffect(() => setDocker(window.location.port === "13001"), []);
  function beginPairing(mode: "enroll" | "recover") {
    setError("");
    setNotice("");
    setPassword("");
    setCode("");
    setPairing(mode);
  }
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [cases, setCases] = useState<CareCase[]>([]);
  const [loading, setLoading] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const [view, setView] = useState<View>("overview");
  const [config, setConfig] = useState<BrandConfig | null>(null);
  const [configLoading, setConfigLoading] = useState(false);
  const [configUpdating, setConfigUpdating] = useState(false);
  const [configError, setConfigError] = useState("");
  const [configNotice, setConfigNotice] = useState("");
  const [invitations, setInvitations] = useState<InvitationInbox | null>(null);
  const [invitationLoading, setInvitationLoading] = useState(false);
  const [invitationUpdating, setInvitationUpdating] = useState(false);
  const [invitationError, setInvitationError] = useState("");
  const [invitationNotice, setInvitationNotice] = useState("");
  const [accessReviews, setAccessReviews] = useState<AccessReviewList | null>(
    null,
  );
  const [accessReviewLoading, setAccessReviewLoading] = useState(false);
  const [accessReviewUpdating, setAccessReviewUpdating] = useState(false);
  const [accessReviewError, setAccessReviewError] = useState("");
  const [accessReviewNotice, setAccessReviewNotice] = useState("");
  const [filter, setFilter] = useState<"all" | "active" | Status>("all");
  const [serviceFilter, setServiceFilter] = useState<"all" | CareCase["type"]>(
    "all",
  );
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<StaffAction | null>(null);
  const [updating, setUpdating] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const sessionToken = useRef<string | null>(null);
  const loadSequence = useRef(0);
  const configSequence = useRef(0);
  const invitationSequence = useRef(0);
  const invitationMutationToken = useRef<string | null>(null);
  const accessReviewSequence = useRef(0);
  const accessReviewMutationToken = useRef<string | null>(null);
  const detailRef = useRef<HTMLHeadingElement>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const membership = session?.memberships.find(
    ({ id }) => id === session.membershipId,
  );
  const teamAdmin = membership?.teamAdmin === true;
  const reviewerOnly =
    membership?.configAccess === "review" || config?.access === "review";
  const brand =
    (config?.branchLocked ? config.brand : config?.organizationBrand) ??
    platformBrand;

  const clearScope = useCallback(() => {
    sessionToken.current = null;
    loadSequence.current += 1;
    configSequence.current += 1;
    invitationSequence.current += 1;
    invitationMutationToken.current = null;
    accessReviewSequence.current += 1;
    accessReviewMutationToken.current = null;
    setSession(null);
    setConfig(null);
    setConfigLoading(false);
    setConfigUpdating(false);
    setConfigError("");
    setConfigNotice("");
    setInvitations(null);
    setInvitationLoading(false);
    setInvitationUpdating(false);
    setInvitationError("");
    setInvitationNotice("");
    setAccessReviews(null);
    setAccessReviewLoading(false);
    setAccessReviewUpdating(false);
    setAccessReviewError("");
    setAccessReviewNotice("");
    setCases([]);
    setSelectedId(null);
    setPendingAction(null);
    setLoading(false);
    setUpdating(false);
    setUpdatedAt(null);
    setView("overview");
    setFilter("all");
    setServiceFilter("all");
    setQuery("");
    setMenuOpen(false);
    setPassword("");
    setCode("");
    setError("");
    setNotice("");
  }, []);

  const expireSession = useCallback(() => {
    clearScope();
    setError("Your session has expired. Please sign in again.");
  }, [clearScope]);

  const loadCases = useCallback(
    async (token: string) => {
      if (sessionToken.current !== token) return;
      const request = ++loadSequence.current;
      setLoading(true);
      setError("");
      try {
        const received = new Map<string, CareCase>();
        let cursor: string | null = null;
        do {
          const path: string = cursor
            ? `/cases?after=${encodeURIComponent(cursor)}`
            : "/cases";
          const data: { items: CareCase[]; next: string | null } = await api(
            path,
            {},
            token,
          );
          if (
            sessionToken.current !== token ||
            loadSequence.current !== request
          )
            return;
          for (const item of data.items) received.set(item.id, item);
          cursor = data.next;
        } while (cursor);
        setCases([...received.values()]);
        setSelectedId((previous) =>
          previous && received.has(previous) ? previous : null,
        );
        setPendingAction(null);
        setUpdatedAt(new Date());
      } catch (e) {
        if (sessionToken.current !== token) return;
        if (e instanceof ApiError && e.status === 401) expireSession();
        else if (loadSequence.current === request) {
          setCases([]);
          setSelectedId(null);
          setPendingAction(null);
          setUpdatedAt(null);
          setError(errorMessage(e));
        }
      } finally {
        if (sessionToken.current === token && loadSequence.current === request)
          setLoading(false);
      }
    },
    [expireSession],
  );

  const loadConfig = useCallback(
    async (token: string, branchId?: string | null) => {
      if (sessionToken.current !== token) return;
      const request = ++configSequence.current;
      setConfigLoading(true);
      setConfigError("");
      try {
        const data = await api<BrandConfig>(configPath(branchId), {}, token);
        if (
          sessionToken.current !== token ||
          configSequence.current !== request
        )
          return;
        setConfig(data);
        if (data.access === "review")
          setView((current) =>
            current === "invitations" ? current : "settings",
          );
      } catch (e) {
        if (sessionToken.current !== token) return;
        if (e instanceof ApiError && e.status === 401) expireSession();
        else if (configSequence.current === request) {
          setConfig(null);
          setConfigError(errorMessage(e));
        }
      } finally {
        if (
          sessionToken.current === token &&
          configSequence.current === request
        )
          setConfigLoading(false);
      }
    },
    [expireSession],
  );

  const loadInvitations = useCallback(
    async (token: string, refreshMemberships = false) => {
      if (sessionToken.current !== token) return;
      const request = ++invitationSequence.current;
      setInvitationLoading(true);
      setInvitationError("");
      const [list, profile] = await Promise.allSettled([
        api<InvitationInbox>("/invitations", {}, token),
        refreshMemberships
          ? api<Omit<Session, "token">>("/auth/session", {}, token)
          : Promise.resolve(null),
      ]);
      if (
        sessionToken.current !== token ||
        invitationSequence.current !== request
      )
        return;
      if (
        [list, profile].some(
          (result) =>
            result.status === "rejected" &&
            result.reason instanceof ApiError &&
            result.reason.status === 401,
        )
      ) {
        expireSession();
        return;
      }
      if (list.status === "fulfilled") {
        setInvitations(list.value);
      } else {
        setInvitations(null);
        setInvitationError(errorMessage(list.reason));
      }
      if (profile.status === "fulfilled" && profile.value) {
        setSession({ ...profile.value, token });
      } else if (profile.status === "rejected") {
        setInvitationError((previous) =>
          [
            previous,
            "Unable to refresh your organization memberships. Refresh to try again.",
          ]
            .filter(Boolean)
            .join(" "),
        );
      }
      setInvitationLoading(false);
    },
    [expireSession],
  );

  async function updateInvitation(action: InvitationAction): Promise<boolean> {
    if (
      !session ||
      sessionToken.current !== session.token ||
      invitationMutationToken.current ||
      invitationLoading ||
      !invitations ||
      invitations.admin !== teamAdmin ||
      (teamAdmin ? action.type === "accept" : action.type !== "accept")
    )
      return false;

    const token = session.token;
    invitationMutationToken.current = token;
    setInvitationUpdating(true);
    setInvitationError("");
    setInvitationNotice("");
    try {
      if (action.type === "role") {
        await api(
          "/invitations/roles",
          {
            method: "POST",
            body: JSON.stringify({
              name: action.name,
              branchId: action.branchId,
              permissions: action.permissions,
            }),
          },
          token,
        );
      } else if (action.type === "retire") {
        await api(
          "/invitations/roles/" + encodeURIComponent(action.id),
          { method: "DELETE" },
          token,
        );
      } else if (action.type === "send") {
        await api<void>(
          "/invitations",
          {
            method: "POST",
            body: JSON.stringify({
              account: action.account,
              caseRoleId: action.caseRoleId,
            }),
          },
          token,
          true,
        );
      } else {
        const path = `/invitations/${encodeURIComponent(action.id)}`;
        await api(
          action.type === "accept" ? `${path}/accept` : path,
          {
            method: action.type === "accept" ? "POST" : "DELETE",
          },
          token,
        );
      }
      if (sessionToken.current !== token) return false;
      setInvitationNotice(
        action.type === "role"
          ? "Branch role created. Select it before sending an invitation."
          : action.type === "retire"
            ? "Role retired. Existing invitations and access remain unchanged."
            : action.type === "send"
              ? "Invitation sent."
              : action.type === "accept"
                ? "Invitation accepted."
                : "Invitation revoked.",
      );
      await loadInvitations(token, action.type === "accept");
      return sessionToken.current === token;
    } catch (e) {
      if (sessionToken.current !== token) return false;
      if (e instanceof ApiError && e.status === 401) {
        expireSession();
      } else {
        await loadInvitations(token, action.type === "accept");
        if (sessionToken.current === token) {
          setInvitationError((previous) =>
            [errorMessage(e), previous].filter(Boolean).join(" "),
          );
        }
      }
      return false;
    } finally {
      if (sessionToken.current === token) {
        invitationMutationToken.current = null;
        setInvitationUpdating(false);
      }
    }
  }

  const loadAccessReviews = useCallback(
    async (token: string) => {
      if (sessionToken.current !== token) return;
      const request = ++accessReviewSequence.current;
      setAccessReviewLoading(true);
      setAccessReviewError("");
      try {
        const data = await api<AccessReviewList>("/access-reviews", {}, token);
        if (
          sessionToken.current === token &&
          accessReviewSequence.current === request
        )
          setAccessReviews(data);
      } catch (e) {
        if (
          sessionToken.current !== token ||
          accessReviewSequence.current !== request
        )
          return;
        if (e instanceof ApiError && e.status === 401) expireSession();
        else {
          setAccessReviews(null);
          setAccessReviewError(errorMessage(e));
        }
      } finally {
        if (
          sessionToken.current === token &&
          accessReviewSequence.current === request
        )
          setAccessReviewLoading(false);
      }
    },
    [expireSession],
  );

  async function updateAccessReview(action: AccessReviewAction) {
    if (
      !teamAdmin ||
      !session ||
      sessionToken.current !== session.token ||
      accessReviewMutationToken.current ||
      accessReviewLoading ||
      !accessReviews?.items.some(
        (item) =>
          item.id === action.id &&
          item.active &&
          item.reviewedAt === action.reviewedAt,
      )
    )
      return;

    const token = session.token;
    accessReviewMutationToken.current = token;
    setAccessReviewUpdating(true);
    setAccessReviewError("");
    setAccessReviewNotice("");
    try {
      await api<void>(
        `/access-reviews/${encodeURIComponent(action.id)}`,
        {
          method: "POST",
          body: JSON.stringify({
            decision: action.decision,
            reviewedAt: action.reviewedAt,
          }),
        },
        token,
      );
      if (sessionToken.current !== token) return;
      setAccessReviewNotice(
        action.decision === "retain" ? "Access retained." : "Access revoked.",
      );
      await loadAccessReviews(token);
    } catch (e) {
      if (sessionToken.current !== token) return;
      if (e instanceof ApiError && e.status === 401) expireSession();
      else {
        await loadAccessReviews(token);
        if (sessionToken.current === token) {
          const message =
            e instanceof ApiError && (e.status === 409 || e.status === 404)
              ? "This membership has changed. Review the latest access details before trying again."
              : errorMessage(e);
          setAccessReviewError((previous) =>
            [message, previous].filter(Boolean).join(" "),
          );
        }
      }
    } finally {
      if (sessionToken.current === token) {
        accessReviewMutationToken.current = null;
        setAccessReviewUpdating(false);
      }
    }
  }

  async function updateConfig(change: ConfigChange) {
    if (
      !session ||
      !config ||
      configLoading ||
      configUpdating ||
      sessionToken.current !== session.token
    )
      return;
    const token = session.token;
    setConfigUpdating(true);
    setConfigError("");
    setConfigNotice("");
    const method = "action" in change ? "PATCH" : "POST";
    try {
      const data = await api<BrandConfig>(
        configPath(config.branchId),
        {
          method,
          body: JSON.stringify(change),
        },
        token,
      );
      if (sessionToken.current !== token) return;
      setConfig(data);
      setConfigNotice(
        "action" in change
          ? change.action === "approve"
            ? "Version approved."
            : "Branding published."
          : "Branding draft saved.",
      );
    } catch (e) {
      if (sessionToken.current !== token) return;
      if (e instanceof ApiError && e.status === 401) expireSession();
      else if (e instanceof ApiError && e.status === 409) {
        await loadConfig(token, config.branchId);
        if (sessionToken.current === token)
          setConfigError(
            "The branding version changed. Review the latest history and try again.",
          );
      } else setConfigError(errorMessage(e));
    } finally {
      if (sessionToken.current === token) setConfigUpdating(false);
    }
  }

  function activateSession(next: Session) {
    const member = next.memberships.find(({ id }) => id === next.membershipId);
    sessionToken.current = next.token;
    setSession(next);
    if (member?.teamAdmin) {
      setView("invitations");
      void loadInvitations(next.token);
      return;
    }
    const reviewer = member?.configAccess === "review";
    setView(reviewer ? "settings" : "overview");
    void loadConfig(next.token);
    if (!reviewer) void loadCases(next.token);
  }

  async function signIn(event: React.FormEvent) {
    event.preventDefault();
    setSigningIn(true);
    setError("");
    setNotice("");
    try {
      const next = await api<Session>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ account: account.trim(), password, code }),
      });
      activateSession(next);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setPassword("");
      setCode("");
      setSigningIn(false);
    }
  }

  async function switchOrganization(membershipId: string) {
    if (
      !session ||
      sessionToken.current !== session.token ||
      membershipId === session.membershipId
    )
      return;
    const token = session.token;
    setSwitching(true);
    clearScope();
    try {
      const next = await api<Session>(
        "/auth/switch",
        { method: "POST", body: JSON.stringify({ membershipId }) },
        token,
      );
      activateSession(next);
    } catch (e) {
      void api<void>("/auth/session", { method: "DELETE" }, token).catch(
        () => {},
      );
      if (e instanceof ApiError && e.status === 401) expireSession();
      else
        setError(
          `Unable to switch organizations. ${errorMessage(e)} Sign in again.`,
        );
    } finally {
      setSwitching(false);
    }
  }

  async function signOut(everywhere = false) {
    if (
      everywhere &&
      !window.confirm(
        "Sign out of all sessions for this staff account across every organization?",
      )
    )
      return;
    if (!session || sessionToken.current !== session.token) return;
    setSigningOut(true);
    const token = session.token;
    clearScope();
    try {
      await api<void>(
        everywhere ? "/auth/sessions" : "/auth/session",
        { method: "DELETE" },
        token,
      );
      setNotice(
        everywhere ? "Signed out of all staff sessions." : "Signed out.",
      );
    } catch {
      setNotice(
        "Signed out of this workspace. The server could not confirm session revocation.",
      );
    } finally {
      setSigningOut(false);
    }
  }

  const counts = useMemo(() => {
    const total: Record<Status, number> = {
      REQUESTED: 0,
      REVIEWING: 0,
      CONFIRMED: 0,
      DECLINED: 0,
      WITHDRAWN: 0,
    };
    for (const item of cases) total[item.status] += 1;
    return total;
  }, [cases]);

  const filteredCases = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return cases
      .filter((item) => {
        const matchesStatus =
          filter === "all" ||
          (filter === "active"
            ? activeStatuses.includes(item.status)
            : item.status === filter);
        const matchesService =
          serviceFilter === "all" || item.type === serviceFilter;
        const matchesQuery =
          !needle ||
          [
            item.service,
            item.provider,
            item.origin,
            item.destination,
            item.id,
          ].some((value) => value.toLocaleLowerCase().includes(needle));
        return matchesStatus && matchesService && matchesQuery;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [cases, filter, serviceFilter, query]);

  const selected = cases.find((item) => item.id === selectedId);
  useEffect(() => {
    if (selectedId) detailRef.current?.focus();
  }, [selectedId]);
  useEffect(() => {
    if (session && !switching && !signingOut) workspaceRef.current?.focus();
  }, [session?.token, switching, signingOut]);

  function navigate(nextView: View, nextFilter: typeof filter = "all") {
    if (!session || sessionToken.current !== session.token) return;
    if (
      teamAdmin &&
      nextView !== "invitations" &&
      nextView !== "access-reviews"
    )
      return;
    if (!teamAdmin && nextView === "access-reviews") return;
    if (reviewerOnly && nextView !== "settings" && nextView !== "invitations")
      return;
    if (nextView === "settings" && !configUpdating)
      void loadConfig(session.token, config?.branchId);
    if (nextView === "invitations" && !invitationMutationToken.current)
      void loadInvitations(session.token, true);
    if (nextView === "access-reviews" && !accessReviewMutationToken.current)
      void loadAccessReviews(session.token);
    setView(nextView);
    setFilter(nextFilter);
    setServiceFilter("all");
    setQuery("");
    setSelectedId(null);
    setPendingAction(null);
    if (menuOpen) workspaceRef.current?.focus();
    setMenuOpen(false);
  }

  async function updateCase() {
    if (
      !selected ||
      !session ||
      !pendingAction ||
      sessionToken.current !== session.token
    )
      return;
    setUpdating(true);
    setError("");
    setNotice("");
    const token = session.token;
    const action = pendingAction;
    try {
      const updated = await api<CareCase>(
        `/cases/${encodeURIComponent(selected.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: action, version: selected.version }),
        },
        token,
      );
      if (sessionToken.current !== token) return;
      setCases((previous) =>
        previous.map((item) => (item.id === updated.id ? updated : item)),
      );
      setUpdatedAt(new Date());
      setNotice(
        `Request updated to ${statusLabels[updated.status].toLowerCase()}.`,
      );
      setPendingAction(null);
    } catch (e) {
      if (sessionToken.current !== token) return;
      if (e instanceof ApiError && e.status === 401) expireSession();
      else if (
        e instanceof ApiError &&
        (e.status === 409 || e.status === 404)
      ) {
        setPendingAction(null);
        await loadCases(token);
        if (sessionToken.current === token)
          setError(
            "The request changed or is no longer shared with your organization. Review the refreshed queue.",
          );
      } else setError(errorMessage(e));
    } finally {
      if (sessionToken.current === token) setUpdating(false);
    }
  }

  if (switching || signingOut) {
    return (
      <main className="session-transition">
        <Brand />
        <p role="status">
          {switching ? "Switching organizations…" : "Signing out…"}
        </p>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="signin">
        <section
          className="signin-intro"
          aria-label="MediCompare staff workspace"
        >
          <Brand />
          <div className="intro-copy">
            <span className="eyebrow">
              <span className="small-dot" /> Provider workspace
            </span>
            <h1>
              Every care request.
              <br />
              <em>One clear view.</em>
            </h1>
            <p>
              Manage outpatient and procedure requests, coordinate reviews, and
              help patients take the next step in their care.
            </p>
            <div className="intro-features">
              <div>
                <span aria-hidden="true">✓</span>
                <div>
                  <strong>Organized intake</strong>
                  <p>Review incoming requests across destinations.</p>
                </div>
              </div>
              <div>
                <span aria-hidden="true">✓</span>
                <div>
                  <strong>Clear accountability</strong>
                  <p>Track updates within your organization.</p>
                </div>
              </div>
            </div>
          </div>
          <p className="intro-footer">
            MediCompare Global · Provider operations
          </p>
        </section>
        <section className="signin-panel">
          {pairing ? (
            <StaffPairing
              api={api}
              docker={docker}
              recover={pairing === "recover"}
              close={(name) => {
                setPairing(null);
                if (name) {
                  setAccount(name);
                  setNotice(
                    "Authenticator saved. Wait for the next code before signing in.",
                  );
                }
              }}
            />
          ) : (
            <form className="signin-form" method="post" onSubmit={signIn}>
              <div className="mobile-brand">
                <Brand />
              </div>
              <span className="label-muted">STAFF ACCESS</span>
              <h2>Welcome to your workspace</h2>
              <p className="muted">
                Sign in with your staff credentials and a current authenticator
                code.
              </p>
              <fieldset disabled={signingIn}>
                <legend className="sr-only">Staff credentials</legend>
                <div className="credential-fields">
                  <label htmlFor="account">Account</label>
                  <input
                    id="account"
                    name="account"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="e.g. delhi"
                    value={account}
                    required
                    onChange={(event) => setAccount(event.target.value)}
                  />
                  <label htmlFor="password">Password</label>
                  <input
                    id="password"
                    name="password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    required
                    onChange={(event) => setPassword(event.target.value)}
                  />
                  <label htmlFor="code">Authenticator code</label>
                  <input
                    id="code"
                    name="code"
                    type="password"
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={code}
                    required
                    aria-describedby="code-help"
                    onChange={(event) => setCode(event.target.value)}
                  />
                  <p id="code-help">Enter the current six-digit code.</p>
                </div>
              </fieldset>
              {error && (
                <p role="alert" className="message error">
                  {error}
                </p>
              )}
              {notice && (
                <p role="status" className="message success">
                  {notice}
                </p>
              )}
              <button
                className="button primary wide"
                type="submit"
                disabled={signingIn}
              >
                {signingIn ? "Signing in…" : "Enter staff workspace"}
                <span aria-hidden="true">→</span>
              </button>
              <div className="pair-actions">
                <button
                  type="button"
                  disabled={signingIn}
                  data-testid="staff-enroll"
                  onClick={() => beginPairing("enroll")}
                >
                  Activate invitation
                </button>
                <button
                  type="button"
                  disabled={signingIn}
                  data-testid="staff-recover"
                  onClick={() => beginPairing("recover")}
                >
                  Recover staff access
                </button>
              </div>
              <div className="demo-note">
                <span className="small-dot" aria-hidden="true" />
                <div>
                  <strong>Local demonstration</strong>
                  <p>
                    Run{" "}
                    <code>
                      {docker
                        ? ".local/dc run --rm --no-deps bootstrap pnpm staff:code delhi-admin"
                        : "pnpm staff:code delhi-admin"}
                    </code>{" "}
                    in the local terminal to retrieve the demo team
                    administrator credentials and current authenticator code.
                  </p>
                </div>
              </div>
            </form>
          )}
        </section>
      </main>
    );
  }

  const stats: Array<{
    label: string;
    value: number;
    filter: typeof filter;
    description: string;
    tone: string;
  }> = [
    {
      label: "Total requests",
      value: cases.length,
      filter: "all",
      description: "Shared care requests",
      tone: "all",
    },
    {
      label: "Awaiting review",
      value: counts.REQUESTED,
      filter: "REQUESTED",
      description: "New requests to triage",
      tone: "requested",
    },
    {
      label: "In review",
      value: counts.REVIEWING,
      filter: "REVIEWING",
      description: "Under provider review",
      tone: "reviewing",
    },
    {
      label: "Confirmed",
      value: counts.CONFIRMED,
      filter: "CONFIRMED",
      description: "Provider confirmed",
      tone: "confirmed",
    },
  ];

  return (
    <div className="workspace">
      <a className="skip-link" href="#main-content">
        Skip to main content
      </a>
      <aside
        id="workspace-sidebar"
        className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}
      >
        <Brand name={brand} />
        <div className="org-card">
          <span className="org-avatar" aria-hidden="true">
            {session.user.organization.slice(0, 2).toUpperCase()}
          </span>
          <div>
            <strong>{session.user.organization}</strong>
            <span>Provider organization</span>
          </div>
        </div>
        {session.memberships.length > 1 && (
          <label className="organization-select" htmlFor="organization">
            <span>Organization</span>
            <select
              id="organization"
              value={session.membershipId}
              onChange={(event) => void switchOrganization(event.target.value)}
            >
              {session.memberships.map((membership) => (
                <option key={membership.id} value={membership.id}>
                  {membership.organization}
                </option>
              ))}
            </select>
          </label>
        )}
        <nav aria-label="Workspace navigation">
          <span className="nav-section">WORKSPACE</span>
          {!reviewerOnly && !teamAdmin && (
            <>
              <button
                className={`nav-button ${view === "overview" ? "active" : ""}`}
                aria-current={view === "overview" ? "page" : undefined}
                onClick={() => navigate("overview")}
              >
                <span className="nav-icon overview-icon" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                  <i />
                </span>
                Overview
              </button>
              <button
                className={`nav-button ${view === "queue" ? "active" : ""}`}
                aria-current={view === "queue" ? "page" : undefined}
                onClick={() => navigate("queue")}
              >
                <span className="nav-icon queue-icon" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                Request queue
                <span className="nav-count">
                  {counts.REQUESTED + counts.REVIEWING}
                </span>
              </button>
            </>
          )}
          {!teamAdmin && (
            <button
              className={`nav-button ${view === "settings" ? "active" : ""}`}
              aria-current={view === "settings" ? "page" : undefined}
              onClick={() => navigate("settings")}
            >
              <span className="nav-icon settings-icon" aria-hidden="true">
                <i />
                <i />
              </span>
              Brand settings
            </button>
          )}
          <button
            className={`nav-button ${view === "invitations" ? "active" : ""}`}
            aria-current={view === "invitations" ? "page" : undefined}
            onClick={() => navigate("invitations")}
          >
            <span className="nav-icon invitation-icon" aria-hidden="true" />
            Invitations
          </button>
          {teamAdmin && (
            <button
              className={`nav-button ${view === "access-reviews" ? "active" : ""}`}
              aria-current={view === "access-reviews" ? "page" : undefined}
              onClick={() => navigate("access-reviews")}
            >
              <span className="nav-icon queue-icon" aria-hidden="true">
                <i />
                <i />
              </span>
              Access reviews
            </button>
          )}
        </nav>
        <div className="sidebar-bottom">
          <span className="demo-badge">
            <span className="small-dot" /> DEMO ENVIRONMENT
          </span>
          <div className="profile">
            <span className="profile-avatar" aria-hidden="true">
              {session.user.name.slice(0, 1).toUpperCase()}
            </span>
            <div>
              <strong>{session.user.name}</strong>
              <span>
                {teamAdmin
                  ? "Team administrator"
                  : reviewerOnly
                    ? "Configuration reviewer"
                    : membership?.caseReadOnly
                      ? "Case observer"
                      : "Provider staff"}
              </span>
            </div>
          </div>
          <button className="signout" onClick={() => void signOut()}>
            {signingOut ? "Signing out…" : "Sign out"}
            <span aria-hidden="true">↗</span>
          </button>
          <button className="signout" onClick={() => void signOut(true)}>
            End all staff sessions
          </button>
        </div>
      </aside>
      <main
        id="main-content"
        className="main-content"
        ref={workspaceRef}
        tabIndex={-1}
      >
        <header className="topbar">
          <button
            className="mobile-menu"
            onClick={() => setMenuOpen((previous) => !previous)}
            aria-expanded={menuOpen}
            aria-controls="workspace-sidebar"
            aria-label={menuOpen ? "Close navigation" : "Open navigation"}
          >
            ☰
          </button>
          <div className="breadcrumbs">
            <span>Provider workspace</span>
            <span aria-hidden="true">/</span>
            <strong>{viewLabels[view]}</strong>
          </div>
          <button
            className="button secondary refresh"
            disabled={
              view === "invitations"
                ? invitationLoading || invitationUpdating
                : view === "access-reviews"
                  ? accessReviewLoading || accessReviewUpdating
                  : loading ||
                    updating ||
                    signingOut ||
                    configLoading ||
                    configUpdating
            }
            onClick={() =>
              view === "invitations"
                ? loadInvitations(session.token, true)
                : view === "access-reviews"
                  ? loadAccessReviews(session.token)
                  : view === "settings"
                    ? loadConfig(session.token, config?.branchId)
                    : loadCases(session.token)
            }
          >
            <span aria-hidden="true">↻</span>
            {(
              view === "invitations"
                ? invitationLoading
                : view === "access-reviews"
                  ? accessReviewLoading
                  : loading || configLoading
            )
              ? "Refreshing…"
              : "Refresh"}
          </button>
        </header>
        <div className="workspace-content">
          {view === "access-reviews" && teamAdmin ? (
            <>
              <div className="page-heading">
                <div>
                  <h1>Access reviews</h1>
                  <p>
                    Review accepted coordinator memberships for{" "}
                    {session.user.organization}.
                  </p>
                </div>
              </div>
              {accessReviewError && (
                <p role="alert" className="message error">
                  {accessReviewError}
                </p>
              )}
              {accessReviewNotice && (
                <p role="status" className="message success">
                  {accessReviewNotice}
                </p>
              )}
              <AccessReviews
                key={session.membershipId}
                reviews={accessReviews}
                organization={session.user.organization}
                loading={accessReviewLoading}
                updating={accessReviewUpdating}
                change={updateAccessReview}
              />
            </>
          ) : view === "invitations" || teamAdmin ? (
            <>
              <div className="page-heading">
                <div>
                  <h1>Invitations</h1>
                  <p>
                    {teamAdmin
                      ? "Manage staff onboarding for your organization."
                      : "Review invitations to join other provider organizations."}
                  </p>
                </div>
              </div>
              {invitationError && (
                <p role="alert" className="message error">
                  {invitationError}
                </p>
              )}
              {invitationNotice && (
                <p role="status" className="message success">
                  {invitationNotice}
                </p>
              )}
              <Invitations
                key={session.membershipId}
                inbox={invitations}
                organization={session.user.organization}
                admin={teamAdmin}
                loading={invitationLoading}
                updating={invitationUpdating}
                change={updateInvitation}
              />
            </>
          ) : view === "settings" || reviewerOnly ? (
            <>
              <div className="page-heading">
                <div>
                  <h1>Brand settings</h1>
                  <p>
                    Configure the branding of your organization's staff
                    workspace.
                  </p>
                </div>
              </div>
              {config && (config.branches.length > 0 || config.branchId) && (
                <div className="config-form scope-picker">
                  <label htmlFor="branding-scope">Branding scope</label>
                  <select
                    id="branding-scope"
                    value={config.branchId ?? ""}
                    disabled={
                      configLoading ||
                      configUpdating ||
                      signingOut ||
                      config.branchLocked
                    }
                    onChange={(event) => {
                      setConfigNotice("");
                      void loadConfig(session.token, event.target.value);
                    }}
                  >
                    {!config.branchLocked && (
                      <option value="">Organization</option>
                    )}
                    {config.branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.provider}
                      </option>
                    ))}
                  </select>
                  {configLoading && <p role="status">Loading branding…</p>}
                </div>
              )}
              {configError && (
                <p role="alert" className="message error">
                  {configError}
                </p>
              )}
              {configNotice && (
                <p role="status" className="message success">
                  {configNotice}
                </p>
              )}
              {config ? (
                <BrandSettings
                  key={`${session.membershipId}:${config.branchId}:${config.history[0]?.version ?? 0}`}
                  config={config}
                  busy={configLoading || configUpdating || signingOut}
                  change={updateConfig}
                />
              ) : (
                <section className="panel empty-state" role="status">
                  {configLoading
                    ? "Loading organization settings…"
                    : "Brand settings are unavailable. Refresh to try again."}
                </section>
              )}
            </>
          ) : (
            <>
              <div className="page-heading">
                <div>
                  <span className="eyebrow dark">
                    <span className="small-dot" /> PROVIDER OPERATIONS
                  </span>
                  <h1>
                    {view === "overview" ? "Care operations" : "Request queue"}
                  </h1>
                  <p>
                    {view === "overview"
                      ? "An overview of your organization’s currently shared care requests."
                      : "Find and manage outpatient and surgery requests for your organization."}
                  </p>
                </div>
                <div className="refresh-info">
                  {updatedAt
                    ? `Updated ${updatedAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                    : "Waiting for request data"}
                  <span>All times shown in your local timezone</span>
                </div>
              </div>
              {error && (
                <p className="message error" role="alert">
                  {error}
                </p>
              )}
              {notice && (
                <p className="message success" role="status">
                  {notice}
                </p>
              )}
              {view === "overview" && (
                <>
                  <section
                    className="metrics"
                    aria-label="Request summary"
                    aria-busy={loading}
                  >
                    {stats.map((stat) => (
                      <button
                        className="metric-card"
                        key={stat.filter}
                        onClick={() => navigate("queue", stat.filter)}
                      >
                        <span className="metric-label">
                          <span
                            className={`metric-symbol ${stat.tone}`}
                            aria-hidden="true"
                          />
                          {stat.label}
                          <span className="metric-arrow" aria-hidden="true">
                            ↗
                          </span>
                        </span>
                        <strong>
                          {loading && !updatedAt
                            ? "—"
                            : updatedAt
                              ? stat.value
                              : "—"}
                        </strong>
                        <span className="metric-description">
                          {stat.description}
                        </span>
                      </button>
                    ))}
                  </section>
                  <section className="chart-grid">
                    <div className="panel chart-panel">
                      <div className="panel-header">
                        <div>
                          <h2>Request pipeline</h2>
                          <p>Current status across shared requests</p>
                        </div>
                        <span className="panel-tag">All time</span>
                      </div>
                      <div
                        className="bars"
                        role="group"
                        aria-label="Request counts by status"
                      >
                        {statuses.map((status) => (
                          <button
                            className="bar-row"
                            key={status}
                            onClick={() => navigate("queue", status)}
                          >
                            <span>{statusLabels[status]}</span>
                            <span className="bar-track" aria-hidden="true">
                              <span
                                className={`bar-fill ${status.toLowerCase()}`}
                                style={{
                                  width: cases.length
                                    ? `${(counts[status] / cases.length) * 100}%`
                                    : "0%",
                                }}
                              />
                            </span>
                            <strong>{updatedAt ? counts[status] : "—"}</strong>
                          </button>
                        ))}
                      </div>
                      <p className="chart-foot">
                        Each request appears in its current status once.
                      </p>
                    </div>
                    <div className="panel chart-panel">
                      <div className="panel-header">
                        <div>
                          <h2>Journey mix</h2>
                          <p>Patient origin to treatment destination</p>
                        </div>
                      </div>
                      <div
                        className="journey-chart"
                        role="group"
                        aria-label="Request counts by journey type"
                      >
                        {Object.entries(journeyLabels).map(([key, label]) => {
                          const count = cases.filter(
                            (item) => item.journey === key,
                          ).length;
                          return (
                            <div className="journey-row" key={key}>
                              <span className="journey-label">
                                <span
                                  className={`journey-dot journey-${key.toLowerCase()}`}
                                  aria-hidden="true"
                                />
                                {label}
                              </span>
                              <strong>{updatedAt ? count : "—"}</strong>
                            </div>
                          );
                        })}
                      </div>
                      <p className="chart-foot">
                        Includes local, domestic and cross-border care.
                      </p>
                    </div>
                  </section>
                </>
              )}
              <section
                className="panel requests-panel"
                aria-labelledby="request-heading"
              >
                <div className="panel-header request-header">
                  <div>
                    <h2 id="request-heading">
                      {view === "overview"
                        ? "Recent requests"
                        : "Shared requests"}
                    </h2>
                    <p>
                      {view === "overview"
                        ? "Latest requests received by your organization"
                        : updatedAt
                          ? `${filteredCases.length} of ${cases.length} requests`
                          : "Request data will appear here"}
                    </p>
                  </div>
                  {view === "overview" && (
                    <button
                      className="text-button"
                      onClick={() => navigate("queue")}
                    >
                      View all requests <span aria-hidden="true">→</span>
                    </button>
                  )}
                </div>
                {view === "queue" && (
                  <div className="filters">
                    <label className="search-label">
                      <span>Search requests</span>
                      <input
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder="Search service, provider or location"
                      />
                    </label>
                    <label>
                      <span>Status</span>
                      <select
                        value={filter}
                        onChange={(event) =>
                          setFilter(event.target.value as typeof filter)
                        }
                      >
                        <option value="all">All statuses</option>
                        <option value="active">Active requests</option>
                        {statuses.map((status) => (
                          <option key={status} value={status}>
                            {statusLabels[status]}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      <span>Service type</span>
                      <select
                        value={serviceFilter}
                        onChange={(event) =>
                          setServiceFilter(
                            event.target.value as typeof serviceFilter,
                          )
                        }
                      >
                        <option value="all">All services</option>
                        <option value="OPD">Outpatient</option>
                        <option value="SURGERY">Surgery</option>
                      </select>
                    </label>
                  </div>
                )}
                {loading && !updatedAt ? (
                  <p className="empty-state" role="status">
                    Loading your organization’s requests…
                  </p>
                ) : !updatedAt ? (
                  <p className="empty-state">
                    Request data is unavailable. Refresh to try again.
                  </p>
                ) : !filteredCases.length ? (
                  <div className="empty-state">
                    <span className="empty-icon" aria-hidden="true">
                      ✓
                    </span>
                    <strong>
                      {cases.length
                        ? "No matching requests"
                        : "No care requests yet"}
                    </strong>
                    <p>
                      {cases.length
                        ? "Try a different search or filter."
                        : "Patient requests sent to your organization will appear here."}
                    </p>
                  </div>
                ) : (
                  <div className="table-scroll">
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Service</th>
                          <th scope="col">Care journey</th>
                          <th scope="col">Status</th>
                          <th scope="col">Received</th>
                          <th scope="col">
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {(view === "overview"
                          ? filteredCases.slice(0, 5)
                          : filteredCases
                        ).map((item) => (
                          <tr key={item.id}>
                            <td>
                              <strong>{item.service}</strong>
                              <span>
                                {serviceLabels[item.type]} · {item.provider}
                              </span>
                            </td>
                            <td>
                              <strong>{journeyLabels[item.journey]}</strong>
                              <span>
                                {item.origin} → {item.destination}
                              </span>
                            </td>
                            <td>
                              <StatusPill status={item.status} />
                            </td>
                            <td className="date-cell">
                              {formatDate(item.createdAt)}
                            </td>
                            <td>
                              <button
                                className="text-button row-action"
                                onClick={() => {
                                  setSelectedId(item.id);
                                  setPendingAction(null);
                                  setNotice("");
                                }}
                                disabled={updating || signingOut}
                                aria-label={`View ${item.service} request from ${item.origin}`}
                              >
                                View <span aria-hidden="true">→</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
              {selected && (
                <section
                  className="panel detail-panel"
                  aria-labelledby="detail-heading"
                >
                  <div className="panel-header">
                    <div>
                      <span className="label-muted">REQUEST DETAILS</span>
                      <h2 id="detail-heading" ref={detailRef} tabIndex={-1}>
                        {selected.service}
                      </h2>
                      <p>
                        {selected.provider} · {serviceLabels[selected.type]}
                      </p>
                    </div>
                    <button
                      className="button secondary"
                      disabled={updating}
                      onClick={() => {
                        setSelectedId(null);
                        setPendingAction(null);
                      }}
                    >
                      Close
                    </button>
                  </div>
                  <div className="detail-content">
                    <dl className="detail-grid">
                      <div>
                        <dt>Status</dt>
                        <dd>
                          <StatusPill status={selected.status} />
                        </dd>
                      </div>
                      <div>
                        <dt>Journey</dt>
                        <dd>{journeyLabels[selected.journey]}</dd>
                      </div>
                      <div>
                        <dt>Origin</dt>
                        <dd>{selected.origin}</dd>
                      </div>
                      <div>
                        <dt>Destination</dt>
                        <dd>{selected.destination}</dd>
                      </div>
                      <div>
                        <dt>Received</dt>
                        <dd>{formatDate(selected.createdAt)}</dd>
                      </div>
                      <div>
                        <dt>Last updated</dt>
                        <dd>{formatDate(selected.updatedAt)}</dd>
                      </div>
                      <div className="request-id">
                        <dt>Request reference</dt>
                        <dd>{selected.id}</dd>
                      </div>
                    </dl>
                    <div className="actions-panel">
                      {membership?.caseReadOnly ? (
                        <p>
                          Read-only access. Your role can view requests but
                          cannot change their status.
                        </p>
                      ) : (
                        <>
                          <h3>Manage request</h3>
                          {allowedActions(selected.status).length ? (
                            <p>Select the next status for this request.</p>
                          ) : (
                            <p>This request has reached its final status.</p>
                          )}
                          {selected.status === "REVIEWING" && (
                            <p>
                              Confirmation records provider acceptance of the
                              care request. Clinical decisions remain with the
                              provider.
                            </p>
                          )}
                          {pendingAction ? (
                            <div
                              className="confirmation"
                              role="group"
                              aria-label="Confirm status change"
                            >
                              <p>
                                <strong>
                                  Update status to{" "}
                                  {statusLabels[pendingAction].toLowerCase()}?
                                </strong>
                              </p>
                              <button
                                className={`button ${pendingAction === "DECLINED" ? "danger" : "primary"}`}
                                onClick={updateCase}
                                disabled={updating || loading}
                              >
                                {updating
                                  ? "Updating…"
                                  : "Confirm status change"}
                              </button>
                              <button
                                className="button secondary"
                                onClick={() => setPendingAction(null)}
                                disabled={updating}
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <div className="action-buttons">
                              {allowedActions(selected.status).map((action) => (
                                <button
                                  key={action}
                                  className={`button ${action === "DECLINED" ? "outline-danger" : "primary"}`}
                                  disabled={updating || loading || signingOut}
                                  onClick={() => setPendingAction(action)}
                                >
                                  {actionLabels[action]}
                                </button>
                              ))}
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </section>
              )}
            </>
          )}
          <footer>
            © {new Date().getFullYear()} {brand} · Local demonstration workspace
          </footer>
        </div>
      </main>
    </div>
  );
}
