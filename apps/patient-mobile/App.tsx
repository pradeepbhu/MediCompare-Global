import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
  getCatalog,
  locationName,
  money,
  routeStatus,
  sameService,
  searchCatalog,
  type Catalog,
  type Mode,
  type Offer,
  type SearchFilters,
} from "./discovery";

import {
  getPatientHistory,
  getPatientProfile,
  RequestError,
  revokePatientSession,
  signInPatient,
  type PatientCase,
} from "./patient-api";

const modes: { value: Mode; label: string }[] = [
  { value: "local", label: "Near me" },
  { value: "anywhere", label: "Anywhere" },
  { value: "travel", label: "Medical travel" },
];
const types: { value: SearchFilters["type"]; label: string }[] = [
  { value: "", label: "All services" },
  { value: "OPD", label: "Outpatient" },
  { value: "SURGERY", label: "Surgery" },
];
type Tab = "Search" | "Compare" | "Saved" | "My care";

function Chip({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={[styles.chip, active && styles.selected]}
    >
      <Text style={[styles.chipText, active && styles.selectedText]}>
        {label}
      </Text>
    </Pressable>
  );
}
function Action({
  label,
  onPress,
  primary = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  primary?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      accessibilityState={{ disabled }}
      disabled={disabled}
      style={[
        styles.action,
        primary && styles.primary,
        disabled && styles.disabled,
      ]}
    >
      <Text style={[styles.actionText, primary && styles.selectedText]}>
        {label}
      </Text>
    </Pressable>
  );
}
function LocationPicker({
  catalog,
  label,
  value,
  anyLabel,
  onChange,
}: {
  catalog: Catalog;
  label: string;
  value: string;
  anyLabel: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = catalog.locations.find((location) => location.id === value);
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          label + ": " + (current ? locationName(current) : anyLabel)
        }
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={styles.input}
      >
        <Text style={styles.body}>
          {current ? locationName(current) : anyLabel} {open ? "▴" : "▾"}
        </Text>
      </Pressable>
      {open && (
        <View style={styles.choices}>
          {[
            { id: "", label: anyLabel },
            ...catalog.locations.map((location) => ({
              id: location.id,
              label: locationName(location),
            })),
          ].map((choice) => (
            <Chip
              key={choice.id}
              label={choice.label}
              active={choice.id === value}
              onPress={() => {
                onChange(choice.id);
                setOpen(false);
              }}
            />
          ))}
        </View>
      )}
    </View>
  );
}
function OfferCard({
  catalog,
  offer,
  originId,
  selected,
  saved,
  compare,
  save,
  showDetails,
}: {
  catalog: Catalog;
  offer: Offer;
  originId: string;
  selected: boolean;
  saved: boolean;
  compare: () => void;
  save: () => void;
  showDetails: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>
        {offer.type === "OPD" ? "Outpatient visit" : "Elective procedure"} ·{" "}
        {offer.specialty}
      </Text>
      <Text accessibilityRole="header" style={styles.cardTitle}>
        {offer.service}
      </Text>
      <Text style={styles.body}>{offer.provider}</Text>
      <Text style={styles.muted}>
        {locationName(
          catalog.locations.find(
            (location) => location.id === offer.locationId,
          ),
        )}
      </Text>
      <View style={styles.priceGroup}>
        <Text style={styles.price}>{money(offer)}</Text>
        <Text style={styles.muted}>{offer.currency} · Synthetic estimate</Text>
      </View>
      <Text style={styles.route}>{routeStatus(offer, originId)}</Text>
      {(expanded || showDetails) && (
        <View style={styles.details}>
          <Text style={styles.label}>Includes</Text>
          <Text style={styles.body}>
            {offer.inclusions.join(" · ") || "Unknown"}
          </Text>
          <Text style={styles.label}>Excludes</Text>
          <Text style={styles.body}>
            {offer.exclusions.join(" · ") || "Unknown"}
          </Text>
          <Text style={styles.label}>Languages</Text>
          <Text style={styles.body}>
            {offer.languages.join(", ") || "Unknown"}
          </Text>
          <Text style={styles.label}>Insurance eligibility</Text>
          <Text style={styles.body}>Requires confirmation</Text>
        </View>
      )}
      <View style={styles.actions}>
        {!showDetails && (
          <Action
            label={expanded ? "Hide details" : "Details"}
            onPress={() => setExpanded(!expanded)}
          />
        )}
        <Action
          label={selected ? "Remove from comparison" : "Compare"}
          primary={!selected}
          onPress={compare}
        />
        <Action label={saved ? "Remove saved" : "Save"} onPress={save} />
      </View>
    </View>
  );
}

const caseStatuses: Record<PatientCase["status"], string> = {
  REQUESTED: "Request sent",
  REVIEWING: "Under review",
  CONFIRMED: "Confirmed",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
};
const caseJourneys: Record<PatientCase["journey"], string> = {
  LOCAL: "Local care",
  INTERCITY: "Intercity care",
  INTERSTATE: "Interstate care",
  INTERNATIONAL: "International care",
};

function MyCare({ active, browse }: { active: boolean; browse: () => void }) {
  const [token, setToken] = useState<string | null>(null);
  const [account, setAccount] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [items, setItems] = useState<PatientCase[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [historyError, setHistoryError] = useState("");
  const [foreground, setForeground] = useState(
    AppState.currentState !== "background" &&
      AppState.currentState !== "inactive",
  );
  const request = useRef<AbortController | null>(null);
  const authBusy = useRef(false);
  const visible = active && foreground;

  const clearHistory = useCallback(() => {
    request.current?.abort();
    request.current = null;
    setName("");
    setItems([]);
    setNext(null);
    setLoaded(false);
    setLoading(false);
    setHistoryError("");
  }, []);
  const clearInput = useCallback(() => {
    setAccount("");
    setPassword("");
    setCode("");
  }, []);
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      setForeground(state === "active");
      if (state !== "active") {
        clearHistory();
        clearInput();
      }
    });
    return () => {
      subscription.remove();
      request.current?.abort();
    };
  }, [clearHistory, clearInput]);

  const loadHistory = useCallback(
    async (currentToken: string, after?: string) => {
      request.current?.abort();
      if (!after) clearHistory();
      const controller = new AbortController();
      request.current = controller;
      setHistoryError("");
      setLoading(true);
      try {
        const profile = await getPatientProfile(
          currentToken,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        const result = await getPatientHistory(
          currentToken,
          controller.signal,
          after,
        );
        if (controller.signal.aborted) return;
        setName(profile.user.name);
        setItems((previous) =>
          after
            ? [
                ...previous,
                ...result.items.filter(
                  (item) =>
                    !previous.some((existing) => existing.id === item.id),
                ),
              ]
            : result.items,
        );
        setNext(result.next);
        setLoaded(true);
      } catch (cause) {
        if (controller.signal.aborted) return;
        clearHistory();
        if (cause instanceof RequestError && cause.status === 401) {
          setToken(null);
          clearInput();
          setError("Your session expired or was revoked. Sign in again.");
        } else {
          setHistoryError("Care history unavailable. Refresh to try again.");
        }
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    },
    [clearHistory, clearInput],
  );
  useEffect(() => {
    if (!visible) {
      clearHistory();
      clearInput();
    } else if (token) {
      void loadHistory(token);
    }
    return () => request.current?.abort();
  }, [visible, token, clearHistory, clearInput, loadHistory]);

  function beginAuth() {
    if (authBusy.current) return false;
    authBusy.current = true;
    setBusy(true);
    setError("");
    return true;
  }
  function finishAuth() {
    authBusy.current = false;
    setBusy(false);
  }
  async function signIn() {
    const normalized = account.trim().toLowerCase();
    if (
      !normalized ||
      normalized.length > 77 ||
      !password ||
      !/^\d{6}$/.test(code)
    ) {
      setError(
        "Enter your patient account, password and six-digit authenticator code.",
      );
      return;
    }
    if (!beginAuth()) return;
    const input = { account: normalized, password, code };
    setPassword("");
    setCode("");
    try {
      const result = await signInPatient(input);
      clearInput();
      setToken(result.token);
    } catch (cause) {
      setError(
        cause instanceof RequestError &&
          (cause.status === 401 || cause.status === 403 || cause.status === 400)
          ? "Sign-in failed. Check your account, password and unused authenticator code."
          : "Sign-in unavailable. Check the local API and try again.",
      );
    } finally {
      finishAuth();
    }
  }
  async function signOut(everywhere = false) {
    if (!token || !beginAuth()) return;
    const current = token;
    clearHistory();
    clearInput();
    setToken(null);
    try {
      await revokePatientSession(current, everywhere);
    } catch (cause) {
      if (!(cause instanceof RequestError && cause.status === 401)) {
        setError(
          "Signed out on this device. Server revocation could not be confirmed.",
        );
      }
    } finally {
      finishAuth();
    }
  }

  if (!active) return null;
  if (!foreground)
    return (
      <View style={styles.content}>
        <Text accessibilityRole="header" style={styles.title}>
          My care paused
        </Text>
      </View>
    );
  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.heading}>
        <Text accessibilityRole="header" style={styles.title}>
          My care
        </Text>
        <Text style={styles.muted}>
          Track your own care requests in this read-only companion.
        </Text>
      </View>
      {!!error && (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      )}
      {!token ? (
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.cardTitle}>
            Sign in securely
          </Text>
          <Text style={styles.label}>Patient account</Text>
          <TextInput
            accessibilityLabel="Patient account"
            style={styles.input}
            value={account}
            onChangeText={setAccount}
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            textContentType="none"
            editable={!busy}
            maxLength={77}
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
          <Text style={styles.label}>Authenticator code</Text>
          <TextInput
            accessibilityLabel="Authenticator code"
            style={styles.input}
            value={code}
            onChangeText={setCode}
            keyboardType="number-pad"
            maxLength={6}
            autoComplete="off"
            textContentType="none"
            editable={!busy}
          />
          <Action
            label={busy ? "Please wait…" : "Sign in"}
            primary
            disabled={busy}
            onPress={() => void signIn()}
          />
          <Action label="Continue as guest" disabled={busy} onPress={browse} />
          <Text style={styles.muted}>
            Use an individual synthetic patient account. Create or recover an
            account through the local marketplace website.
          </Text>
        </View>
      ) : (
        <>
          <View style={styles.card}>
            {!!name && (
              <Text accessibilityRole="header" style={styles.cardTitle}>
                {name}
              </Text>
            )}
            <Action
              label="Refresh care history"
              primary
              disabled={busy || loading}
              onPress={() => void loadHistory(token)}
            />
            <Action
              label="Sign out"
              disabled={busy}
              onPress={() => void signOut()}
            />
            <Action
              label="Sign out on all devices"
              disabled={busy}
              onPress={() =>
                Alert.alert(
                  "Sign out on all devices?",
                  "This ends every session for your account, including this device.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Sign out",
                      style: "destructive",
                      onPress: () => void signOut(true),
                    },
                  ],
                )
              }
            />
          </View>
          {!!historyError && (
            <Text accessibilityRole="alert" style={styles.error}>
              {historyError}
            </Text>
          )}
          {loading && (
            <View accessibilityLiveRegion="polite" style={styles.card}>
              <ActivityIndicator color={colors.teal} />
              <Text style={styles.body}>Loading care history…</Text>
            </View>
          )}
          {loaded && items.length === 0 && (
            <View style={styles.card}>
              <Text accessibilityRole="header" style={styles.cardTitle}>
                No care requests yet
              </Text>
              <Text style={styles.muted}>
                Care requests made through the marketplace website appear here.
              </Text>
              <Action label="Find care" primary onPress={browse} />
            </View>
          )}
          {items.map((item) => (
            <View key={item.id} style={styles.card}>
              <Text style={styles.eyebrow}>
                {caseJourneys[item.journey]} · {caseStatuses[item.status]}
              </Text>
              <Text accessibilityRole="header" style={styles.cardTitle}>
                {item.service}
              </Text>
              <Text style={styles.body}>{item.provider}</Text>
              <Text style={styles.muted}>
                {item.origin} → {item.destination}
              </Text>
              <Text style={styles.muted}>
                Last updated {new Date(item.updatedAt).toLocaleString()}
              </Text>
            </View>
          ))}
          {next && (
            <Action
              label="Load more"
              disabled={loading || busy}
              onPress={() => void loadHistory(token, next)}
            />
          )}
        </>
      )}
    </ScrollView>
  );
}

function Discovery() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [load, setLoad] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [tab, setTab] = useState<Tab>("Search");
  const [filters, setFilters] = useState<SearchFilters>({
    query: "",
    originId: "",
    destinationId: "",
    mode: "anywhere",
    type: "",
  });
  const [comparison, setComparison] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setCatalog(null);
    getCatalog(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setCatalog(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError(
            "Unable to load the local catalog. Check the API connection and try again.",
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [load]);
  const selected =
    catalog?.offers.filter((offer) => comparison.includes(offer.id)) ?? [];
  const compared = selected.filter((offer) => sameService(offer, selected[0]));
  function toggleComparison(offer: Offer) {
    setNotice("");
    if (compared.some((item) => item.id === offer.id)) {
      setComparison(
        compared.filter((item) => item.id !== offer.id).map((item) => item.id),
      );
      return;
    }
    if (compared.length >= 4) {
      setNotice("Choose up to four offerings.");
      return;
    }
    if (compared[0] && !sameService(compared[0], offer)) {
      setNotice("Choose offerings for the same service and service type.");
      return;
    }
    setComparison([...compared.map((item) => item.id), offer.id]);
  }
  function toggleSaved(offer: Offer) {
    setSaved((previous) =>
      previous.includes(offer.id)
        ? previous.filter((id) => id !== offer.id)
        : [...previous, offer.id],
    );
  }
  const offers = catalog
    ? tab === "Compare"
      ? compared
      : tab === "Saved"
        ? catalog.offers.filter((offer) => saved.includes(offer.id))
        : searchCatalog(catalog, filters)
    : [];
  return (
    <SafeAreaView
      style={styles.screen}
      edges={["top", "bottom", "left", "right"]}
    >
      <StatusBar barStyle="dark-content" />
      <View style={styles.header}>
        <Text style={styles.brand}>✚ MediCompare Global</Text>
        <Text style={styles.headerNote}>Local synthetic catalog</Text>
      </View>
      {tab !== "My care" && (
        <ScrollView
          key={tab}
          style={styles.scroll}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          {tab === "Search" && (
            <View style={styles.hero}>
              <Text accessibilityRole="header" style={styles.heroTitle}>
                Find care, wherever you are.
              </Text>
              <Text style={styles.heroBody}>
                Explore outpatient visits and elective procedures near home or
                at another destination.
              </Text>
            </View>
          )}
          {tab === "Compare" && (
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title}>
                Compare care options
              </Text>
              <Text style={styles.muted}>
                Choose 2–4 offerings for the same service. Estimated prices use
                their original currencies.
              </Text>
            </View>
          )}
          {tab === "Saved" && (
            <View style={styles.heading}>
              <Text accessibilityRole="header" style={styles.title}>
                Saved for later
              </Text>
              <Text style={styles.muted}>
                Your choices are kept for this app session.
              </Text>
            </View>
          )}
          {loading && (
            <View accessibilityLiveRegion="polite" style={styles.card}>
              <ActivityIndicator color={colors.teal} />
              <Text style={styles.body}>Loading catalog…</Text>
            </View>
          )}
          {!!error && (
            <View style={styles.card}>
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
              <Action
                label="Try again"
                primary
                onPress={() => setLoad((previous) => previous + 1)}
              />
            </View>
          )}
          {catalog && tab === "Search" && (
            <View style={styles.card}>
              <Text style={styles.label}>Find care</Text>
              <View style={styles.actions}>
                {modes.map((mode) => (
                  <Chip
                    key={mode.value}
                    label={mode.label}
                    active={filters.mode === mode.value}
                    onPress={() =>
                      setFilters({
                        ...filters,
                        mode: mode.value,
                        destinationId: "",
                      })
                    }
                  />
                ))}
              </View>
              <Text style={styles.label}>
                Service, hospital, specialty or city
              </Text>
              <TextInput
                accessibilityLabel="Service, hospital, specialty or city"
                value={filters.query}
                onChangeText={(query) => setFilters({ ...filters, query })}
                placeholder="Search healthcare"
                placeholderTextColor={colors.muted}
                style={styles.input}
                autoCorrect={false}
                returnKeyType="search"
              />
              <LocationPicker
                catalog={catalog}
                label="Your origin"
                value={filters.originId}
                anyLabel="Choose origin"
                onChange={(originId) => setFilters({ ...filters, originId })}
              />
              {filters.mode !== "local" && (
                <LocationPicker
                  catalog={catalog}
                  label="Treatment destination"
                  value={filters.destinationId}
                  anyLabel="Any destination"
                  onChange={(destinationId) =>
                    setFilters({ ...filters, destinationId })
                  }
                />
              )}
              <Text style={styles.label}>Service type</Text>
              <View style={styles.actions}>
                {types.map((type) => (
                  <Chip
                    label={type.label}
                    key={type.value}
                    active={filters.type === type.value}
                    onPress={() => setFilters({ ...filters, type: type.value })}
                  />
                ))}
              </View>
              {!filters.originId && filters.mode !== "anywhere" && (
                <Text style={styles.muted}>
                  Select your origin to find local or travel options.
                </Text>
              )}
            </View>
          )}
          {!!notice && (
            <Text accessibilityRole="alert" style={styles.error}>
              {notice}
            </Text>
          )}
          {catalog && (
            <>
              <View style={styles.resultsHeader}>
                <Text accessibilityRole="header" style={styles.title}>
                  {offers.length}{" "}
                  {offers.length === 1 ? "offering" : "offerings"}
                </Text>
                <Action
                  label="Refresh"
                  onPress={() => setLoad((previous) => previous + 1)}
                />
              </View>
              {!offers.length && (
                <View style={styles.card}>
                  <Text style={styles.body}>
                    {tab === "Search"
                      ? "No offerings match your search."
                      : tab === "Compare"
                        ? "Add offerings from Search to compare them."
                        : "Save an offering from Search to see it here."}
                  </Text>
                </View>
              )}
              {tab === "Compare" && compared.length === 1 && (
                <Text style={styles.muted}>
                  Add another offering for the same service.
                </Text>
              )}
              {tab === "Compare" &&
                new Set(compared.map((offer) => offer.currency)).size > 1 && (
                  <Text style={styles.muted}>
                    Different currencies are shown without conversion.
                  </Text>
                )}
              {tab === "Compare" && offers.length > 0 ? (
                <ScrollView
                  horizontal
                  contentContainerStyle={styles.comparison}
                >
                  {offers.map((offer) => (
                    <View key={offer.id} style={styles.comparisonColumn}>
                      <OfferCard
                        offer={offer}
                        catalog={catalog}
                        originId={filters.originId}
                        selected={true}
                        saved={saved.includes(offer.id)}
                        compare={() => toggleComparison(offer)}
                        save={() => toggleSaved(offer)}
                        showDetails={true}
                      />
                    </View>
                  ))}
                </ScrollView>
              ) : (
                offers.map((offer) => (
                  <OfferCard
                    key={offer.id}
                    offer={offer}
                    catalog={catalog}
                    originId={filters.originId}
                    selected={compared.some((item) => item.id === offer.id)}
                    saved={saved.includes(offer.id)}
                    compare={() => toggleComparison(offer)}
                    save={() => toggleSaved(offer)}
                    showDetails={false}
                  />
                ))
              )}
              <Text style={styles.muted}>
                Sample prices and providers are synthetic. Availability,
                insurance and final costs require provider confirmation. For
                emergencies, contact local emergency services.
              </Text>
            </>
          )}
        </ScrollView>
      )}
      <MyCare active={tab === "My care"} browse={() => setTab("Search")} />
      <View style={styles.navigation}>
        {(["Search", "Compare", "Saved", "My care"] as Tab[]).map((item) => (
          <Pressable
            key={item}
            accessibilityRole="tab"
            accessibilityState={{ selected: item === tab }}
            onPress={() => {
              setTab(item);
              setNotice("");
            }}
            style={[styles.navItem, item === tab && styles.navActive]}
          >
            <Text
              style={[styles.actionText, item === tab && styles.selectedText]}
            >
              {item}
              {item === "Compare" ? ` (${compared.length})` : ""}
            </Text>
          </Pressable>
        ))}
      </View>
    </SafeAreaView>
  );
}
export default function App() {
  return (
    <SafeAreaProvider>
      <Discovery />
    </SafeAreaProvider>
  );
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.cream },
  scroll: { flex: 1 },
  content: { padding: 18, gap: 16, paddingBottom: 28 },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderColor: colors.border,
    gap: 3,
  },
  brand: { color: colors.tealDark, fontSize: 19, fontWeight: "800" },
  headerNote: { color: colors.muted, fontSize: 12 },
  hero: {
    borderRadius: 24,
    backgroundColor: colors.tealDark,
    padding: 24,
    gap: 10,
  },
  heroTitle: {
    fontSize: 31,
    fontWeight: "700",
    color: colors.surface,
    lineHeight: 38,
  },
  heroBody: { color: colors.tealLight, fontSize: 16, lineHeight: 23 },
  heading: { gap: 8 },
  title: { color: colors.ink, fontSize: 23, fontWeight: "700" },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 18,
    padding: 17,
    gap: 10,
  },
  field: { gap: 6 },
  label: { color: colors.ink, fontSize: 14, fontWeight: "700" },
  input: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 11,
    color: colors.ink,
    fontSize: 15,
    justifyContent: "center",
  },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choices: { gap: 6 },
  chip: {
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderColor: colors.border,
    borderWidth: 1,
    justifyContent: "center",
  },
  chipText: { color: colors.ink, fontSize: 14, fontWeight: "600" },
  selected: { backgroundColor: colors.tealDark, borderColor: colors.tealDark },
  selectedText: { color: colors.surface },
  action: {
    minHeight: 44,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  primary: { backgroundColor: colors.tealDark, borderColor: colors.tealDark },
  disabled: { opacity: 0.55 },
  actionText: { color: colors.tealDark, fontSize: 14, fontWeight: "700" },
  resultsHeader: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    alignItems: "center",
    justifyContent: "space-between",
  },
  eyebrow: { color: colors.tealDark, fontSize: 13, fontWeight: "700" },
  cardTitle: { fontSize: 21, fontWeight: "700", color: colors.ink },
  body: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  priceGroup: { paddingVertical: 5, gap: 3 },
  price: { color: colors.ink, fontSize: 26, fontWeight: "800" },
  route: {
    color: colors.tealDark,
    backgroundColor: colors.tealLight,
    padding: 10,
    borderRadius: 8,
    fontSize: 14,
    fontWeight: "600",
  },
  details: {
    borderTopWidth: 1,
    borderColor: colors.border,
    paddingTop: 12,
    gap: 7,
  },
  error: { color: colors.error, fontSize: 15, fontWeight: "600" },
  comparison: { gap: 12, paddingBottom: 4 },
  comparisonColumn: { width: 280 },
  navigation: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderTopWidth: 1,
    borderColor: colors.border,
    padding: 8,
    gap: 6,
  },
  navItem: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 12,
    padding: 8,
  },
  navActive: { backgroundColor: colors.tealDark },
});
