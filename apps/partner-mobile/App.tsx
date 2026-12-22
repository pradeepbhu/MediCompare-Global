import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  AppState,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { colors } from "@medicompare/design-tokens";
import {
  api,
  canViewQueue,
  RequestError,
  type Case,
  type Login,
  type Profile,
  type Queue,
  type Session,
} from "./api";

const statuses: Record<Case["status"], string> = {
  REQUESTED: "New request",
  REVIEWING: "Under review",
  CONFIRMED: "Confirmed",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
};
const journeys: Record<Case["journey"], string> = {
  LOCAL: "Local care",
  INTERCITY: "Intercity care",
  INTERSTATE: "Interstate care",
  INTERNATIONAL: "International care",
};

function Action({
  label,
  onPress,
  disabled = false,
  primary = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.action,
        primary && styles.primary,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.actionText, primary && styles.white]}>{label}</Text>
    </Pressable>
  );
}
function Companion() {
  const [session, setSession] = useState<Session | null>(null);
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [items, setItems] = useState<Case[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [queueError, setQueueError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Case["status"] | "">("");
  const [foreground, setForeground] = useState(
    AppState.currentState !== "background" &&
      AppState.currentState !== "inactive",
  );
  const queueRequest = useRef<AbortController | null>(null);
  const authBusy = useRef(false);
  const token = session?.token;

  const clearQueue = useCallback(() => {
    queueRequest.current?.abort();
    queueRequest.current = null;
    setItems([]);
    setNext(null);
    setLoaded(false);
    setLoading(false);
    setQueueError("");
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
      if (state !== "active") clearQueue();
    });
    return () => {
      subscription.remove();
      queueRequest.current?.abort();
    };
  }, [clearQueue]);

  const loadQueue = useCallback(
    async (currentToken: string, after?: string) => {
      queueRequest.current?.abort();
      setQueueError("");
      if (!after) {
        setItems([]);
        setNext(null);
        setLoaded(false);
      }
      const controller = new AbortController();
      queueRequest.current = controller;
      setLoading(true);
      try {
        const profile = await api<Profile>(
          "/auth/session",
          { signal: controller.signal },
          currentToken,
        );
        if (controller.signal.aborted) return;
        setSession({ ...profile, token: currentToken });
        if (!canViewQueue(profile)) {
          clearQueue();
          return;
        }
        const queue = await api<Queue>(
          "/cases" + (after ? "?after=" + encodeURIComponent(after) : ""),
          { signal: controller.signal },
          currentToken,
        );
        if (controller.signal.aborted) return;
        setItems((previous) =>
          after
            ? [
                ...previous,
                ...queue.items.filter(
                  (item) =>
                    !previous.some((existing) => existing.id === item.id),
                ),
              ]
            : queue.items,
        );
        setNext(queue.next);
        setLoaded(true);
      } catch (cause) {
        if (controller.signal.aborted) return;
        setItems([]);
        setNext(null);
        setLoaded(false);
        if (cause instanceof RequestError && cause.status === 401) {
          setSession(null);
          setError("Your session expired or was revoked. Sign in again.");
        } else if (cause instanceof RequestError && cause.status === 403) {
          setQueueError("Your current membership has no case access.");
        } else
          setQueueError("Request queue unavailable. Refresh to try again.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [clearQueue],
  );
  useEffect(() => {
    if (token && foreground) void loadQueue(token);
    return () => queueRequest.current?.abort();
  }, [token, foreground, loadQueue]);

  function beginAction() {
    if (authBusy.current) return false;
    authBusy.current = true;
    setBusy(true);
    setError("");
    return true;
  }
  function endAction() {
    authBusy.current = false;
    setBusy(false);
  }
  async function signIn() {
    if (
      !/^[a-z0-9-]{1,64}$/.test(account.trim()) ||
      !password ||
      !/^\d{6}$/.test(code)
    ) {
      setError(
        "Enter your staff account, password and six-digit verification code.",
      );
      return;
    }
    if (!beginAction()) return;
    const body: Login = { account: account.trim(), password, code };
    setPassword("");
    setCode("");
    try {
      const result = await api<Session>("/auth/login", {
        method: "POST",
        body: JSON.stringify(body),
      });
      if (result.user.role !== "STAFF") throw new Error("Unexpected session");
      setAccount("");
      setSession(result);
    } catch (cause) {
      setError(
        cause instanceof RequestError &&
          (cause.status === 401 || cause.status === 403)
          ? "Sign-in failed. Check your staff credentials and verification code."
          : "Sign-in unavailable. Verify the local API connection and try again.",
      );
    } finally {
      endAction();
    }
  }
  async function signOut() {
    if (!session || !beginAction()) return;
    const current = session.token;
    clearQueue();
    setSession(null);
    setQuery("");
    setFilter("");
    setAccount("");
    setPassword("");
    setCode("");
    try {
      await api<void>("/auth/session", { method: "DELETE" }, current);
    } catch (cause) {
      if (!(cause instanceof RequestError && cause.status === 401))
        setError(
          "Signed out locally. Server session revocation could not be confirmed.",
        );
    } finally {
      endAction();
    }
  }
  async function switchMembership(id: string) {
    if (!session || id === session.membershipId || !beginAction()) return;
    clearQueue();
    setQuery("");
    setFilter("");
    try {
      const result = await api<Session>(
        "/auth/switch",
        { method: "POST", body: JSON.stringify({ membershipId: id }) },
        session.token,
      );
      setSession(result);
    } catch {
      setSession(null);
      setError("Membership switch could not be confirmed. Sign in again.");
    } finally {
      endAction();
    }
  }
  const visible = items.filter(
    (item) =>
      (!filter || item.status === filter) &&
      [item.service, item.provider, item.origin, item.destination]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  return (
    <SafeAreaView
      style={styles.screen}
      edges={["top", "bottom", "left", "right"]}
    >
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.brand}>✚ MediCompare Partner</Text>
        <Text style={styles.muted}>Local synthetic workspace</Text>
      </View>
      {!foreground ? (
        <View style={styles.content}>
          <Text style={styles.title}>Workspace paused</Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {!session ? (
            <>
              <View style={styles.hero}>
                <Text accessibilityRole="header" style={styles.heroTitle}>
                  Care operations
                </Text>
                <Text style={styles.heroCopy}>
                  Sign in to view the requests shared with your staff
                  membership.
                </Text>
              </View>
              <View style={styles.card}>
                <Text accessibilityRole="header" style={styles.title}>
                  Staff sign in
                </Text>
                <Text style={styles.label}>Account</Text>
                <TextInput
                  accessibilityLabel="Staff account"
                  style={styles.input}
                  value={account}
                  onChangeText={setAccount}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="off"
                  textContentType="none"
                  editable={!busy}
                />
                <Text style={styles.label}>Password</Text>
                <TextInput
                  accessibilityLabel="Password"
                  style={styles.input}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete="off"
                  textContentType="none"
                  editable={!busy}
                  maxLength={256}
                />
                <Text style={styles.label}>Verification code</Text>
                <TextInput
                  accessibilityLabel="Six-digit verification code"
                  value={code}
                  onChangeText={setCode}
                  style={styles.input}
                  keyboardType="number-pad"
                  maxLength={6}
                  autoComplete="off"
                  textContentType="none"
                  editable={!busy}
                />
                {!!error && (
                  <Text accessibilityRole="alert" style={styles.error}>
                    {error}
                  </Text>
                )}
                <Action
                  label={busy ? "Please wait…" : "Sign in"}
                  disabled={busy}
                  primary
                  onPress={() => void signIn()}
                />
                <Text style={styles.muted}>
                  Use your existing synthetic staff identity and MFA.
                  Credentials and session tokens are kept in memory only.
                </Text>
              </View>
            </>
          ) : (
            <>
              <View style={styles.hero}>
                <Text accessibilityRole="header" style={styles.heroTitle}>
                  {session.user.organization ?? "Staff workspace"}
                </Text>
                <Text style={styles.heroCopy}>
                  {session.user.name} · Read-only companion
                </Text>
              </View>
              <View style={styles.card}>
                <Text style={styles.label}>Active membership</Text>
                {session.memberships.map((membership) => (
                  <Action
                    key={membership.id}
                    disabled={busy || membership.id === session.membershipId}
                    primary={membership.id === session.membershipId}
                    label={
                      membership.organization +
                      (membership.id === session.membershipId
                        ? " · Active"
                        : "")
                    }
                    onPress={() => void switchMembership(membership.id)}
                  />
                ))}
                <Action
                  label="Sign out"
                  disabled={busy}
                  onPress={() => void signOut()}
                />
              </View>
              {busy ? (
                <Text style={styles.muted}>Updating session…</Text>
              ) : !canViewQueue(session) ? (
                <View style={styles.card}>
                  <Text accessibilityRole="header" style={styles.title}>
                    Case access unavailable
                  </Text>
                  <Text style={styles.muted}>
                    This staff membership has no care request access.
                  </Text>
                </View>
              ) : (
                <>
                  <View style={styles.sectionHeader}>
                    <Text accessibilityRole="header" style={styles.title}>
                      Shared requests
                    </Text>
                    <Action
                      label="Refresh"
                      disabled={loading}
                      onPress={() => void loadQueue(session.token)}
                    />
                  </View>
                  {loading && (
                    <View style={styles.card}>
                      <ActivityIndicator color={colors.teal} />
                      <Text
                        accessibilityLiveRegion="polite"
                        style={styles.muted}
                      >
                        Loading your scoped queue…
                      </Text>
                    </View>
                  )}
                  {!!queueError && (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {queueError}
                    </Text>
                  )}
                  {loaded && (
                    <>
                      <View style={styles.card}>
                        <Text style={styles.label}>Search loaded requests</Text>
                        <TextInput
                          accessibilityLabel="Search requests"
                          placeholder="Service, provider or destination"
                          placeholderTextColor={colors.muted}
                          style={styles.input}
                          value={query}
                          onChangeText={setQuery}
                        />
                        <Text style={styles.label}>Status</Text>
                        <View style={styles.actions}>
                          {(
                            ["", ...Object.keys(statuses)] as (
                              Case["status"] | ""
                            )[]
                          ).map((status) => (
                            <Pressable
                              key={status}
                              accessibilityRole="button"
                              accessibilityState={{
                                selected: filter === status,
                              }}
                              style={[
                                styles.action,
                                filter === status && styles.primary,
                              ]}
                              onPress={() => setFilter(status)}
                            >
                              <Text
                                style={[
                                  styles.actionText,
                                  filter === status && styles.white,
                                ]}
                              >
                                {status ? statuses[status] : "All"}
                              </Text>
                            </Pressable>
                          ))}
                        </View>
                      </View>
                      <Text style={styles.muted}>
                        {visible.length} of {items.length} loaded requests
                        {next ? " · More available" : ""}
                      </Text>
                      {!visible.length && (
                        <View style={styles.card}>
                          <Text style={styles.body}>
                            {items.length
                              ? "No matching requests."
                              : "No requests have been shared with this membership."}
                          </Text>
                        </View>
                      )}
                      {visible.map((item) => (
                        <View key={item.id} style={styles.card}>
                          <Text style={styles.pill}>
                            {statuses[item.status]}
                          </Text>
                          <Text
                            accessibilityRole="header"
                            style={styles.cardTitle}
                          >
                            {item.service}
                          </Text>
                          <Text style={styles.body}>{item.provider}</Text>
                          <Text style={styles.muted}>
                            {journeys[item.journey]} ·{" "}
                            {item.type === "OPD" ? "Outpatient" : "Surgery"}
                          </Text>
                          <Text style={styles.body}>
                            {item.origin} → {item.destination}
                          </Text>
                          <Text style={styles.muted}>
                            Received {new Date(item.createdAt).toLocaleString()}
                          </Text>
                          <Text style={styles.muted}>
                            Updated {new Date(item.updatedAt).toLocaleString()}
                          </Text>
                        </View>
                      ))}
                      {!!next && (
                        <Action
                          label="Load more requests"
                          disabled={loading}
                          onPress={() => void loadQueue(session.token, next)}
                        />
                      )}
                    </>
                  )}
                  <Text style={styles.muted}>
                    Only the active server-authorized membership’s shared
                    requests are displayed. Refresh to retrieve current access
                    and status.
                  </Text>
                </>
              )}
            </>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Companion />
    </SafeAreaProvider>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  header: {
    padding: 18,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  brand: { color: colors.tealDark, fontSize: 19, fontWeight: "800" },
  content: { padding: 18, paddingBottom: 28, gap: 14 },
  hero: {
    borderRadius: 24,
    backgroundColor: colors.tealDark,
    padding: 22,
    gap: 9,
  },
  heroTitle: { color: colors.surface, fontSize: 29, fontWeight: "700" },
  heroCopy: { fontSize: 16, lineHeight: 22, color: colors.tealLight },
  card: {
    padding: 17,
    borderRadius: 18,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    gap: 12,
  },
  title: { fontSize: 23, color: colors.ink, fontWeight: "700" },
  cardTitle: { fontSize: 21, color: colors.ink, fontWeight: "700" },
  label: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderRadius: 11,
    borderColor: colors.border,
    padding: 12,
    color: colors.ink,
    fontSize: 16,
  },
  body: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  error: { color: colors.error, fontSize: 15, fontWeight: "600" },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  action: {
    minHeight: 44,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: colors.border,
    justifyContent: "center",
    alignItems: "center",
  },
  actionText: { color: colors.tealDark, fontSize: 14, fontWeight: "700" },
  primary: { backgroundColor: colors.tealDark, borderColor: colors.tealDark },
  white: { color: colors.surface },
  disabled: { opacity: 0.65 },
  sectionHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    justifyContent: "space-between",
  },
  pill: {
    color: colors.tealDark,
    alignSelf: "flex-start",
    fontSize: 13,
    fontWeight: "700",
    padding: 8,
    borderRadius: 8,
    backgroundColor: colors.tealLight,
  },
});
