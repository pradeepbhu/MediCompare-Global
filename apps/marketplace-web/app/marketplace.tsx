"use client";

import {
  type FormEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  ArrowDownUp,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Building2,
  Calculator,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  ClipboardList,
  Globe2,
  HeartPulse,
  ListFilter,
  MapPin,
  Menu,
  Plus,
  Search,
  ShieldCheck,
  Stethoscope,
  TicketCheck,
  X,
} from "lucide-react";
import {
  api,
  ExpiredSession,
  type Catalog,
  type Location,
  type Offer,
  type PatientCase,
  type Session,
  journey,
  money,
} from "./api";

import { ProviderProfile } from "./provider-profile";
import { IdentityMethods } from "./identity-methods";
import { AccountAccess } from "./account-access";

type Mode = "near" | "anywhere" | "travel";
type SearchState = {
  query: string;
  origin: string;
  destination: string;
  mode: Mode;
};
type ModalKind =
  | "compare"
  | "budget"
  | "request"
  | "journey"
  | "details"
  | "profile"
  | "auth"
  | null;
const initialSearch: SearchState = {
  query: "",
  origin: "",
  destination: "",
  mode: "anywhere",
};
const statusLabel: Record<PatientCase["status"], string> = {
  REQUESTED: "Request sent",
  REVIEWING: "Under review",
  CONFIRMED: "Confirmed",
  DECLINED: "Declined",
  WITHDRAWN: "Withdrawn",
};
const journeyLabel: Record<PatientCase["journey"], string> = {
  LOCAL: "Local care",
  INTERCITY: "Intercity care",
  INTERSTATE: "Interstate care",
  INTERNATIONAL: "International care",
};

function Brand({ light = false }: { light?: boolean }) {
  return (
    <a className={`brand ${light ? "brand-light" : ""}`} href="#top">
      <span className="brand-mark">
        <Plus size={25} strokeWidth={3.8} />
      </span>
      <span>
        MediCompare <span className="brand-global">GLOBAL</span>
      </span>
    </a>
  );
}
function locationName(location?: Location) {
  return location
    ? `${location.city}, ${location.country}`
    : "Unknown location";
}
function typeLabel(offer: Offer) {
  return offer.type === "OPD" ? "Outpatient visit" : "Elective procedure";
}
function serviceIcon(offer: Offer) {
  return offer.type === "OPD" ? (
    <Stethoscope size={23} />
  ) : (
    <HeartPulse size={23} />
  );
}
function dialogTitle(kind: ModalKind) {
  return {
    compare: "Compare your care options",
    budget: "Plan your care budget",
    request: "Request care directly",
    journey: "Your care journey",
    profile: "Provider profile",
    details: "Care offering details",
    auth: "Sign in to request care",
  }[kind ?? "details"];
}

function Dialog({
  kind,
  onClose,
  children,
}: {
  kind: Exclude<ModalKind, null>;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    if (node && !node.open) node.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <dialog
      ref={dialog}
      className={`dialog ${kind === "compare" || kind === "profile" ? "dialog-wide" : ""}`}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) onClose();
      }}
    >
      <div className="dialog-content">
        <header className="dialog-header">
          <div>
            <p className="eyebrow">MediCompare Global</p>
            <h2 id="dialog-title">{dialogTitle(kind)}</h2>
          </div>
          <button
            className="icon-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            <X size={22} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}

function LocationSelect({
  label,
  value,
  locations,
  placeholder,
  onChange,
  disabled = false,
}: {
  label: string;
  value: string;
  locations: Location[];
  placeholder: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{placeholder}</option>
        {locations.map((location) => (
          <option key={location.id} value={location.id}>
            {location.city}, {location.region}, {location.country}
          </option>
        ))}
      </select>
    </label>
  );
}

function Budget({
  offers,
  initialOffer,
}: {
  offers: Offer[];
  initialOffer?: Offer;
}) {
  const [offerId, setOfferId] = useState(
    initialOffer?.id ?? offers[0]?.id ?? "",
  );
  const [includeTravel, setIncludeTravel] = useState(false);
  const [amounts, setAmounts] = useState({
    transport: "0",
    hotel: "0",
    travel: "0",
    companion: "0",
    contingency: "10",
  });
  const selected = offers.find((offer) => offer.id === offerId);
  const currency = selected?.currency ?? "INR";
  const digits =
    new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
    }).resolvedOptions().maximumFractionDigits ?? 2;
  const scale = 10 ** digits;
  const costs = [
    amounts.transport,
    amounts.hotel,
    amounts.travel,
    amounts.companion,
  ];
  const valid =
    /^\d+(?:\.\d{1,2})?$/.test(amounts.contingency) &&
    Number(amounts.contingency) <= 100 &&
    (!includeTravel ||
      costs.every(
        (value) =>
          /^\d+(?:\.\d+)?$/.test(value) &&
          (value.split(".")[1]?.length ?? 0) <= digits &&
          Number(value) <= 1000000000,
      ));
  const extras =
    includeTravel && valid
      ? costs.reduce((sum, value) => sum + Math.round(Number(value) * scale), 0)
      : 0;
  const base = selected?.priceMinor;
  const total =
    base != null && valid
      ? Number(
          (BigInt(base + extras) *
            BigInt(10000 + Math.round(Number(amounts.contingency) * 100)) +
            BigInt(5000)) /
            BigInt(10000),
        )
      : null;
  return (
    <div className="dialog-body">
      <p>
        Build a personal estimate using the catalog treatment price and your own
        costs, in one currency.
      </p>
      <label className="field">
        <span>Treatment</span>
        <select
          value={offerId}
          onChange={(event) => {
            setOfferId(event.target.value);
            setAmounts({
              transport: "0",
              hotel: "0",
              travel: "0",
              companion: "0",
              contingency: "10",
            });
          }}
        >
          <option value="">Choose a treatment</option>
          {offers.map((offer) => (
            <option key={offer.id} value={offer.id}>
              {offer.service} · {offer.provider}
            </option>
          ))}
        </select>
      </label>
      <div className="budget-toggle">
        <button
          className={!includeTravel ? "selected" : ""}
          onClick={() => setIncludeTravel(false)}
        >
          Treatment only
        </button>
        <button
          className={includeTravel ? "selected" : ""}
          onClick={() => setIncludeTravel(true)}
        >
          Total journey
        </button>
      </div>
      <div className="budget-line">
        <span>Indicative treatment price</span>
        <strong>{money(base ?? null, currency)}</strong>
      </div>
      <div className="form-grid">
        {includeTravel &&
          (
            [
              ["transport", "Local transport"],
              ["hotel", "Accommodation"],
              ["travel", "Flights / intercity travel"],
              ["companion", "Companion costs"],
            ] as const
          ).map(([key, label]) => (
            <label className="field" key={key}>
              <span>
                {label} ({currency})
              </span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                value={amounts[key]}
                onChange={(event) =>
                  setAmounts((previous) => ({
                    ...previous,
                    [key]: event.target.value,
                  }))
                }
              />
            </label>
          ))}
        <label className="field">
          <span>Contingency (%)</span>
          <input
            type="number"
            min="0"
            max="100"
            value={amounts.contingency}
            onChange={(event) =>
              setAmounts((previous) => ({
                ...previous,
                contingency: event.target.value,
              }))
            }
          />
        </label>
      </div>
      {!valid && (
        <p className="error-message" role="alert">
          Please enter valid nonnegative costs and a contingency between 0 and
          100%.
        </p>
      )}
      <div className="budget-total">
        <span>Estimated budget</span>
        <strong>{money(total, currency)}</strong>
        <small>
          {total === null
            ? "A complete treatment price and valid costs are required."
            : "Sample estimate · subject to provider confirmation"}
        </small>
      </div>
      <p className="fineprint">
        Insurance eligibility, taxes, treatment exclusions and exchange rates
        may change your expenses. Confirm costs with your provider and insurer.
        No currency conversion is applied.
      </p>
    </div>
  );
}

export default function Marketplace() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [catalogError, setCatalogError] = useState("");
  const [draft, setDraft] = useState(initialSearch);
  const [search, setSearch] = useState(initialSearch);
  const [specialty, setSpecialty] = useState("");
  const [serviceType, setServiceType] = useState("");
  const [language, setLanguage] = useState("");
  const [currency, setCurrency] = useState("");
  const [budget, setBudget] = useState("");
  const [sort, setSort] = useState("relevance");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [savedOnly, setSavedOnly] = useState(false);
  const [modal, setModal] = useState<ModalKind>(null);
  const [selectedOffer, setSelectedOffer] = useState<Offer>();
  const [requestOrigin, setRequestOrigin] = useState("");
  const [consent, setConsent] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [individual, setIndividual] = useState(false);
  const caseSequence = useRef(0);
  const [historyState, setHistoryState] = useState<
    "loading" | "failed" | "ready"
  >("ready");
  const [cases, setCases] = useState<PatientCase[]>([]);
  const [message, setMessage] = useState("");
  const [operationError, setOperationError] = useState("");
  const [busy, setBusy] = useState(false);
  const [recoveryPending, setRecoveryPending] = useState(false);
  const requestKey = useRef<{ payload: string; key: string } | null>(null);

  const loadCatalog = useCallback(async () => {
    setCatalogError("");
    try {
      setCatalog(await api<Catalog>("/catalog"));
    } catch (error) {
      setCatalogError(
        error instanceof Error ? error.message : "Catalog unavailable.",
      );
    }
  }, []);
  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);
  useEffect(() => {
    const shared = new URLSearchParams(window.location.search).get("compare");
    if (shared) setCompareIds(shared.split(",").slice(0, 4));
    try {
      const stored: unknown = JSON.parse(
        localStorage.getItem("medicompare-saved") ?? "[]",
      );
      if (Array.isArray(stored))
        setFavorites(
          stored.filter((value): value is string => typeof value === "string"),
        );
    } catch {
      /* Public favorites are optional. */
    }
  }, []);
  useEffect(() => {
    if (!message) return;
    const timeout = window.setTimeout(() => setMessage(""), 6500);
    return () => window.clearTimeout(timeout);
  }, [message]);

  const locations = catalog?.locations ?? [];
  const offers = catalog?.offers ?? [];
  const origin = locations.find((location) => location.id === search.origin);
  const getLocation = (id: string) =>
    locations.find((location) => location.id === id);
  const requested = compareIds
    .map((id) => offers.find((o) => o.id === id))
    .filter((offer): offer is Offer => Boolean(offer));
  const comparison = requested.filter(
    (offer, i) =>
      requested.indexOf(offer) === i &&
      offer.service === requested[0].service &&
      offer.type === requested[0].type,
  );
  function comparisonUrl(ids: string[]) {
    const url = new URL(window.location.pathname, window.location.origin);
    if (ids.length) url.searchParams.set("compare", ids.join(","));
    return url;
  }
  const specialties = Array.from(
    new Set(offers.map((offer) => offer.specialty)),
  ).sort();
  const languages = Array.from(
    new Set(offers.flatMap((offer) => offer.languages)),
  ).sort();
  const currencies = Array.from(
    new Set(offers.map((offer) => offer.currency)),
  ).sort();
  const visibleOffers = offers
    .filter((offer) => {
      const destination = getLocation(offer.locationId);
      const text = [
        offer.provider,
        offer.specialty,
        offer.service,
        destination?.city,
        destination?.region,
        destination?.country,
      ]
        .join(" ")
        .toLowerCase();
      if (
        search.query.trim() &&
        !search.query
          .trim()
          .toLowerCase()
          .split(/\s+/)
          .every((term) => text.includes(term))
      )
        return false;
      if (search.destination && offer.locationId !== search.destination)
        return false;
      if (search.mode === "near" && origin && offer.locationId !== origin.id)
        return false;
      if (search.mode === "travel" && origin && destination?.id === origin.id)
        return false;
      if (specialty && offer.specialty !== specialty) return false;
      if (serviceType && offer.type !== serviceType) return false;
      if (language && !offer.languages.includes(language)) return false;
      if (currency && offer.currency !== currency) return false;
      if (
        budget &&
        currency &&
        (offer.priceMinor === null ||
          offer.priceMinor >
            Number(budget) *
              10 **
                (new Intl.NumberFormat(undefined, {
                  style: "currency",
                  currency,
                }).resolvedOptions().maximumFractionDigits ?? 2))
      )
        return false;
      if (savedOnly && !favorites.includes(offer.id)) return false;
      return true;
    })
    .sort((left, right) =>
      sort === "price" && currency
        ? (left.priceMinor ?? Infinity) - (right.priceMinor ?? Infinity)
        : sort === "name"
          ? left.provider.localeCompare(right.provider)
          : 0,
    );

  function scrollToResults() {
    document.getElementById("results")?.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  }
  function submitSearch(event: FormEvent) {
    event.preventDefault();
    setSearch({
      ...draft,
      destination: draft.mode === "near" ? draft.origin : draft.destination,
    });
    setSavedOnly(false);
    scrollToResults();
  }
  function resetFilters() {
    setSpecialty("");
    setServiceType("");
    setLanguage("");
    setCurrency("");
    setBudget("");
    setSort("relevance");
    setSavedOnly(false);
  }
  function toggleFavorite(id: string) {
    const next = favorites.includes(id)
      ? favorites.filter((item) => item !== id)
      : [...favorites, id];
    setFavorites(next);
    try {
      localStorage.setItem("medicompare-saved", JSON.stringify(next));
    } catch {
      /* Browsers can disable storage. */
    }
  }
  function toggleCompare(offer: Offer) {
    const current = comparison.map((o) => o.id);
    const exists = current.includes(offer.id);
    if (!exists && comparison.length >= 4) {
      setMessage("Choose up to four care options.");
      return;
    }
    if (
      !exists &&
      comparison.length &&
      (comparison[0].service.toLowerCase() !== offer.service.toLowerCase() ||
        comparison[0].type !== offer.type)
    ) {
      setMessage(
        "Choose offerings for the same service to compare their costs.",
      );
      return;
    }
    const next = exists
      ? current.filter((id) => id !== offer.id)
      : [...current, offer.id];
    setCompareIds(next);
    const url = comparisonUrl(next);
    window.history.replaceState(null, "", url);
  }
  function showModal(kind: Exclude<ModalKind, null>, offer?: Offer) {
    setSelectedOffer(offer);
    setOperationError("");
    setConsent(false);
    setRequestOrigin(search.origin);
    setModal(kind);
    setMenuOpen(false);
    if (kind === "journey" && session) void loadCases(session.token);
  }
  function closeModal() {
    if (busy) return;
    if (
      recoveryPending &&
      !window.confirm(
        "Close without confirming you stored your recovery codes? They cannot be displayed again.",
      )
    )
      return;
    setRecoveryPending(false);
    setModal(null);
  }
  function clearPatient() {
    caseSequence.current++;
    requestKey.current = null;
    setIndividual(false);
    setSession(null);
    setCases([]);
    setMessage("");
    setHistoryState("ready");
  }
  async function loadCases(token: string) {
    const seq = ++caseSequence.current;
    setHistoryState("loading");
    setOperationError("");
    try {
      const items: PatientCase[] = [];
      let cursor: string | null = null;
      do {
        const page: { items: PatientCase[]; next: string | null } = await api(
          `/cases${cursor ? `?after=${encodeURIComponent(cursor)}` : ""}`,
          {},
          token,
        );
        items.push(...page.items);
        cursor = page.next;
      } while (cursor);
      if (seq !== caseSequence.current) return;
      setCases(items);
      setHistoryState("ready");
    } catch (error) {
      if (seq !== caseSequence.current) return;
      setCases([]);
      setHistoryState("failed");
      if (error instanceof ExpiredSession) clearPatient();
      setOperationError(
        error instanceof Error
          ? error.message
          : "Could not load your requests.",
      );
    }
  }
  async function connectPatient(value: Session, isIndividual: boolean) {
    if (session && session.token !== value.token) {
      await api<void>(
        "/auth/session",
        { method: "DELETE" },
        session.token,
      ).catch(() => undefined);
    }
    clearPatient();
    setIndividual(isIndividual);
    setSession(value);
    if (modal === "auth") {
      setModal("request");
    } else {
      await loadCases(value.token);
    }
  }
  async function submitRequest(event: FormEvent) {
    event.preventDefault();
    if (
      !selectedOffer ||
      !requestOrigin ||
      !consent ||
      !selectedOffer.originIds.includes(requestOrigin) ||
      busy
    )
      return;
    setOperationError("");
    if (!session || !individual) {
      setModal("auth");
      return;
    }
    setBusy(true);
    try {
      const active = session;
      const payload = JSON.stringify({
        offerId: selectedOffer.id,
        originId: requestOrigin,
        consent: true,
      });
      if (requestKey.current?.payload !== payload)
        requestKey.current = { payload, key: crypto.randomUUID() };
      await api<PatientCase>(
        "/cases",
        {
          method: "POST",
          body: payload,
          headers: { "Idempotency-Key": requestKey.current.key },
        },
        active.token,
      );
      requestKey.current = null;
      await loadCases(active.token);
      setMessage("Your care request has been sent to the provider.");
      setModal("journey");
    } catch (error) {
      if (error instanceof ExpiredSession) {
        clearPatient();
        setModal("auth");
      }
      setOperationError(
        error instanceof Error ? error.message : "Unable to send request.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function withdraw(item: PatientCase) {
    if (
      !session ||
      !individual ||
      busy ||
      !window.confirm("Withdraw this request?")
    )
      return;
    setBusy(true);
    setOperationError("");
    try {
      const result = await api<PatientCase>(
        `/cases/${item.id}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: "WITHDRAWN", version: item.version }),
        },
        session.token,
      );
      setCases((previous) =>
        previous.map((value) => (value.id === result.id ? result : value)),
      );
      setMessage("Request withdrawn.");
    } catch (error) {
      await loadCases(session.token);
      setOperationError(
        error instanceof Error ? error.message : "Could not withdraw request.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function signOut(everywhere = false) {
    if (!session || busy) return;
    if (
      everywhere &&
      (!individual ||
        !window.confirm(
          "Sign out of My care on all devices, including this one?",
        ))
    )
      return;
    setBusy(true);
    setOperationError("");
    try {
      await api<void>(
        everywhere ? "/auth/sessions" : "/auth/session",
        { method: "DELETE" },
        session.token,
      );
    } catch (error) {
      if (!(error instanceof ExpiredSession))
        setOperationError(
          "Signed out on this device. Server sign-out could not be confirmed.",
        );
    } finally {
      clearPatient();
      setBusy(false);
    }
  }
  async function copyComparison() {
    try {
      await navigator.clipboard.writeText(
        comparisonUrl(comparison.map((o) => o.id)).href,
      );
      setMessage("Comparison link copied.");
    } catch {
      setMessage("You can copy the comparison link from the address bar.");
    }
  }

  const destinationForRequest = selectedOffer
    ? getLocation(selectedOffer.locationId)
    : undefined;
  const originForRequest = getLocation(requestOrigin);
  const eligible =
    selectedOffer &&
    requestOrigin &&
    selectedOffer.originIds.includes(requestOrigin);
  const selectedFilters = [
    specialty,
    serviceType,
    language,
    currency,
    budget,
    savedOnly,
  ].filter(Boolean).length;

  return (
    <div id="top">
      <a className="skip-link" href="#results">
        Skip to care results
      </a>
      <div className="demo-strip">
        <span className="demo-point" /> Local demonstration{" "}
        <span className="dot-separator">·</span> Fictional providers and sample
        prices
      </div>
      <header className="site-header">
        <div className="shell navbar">
          <Brand />
          <nav
            className={menuOpen ? "navigation navigation-open" : "navigation"}
            aria-label="Main navigation"
          >
            <a
              href="#results"
              onClick={() => setMenuOpen(false)}
              className="nav-active"
            >
              Find care
            </a>
            <button onClick={() => showModal("compare")}>
              Compare
              {comparison.length > 0 && (
                <span className="nav-count">{comparison.length}</span>
              )}
            </button>
            <button onClick={() => showModal("budget")}>Budget planner</button>
          </nav>
          <div className="header-actions">
            <span className="language-mark">
              <Globe2 size={17} /> EN
            </span>
            <button
              className="button button-outline my-care"
              onClick={() => showModal("journey")}
            >
              <ClipboardList size={17} /> My care
            </button>
            <button
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              className="icon-btn menu-btn"
              onClick={() => setMenuOpen(!menuOpen)}
            >
              {menuOpen ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <main>
        <section className="hero-section">
          <div className="shell hero-grid">
            <div className="hero-copy">
              <p className="eyebrow hero-kicker">
                <span /> HEALTHCARE DISCOVERY, YOUR WAY
              </p>
              <h1>
                Find the care
                <br className="desktop-break" /> that fits <em>your life.</em>
              </h1>
              <p className="hero-description">
                Explore care options near home or across borders. Compare
                services and indicative costs, then connect directly with your
                chosen provider.
              </p>
              <div className="hero-benefits">
                <span>
                  <Check size={15} /> Direct provider requests
                </span>
                <span>
                  <Check size={15} /> Clear cost breakdowns
                </span>
              </div>
            </div>
            <div className="hero-art">
              <div
                className="hero-image"
                role="img"
                aria-label="Illustrative photograph of a clinician talking with a patient"
              />
              <div className="hero-photo-caption">
                <span className="circle-icon">
                  <HeartPulse size={20} />
                </span>
                <div>
                  <strong>Care starts with a conversation.</strong>
                  <small>Explore options at your own pace.</small>
                </div>
              </div>
              <div className="hero-art-dot" />
            </div>
          </div>
          <div className="shell search-shell">
            <div className="search-panel">
              <div
                className="search-tabs"
                role="group"
                aria-label="Care discovery mode"
              >
                {(
                  [
                    { value: "near", label: "Find care near me", icon: MapPin },
                    {
                      value: "anywhere",
                      label: "Find care anywhere",
                      icon: Search,
                    },
                    { value: "travel", label: "Medical travel", icon: Globe2 },
                  ] as const
                ).map(({ value, label, icon: Icon }) => (
                  <button
                    type="button"
                    key={value}
                    aria-pressed={draft.mode === value}
                    className={draft.mode === value ? "tab-active" : ""}
                    onClick={() =>
                      setDraft((previous) => ({
                        ...previous,
                        mode: value,
                        destination: value === "near" ? previous.origin : "",
                      }))
                    }
                  >
                    <Icon size={17} />
                    {label}
                  </button>
                ))}
              </div>
              <form className="search-form" onSubmit={submitSearch}>
                <label className="field search-query">
                  <span>What care do you need?</span>
                  <div className="input-icon">
                    <Search size={18} />
                    <input
                      value={draft.query}
                      onChange={(event) =>
                        setDraft((previous) => ({
                          ...previous,
                          query: event.target.value,
                        }))
                      }
                      placeholder="Treatment, specialty, or provider"
                    />
                  </div>
                </label>
                <LocationSelect
                  label="Where are you based?"
                  value={draft.origin}
                  locations={locations}
                  placeholder="Select your city (optional)"
                  onChange={(id) =>
                    setDraft((previous) => ({
                      ...previous,
                      origin: id,
                      destination:
                        previous.mode === "near" ? id : previous.destination,
                    }))
                  }
                />
                <LocationSelect
                  label="Treatment destination"
                  value={
                    draft.mode === "near" ? draft.origin : draft.destination
                  }
                  locations={locations}
                  placeholder={
                    draft.mode === "near"
                      ? "Your selected city"
                      : "Any destination"
                  }
                  disabled={draft.mode === "near"}
                  onChange={(id) =>
                    setDraft((previous) => ({ ...previous, destination: id }))
                  }
                />
                <button
                  className="button button-primary search-button"
                  type="submit"
                >
                  <Search size={19} /> Search care
                </button>
              </form>
            </div>
          </div>
        </section>
        <section className="shell discovery" id="results">
          <div className="section-top">
            <div>
              <p className="eyebrow">EXPLORE YOUR OPTIONS</p>
              <h2>Discover care offerings</h2>
              <p className="section-description">
                Choose a service, understand the costs, and plan your next step.
              </p>
            </div>
            <button
              className="button button-secondary budget-quick"
              onClick={() => showModal("budget")}
            >
              <Calculator size={18} /> Estimate my budget{" "}
              <ArrowUpRight size={16} />
            </button>
          </div>
          {catalogError ? (
            <div className="empty-state" role="alert">
              <CircleHelp size={30} />
              <h3>Care offerings could not be loaded</h3>
              <p>{catalogError}</p>
              <button className="button button-primary" onClick={loadCatalog}>
                Try again
              </button>
            </div>
          ) : !catalog ? (
            <div
              className="loading-grid"
              aria-busy="true"
              aria-label="Loading care offerings"
            >
              {[0, 1, 2].map((item) => (
                <div className="skeleton" key={item} />
              ))}
            </div>
          ) : (
            <div className="results-layout">
              <aside
                className={`filters ${filtersOpen ? "filters-visible" : ""}`}
                aria-label="Filter care offerings"
              >
                <div className="filter-heading">
                  <span>
                    <ListFilter size={18} /> Filters{" "}
                    {selectedFilters > 0 && `(${selectedFilters})`}
                  </span>
                  <button className="text-button" onClick={resetFilters}>
                    Reset
                  </button>
                </div>
                <label className="field">
                  <span>Specialty</span>
                  <select
                    value={specialty}
                    onChange={(event) => setSpecialty(event.target.value)}
                  >
                    <option value="">All specialties</option>
                    {specialties.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <fieldset>
                  <legend>Care type</legend>
                  {[
                    { value: "", label: "All care types" },
                    { value: "OPD", label: "Outpatient visits" },
                    { value: "SURGERY", label: "Elective procedures" },
                  ].map((item) => (
                    <label className="radio-row" key={item.value}>
                      <input
                        type="radio"
                        name="care-type"
                        value={item.value}
                        checked={serviceType === item.value}
                        onChange={(event) => setServiceType(event.target.value)}
                      />{" "}
                      {item.label}
                    </label>
                  ))}
                </fieldset>
                <label className="field">
                  <span>Language</span>
                  <select
                    value={language}
                    onChange={(event) => setLanguage(event.target.value)}
                  >
                    <option value="">Any language</option>
                    {languages.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Price currency</span>
                  <select
                    value={currency}
                    onChange={(event) => {
                      setCurrency(event.target.value);
                      setBudget("");
                      if (!event.target.value) setSort("relevance");
                    }}
                  >
                    <option value="">All currencies</option>
                    {currencies.map((value) => (
                      <option key={value}>{value}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Maximum sample price</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="decimal"
                    disabled={!currency}
                    placeholder={
                      currency
                        ? `Amount in ${currency}`
                        : "Select a currency first"
                    }
                    value={budget}
                    onChange={(event) => setBudget(event.target.value)}
                  />
                </label>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={savedOnly}
                    onChange={(event) => setSavedOnly(event.target.checked)}
                  />{" "}
                  This device’s shortlist ({favorites.length})
                </label>
                <div className="filter-info">
                  <ShieldCheck size={20} />
                  <p>
                    Prices are indicative. Providers confirm availability,
                    suitability and actual costs.
                  </p>
                </div>
              </aside>
              <div className="results-content">
                <div className="results-toolbar">
                  <div>
                    <strong>
                      {visibleOffers.length}{" "}
                      {visibleOffers.length === 1 ? "offering" : "offerings"}
                    </strong>
                    <span className="result-context">
                      {search.destination
                        ? ` in ${getLocation(search.destination)?.city ?? "selected city"}`
                        : search.mode === "travel" && origin
                          ? " outside your city"
                          : " available to explore"}
                    </span>
                  </div>
                  <div className="sort-group">
                    <button
                      className="button button-secondary filter-toggle"
                      onClick={() => setFiltersOpen(!filtersOpen)}
                      aria-expanded={filtersOpen}
                    >
                      <ListFilter size={16} /> Filters
                    </button>
                    <label className="sort-field">
                      <ArrowDownUp size={16} />
                      <span className="sr-only">Sort offerings</span>
                      <select
                        value={sort}
                        onChange={(event) => setSort(event.target.value)}
                      >
                        <option value="relevance">Catalog order</option>
                        <option value="name">Provider A–Z</option>
                        {currency && (
                          <option value="price">
                            Indicative price (low to high)
                          </option>
                        )}
                      </select>
                      <ChevronDown size={14} />
                    </label>
                  </div>
                </div>
                {visibleOffers.length ? (
                  <div className="offer-grid">
                    {visibleOffers.map((offer) => {
                      const dest = getLocation(offer.locationId);
                      const saved = favorites.includes(offer.id);
                      const compared = comparison.some(
                        (value) => value.id === offer.id,
                      );
                      const allowed =
                        offer.originIds.length > 0 &&
                        (!search.origin ||
                          offer.originIds.includes(search.origin));
                      return (
                        <article className="offer-card" key={offer.id}>
                          <div className="card-top">
                            <span
                              className={`service-icon ${offer.type === "SURGERY" ? "service-procedure" : ""}`}
                            >
                              {serviceIcon(offer)}
                            </span>
                            <span className="care-type">
                              {typeLabel(offer)}
                            </span>
                            <button
                              className={`save-btn ${saved ? "saved" : ""}`}
                              aria-label={`${saved ? "Remove from shortlist" : "Shortlist"} ${offer.service} at ${offer.provider}`}
                              aria-pressed={saved}
                              onClick={() => toggleFavorite(offer.id)}
                            >
                              <Bookmark
                                size={20}
                                fill={saved ? "currentColor" : "none"}
                              />
                            </button>
                          </div>
                          <div className="card-title">
                            <p>{offer.specialty}</p>
                            <button
                              className="offer-name"
                              onClick={() => showModal("details", offer)}
                            >
                              {offer.service}
                            </button>
                            <button
                              className="provider"
                              aria-label={`View provider profile for ${offer.provider}`}
                              onClick={() => showModal("profile", offer)}
                            >
                              <Building2 size={15} /> {offer.provider}
                            </button>
                            <p className="location">
                              <MapPin size={15} /> {locationName(dest)}
                              {origin && dest ? (
                                <span className="journey-tag">
                                  {journey(origin, dest)}
                                </span>
                              ) : null}
                            </p>
                          </div>
                          <div className="card-price">
                            <span>Sample indicative price</span>
                            <strong>
                              {money(offer.priceMinor, offer.currency)}
                            </strong>
                            <small>
                              {offer.priceMinor === null
                                ? "Contact provider for a quote"
                                : `${offer.currency} · provider confirmation required`}
                            </small>
                          </div>
                          <div className="card-inclusions">
                            {offer.inclusions.length ? (
                              offer.inclusions
                                .slice(0, 2)
                                .map((item, index) => (
                                  <span key={`${item}-${index}`}>
                                    <Check size={15} />
                                    {item}
                                  </span>
                                ))
                            ) : (
                              <span>Inclusions unknown</span>
                            )}
                          </div>
                          {!allowed && (
                            <p className="route-unavailable">
                              Requests unavailable for this route.
                            </p>
                          )}
                          <div className="card-actions">
                            <button
                              className={`compare-control ${compared ? "compare-checked" : ""}`}
                              aria-pressed={compared}
                              onClick={() => toggleCompare(offer)}
                            >
                              <span className="check-box">
                                {compared && <Check size={13} />}
                              </span>{" "}
                              Compare
                            </button>
                            <button
                              className="button button-primary"
                              disabled={!allowed}
                              onClick={() => showModal("request", offer)}
                            >
                              {offer.type === "OPD"
                                ? "Request appointment"
                                : "Request quote"}{" "}
                              <ChevronRight size={16} />
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="empty-state">
                    <Search size={32} />
                    <h3>No matching offerings</h3>
                    <p>
                      Try another city, treatment, or fewer filters. You can
                      still browse care across supported destinations.
                    </p>
                    <button
                      className="button button-primary"
                      onClick={() => {
                        setSearch(initialSearch);
                        setDraft(initialSearch);
                        resetFilters();
                      }}
                    >
                      Clear search and filters
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </section>
        <section className="how-section">
          <div className="shell">
            <div className="section-top">
              <div>
                <p className="eyebrow">YOUR CARE, YOUR CHOICE</p>
                <h2>Take the next step with clarity.</h2>
              </div>
            </div>
            <div className="steps">
              <div>
                <span className="step-icon">
                  <Search size={25} />
                </span>
                <h3>Explore</h3>
                <p>
                  Search for services across local, domestic and international
                  destinations.
                </p>
              </div>
              <div>
                <span className="step-icon">
                  <ArrowDownUp size={25} />
                </span>
                <h3>Compare</h3>
                <p>
                  Review what’s included, indicative costs and the questions to
                  ask.
                </p>
              </div>
              <div>
                <span className="step-icon">
                  <TicketCheck size={25} />
                </span>
                <h3>Connect</h3>
                <p>
                  Choose a provider and consent to send a direct request for
                  confirmation.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>
      <footer className="footer">
        <div className="shell footer-grid">
          <div>
            <Brand light />
            <p>
              Helping you explore healthcare options across borders and close to
              home.
            </p>
          </div>
          <div>
            <h3>Explore</h3>
            <a href="#results">Find care</a>
            <button onClick={() => showModal("compare")}>
              Compare options
            </button>
            <button onClick={() => showModal("budget")}>Budget planner</button>
          </div>
          <div>
            <h3>Care and safety</h3>
            <p>
              For an emergency, contact your local emergency service
              immediately. For clinical advice, speak with a qualified provider.
            </p>
            <button onClick={() => showModal("journey")}>
              My care requests <ArrowRight size={15} />
            </button>
          </div>
        </div>
        <div className="shell footer-bottom">
          <span>© {new Date().getFullYear()} MediCompare Global</span>
          <span>Local demonstration · Fictional data</span>
        </div>
      </footer>
      {comparison.length > 0 && (
        <aside className="compare-bar" aria-label="Comparison selections">
          <div className="compare-bar-copy">
            <span className="compare-count">{comparison.length}</span>
            <div>
              <strong>{comparison.length} selected</strong>
              <small>
                {comparison.length < 2
                  ? "Select one more of the same service"
                  : "Ready to compare"}
              </small>
            </div>
          </div>
          <div className="compare-bar-actions">
            <button
              className="text-button"
              onClick={() => {
                setCompareIds([]);
                const url = new URL(window.location.href);
                url.searchParams.delete("compare");
                window.history.replaceState(null, "", url);
              }}
            >
              Clear
            </button>
            <button
              className="button button-primary"
              disabled={comparison.length < 2}
              onClick={() => showModal("compare")}
            >
              Compare options <ArrowRight size={17} />
            </button>
          </div>
        </aside>
      )}
      {message && (
        <div className="toast" role="status">
          <span>{message}</span>
          <button
            className="icon-btn"
            onClick={() => setMessage("")}
            aria-label="Dismiss message"
          >
            <X size={17} />
          </button>
        </div>
      )}
      {modal && (
        <Dialog key={modal} kind={modal} onClose={closeModal}>
          {modal === "budget" && (
            <Budget offers={offers} initialOffer={selectedOffer} />
          )}
          {modal === "compare" && (
            <div className="dialog-body">
              {comparison.length < 2 ? (
                <div className="empty-state">
                  <ArrowDownUp size={30} />
                  <h3>Select two to four options</h3>
                  <p>
                    Use Compare on care offering cards to compare the same
                    service.
                  </p>
                  <button
                    className="button button-primary"
                    onClick={() => {
                      closeModal();
                      scrollToResults();
                    }}
                  >
                    Browse offerings
                  </button>
                </div>
              ) : (
                <>
                  <div className="compare-description">
                    <p>
                      Review the sample prices and stated inclusions for each
                      option. Price alone does not indicate quality of care.
                    </p>
                    <button
                      className="button button-secondary"
                      onClick={copyComparison}
                    >
                      Copy comparison link
                    </button>
                  </div>
                  <div className="comparison-scroll">
                    <table className="comparison-table">
                      <thead>
                        <tr>
                          <th scope="col">Offering</th>
                          {comparison.map((offer) => (
                            <th scope="col" key={offer.id}>
                              {offer.provider}
                              <small>{offer.service}</small>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {[
                          {
                            label: "Location",
                            get: (offer: Offer) =>
                              locationName(getLocation(offer.locationId)),
                          },
                          {
                            label: "Sample price",
                            get: (offer: Offer) =>
                              money(offer.priceMinor, offer.currency),
                          },
                          {
                            label: "Inclusions",
                            get: (offer: Offer) =>
                              offer.inclusions.join(" · ") || "Unknown",
                          },
                          {
                            label: "Exclusions",
                            get: (offer: Offer) =>
                              offer.exclusions.join(" · ") || "Unknown",
                          },
                          {
                            label: "Languages",
                            get: (offer: Offer) =>
                              offer.languages.join(", ") || "Unknown",
                          },
                          { label: "Waiting time", get: () => "Unknown" },
                          {
                            label: "Insurance / coverage",
                            get: () =>
                              "Provider / insurer confirmation required",
                          },
                        ].map((row) => (
                          <tr key={row.label}>
                            <th scope="row">{row.label}</th>
                            {comparison.map((offer) => (
                              <td key={offer.id}>{row.get(offer)}</td>
                            ))}
                          </tr>
                        ))}
                        <tr>
                          <th scope="row">Next step</th>
                          {comparison.map((offer) => (
                            <td key={offer.id}>
                              <button
                                className="button button-primary"
                                onClick={() => showModal("request", offer)}
                              >
                                {offer.type === "OPD"
                                  ? "Request visit"
                                  : "Request quote"}
                              </button>
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
          {modal === "profile" && selectedOffer && (
            <ProviderProfile
              initial={selectedOffer}
              offers={offers}
              place={(id) => locationName(getLocation(id))}
              open={(offer) => showModal("details", offer)}
            />
          )}
          {modal === "details" && selectedOffer && (
            <div className="dialog-body">
              <div className="detail-identity">
                <span className="service-icon">
                  {serviceIcon(selectedOffer)}
                </span>
                <div>
                  <h3>{selectedOffer.service}</h3>
                  <p>
                    {selectedOffer.provider} ·{" "}
                    {locationName(destinationForRequest)}
                  </p>
                </div>
              </div>
              <div className="budget-total">
                <span>Sample indicative price</span>
                <strong>
                  {money(selectedOffer.priceMinor, selectedOffer.currency)}
                </strong>
                <small>Provider confirmation required</small>
              </div>
              {[
                { label: "Included", values: selectedOffer.inclusions },
                { label: "Excluded", values: selectedOffer.exclusions },
                { label: "Languages", values: selectedOffer.languages },
              ].map((group) => (
                <div className="detail-section" key={group.label}>
                  <h3>{group.label}</h3>
                  {group.values.length ? (
                    <ul>
                      {group.values.map((value, index) => (
                        <li key={`${value}-${index}`}>{value}</li>
                      ))}
                    </ul>
                  ) : (
                    <p>Unknown</p>
                  )}
                </div>
              ))}
              <p className="fineprint">
                Clinical suitability, credentials, waiting time, and coverage
                require provider confirmation. These are fictional catalog
                offerings.
              </p>
              <div className="dialog-actions">
                <button
                  className="button button-secondary"
                  onClick={() => showModal("budget", selectedOffer)}
                >
                  <Calculator size={17} /> Plan budget
                </button>
                <button
                  className="button button-primary"
                  onClick={() => showModal("request", selectedOffer)}
                >
                  Request care <ArrowRight size={18} />
                </button>
              </div>
            </div>
          )}
          {modal === "request" && selectedOffer && (
            <form className="dialog-body" onSubmit={submitRequest}>
              <div className="detail-identity">
                <span className="service-icon">
                  {serviceIcon(selectedOffer)}
                </span>
                <div>
                  <h3>{selectedOffer.service}</h3>
                  <p>
                    {selectedOffer.provider} ·{" "}
                    {locationName(destinationForRequest)}
                  </p>
                </div>
              </div>
              <p>
                {selectedOffer.type === "OPD"
                  ? "Send an outpatient appointment request to the provider."
                  : "Ask the provider for a personalized quote."}{" "}
                You will be able to track its status in My care.
              </p>
              <LocationSelect
                label="Your current city / origin"
                value={requestOrigin}
                locations={locations}
                placeholder="Choose your origin"
                onChange={setRequestOrigin}
              />
              {originForRequest && destinationForRequest && (
                <p className="route-banner">
                  <MapPin size={18} />
                  {journey(originForRequest, destinationForRequest)} ·{" "}
                  {originForRequest.city} → {destinationForRequest.city}
                </p>
              )}
              {requestOrigin && !eligible && (
                <p className="error-message" role="alert">
                  This care request is unavailable for the selected origin and
                  destination. You may choose another origin or browse other
                  offerings.
                </p>
              )}
              <label className="consent-box">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(event) => setConsent(event.target.checked)}
                />
                <span>
                  I consent to share this selected care request and origin city
                  with {selectedOffer.provider} for review. I can withdraw my
                  request from My care.
                </span>
              </label>
              <p className="fineprint">
                {(!session || !individual) &&
                  "Sign in with an individual patient account to send this request. Your selections will be retained. "}
                Avoid entering real patient information. Provider confirmation
                is required before an appointment or treatment is arranged.
              </p>
              {operationError && (
                <p className="error-message" role="alert">
                  {operationError}
                </p>
              )}
              <button
                className="button button-primary full-width"
                disabled={!eligible || !consent || busy}
                type="submit"
              >
                {busy
                  ? "Sending request…"
                  : session && individual
                    ? "Send direct request"
                    : "Sign in to send request"}{" "}
                <ArrowRight size={18} />
              </button>
            </form>
          )}
          {modal === "auth" && (
            <div className="dialog-body">
              <AccountAccess
                busy={busy}
                setBusy={setBusy}
                setRecoveryPending={setRecoveryPending}
                error={operationError}
                setError={setOperationError}
                forRequest
                onConnected={connectPatient}
                onCancel={() => {
                  setOperationError("");
                  setModal("request");
                }}
              />
            </div>
          )}
          {modal === "journey" && (
            <div className="dialog-body">
              {!session ? (
                <AccountAccess
                  busy={busy}
                  setBusy={setBusy}
                  setRecoveryPending={setRecoveryPending}
                  error={operationError}
                  setError={setOperationError}
                  forRequest={false}
                  onConnected={connectPatient}
                  onCancel={closeModal}
                />
              ) : (
                <>
                  <div className="journey-header">
                    <div>
                      <p className="eyebrow">PATIENT ACCOUNT</p>
                      <h3>{session.user.name}</h3>
                    </div>
                    <div className="journey-header-actions">
                      <button
                        className="button button-secondary"
                        disabled={busy}
                        onClick={() => loadCases(session.token)}
                      >
                        Refresh
                      </button>
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => void signOut()}
                      >
                        Sign out
                      </button>
                      {individual && (
                        <button
                          className="text-button"
                          disabled={busy}
                          onClick={() => void signOut(true)}
                        >
                          Sign out on all devices
                        </button>
                      )}
                    </div>
                  </div>
                  {individual && (
                    <details className="identity-link">
                      <summary>Manage sign-in methods</summary>
                      <p>
                        Linking requires a new code from your current
                        authenticator. Wait for a new code after signing in.
                      </p>
                      <IdentityMethods
                        token={session.token}
                        onBusy={setBusy}
                        onEnroll={() => {}}
                        onSignedIn={async () => {}}
                      />
                    </details>
                  )}
                  {!individual && (
                    <p className="route-banner">
                      Shared demo history · viewing only
                    </p>
                  )}
                  {historyState === "loading" ? (
                    <p role="status">Loading your requests…</p>
                  ) : historyState === "failed" ? (
                    <p>History unavailable. Use Refresh to retry.</p>
                  ) : cases.length ? (
                    <div className="case-list">
                      {cases.map((item) => (
                        <article className="case-card" key={item.id}>
                          <div className="case-top">
                            <span className="care-type">
                              {journeyLabel[item.journey]}
                            </span>
                            <span
                              className={`case-status status-${item.status.toLowerCase()}`}
                            >
                              {statusLabel[item.status]}
                            </span>
                          </div>
                          <h3>{item.service}</h3>
                          <p>{item.provider}</p>
                          <p className="location">
                            <MapPin size={15} />
                            {item.origin} → {item.destination}
                          </p>
                          <p className="fineprint">
                            Last updated{" "}
                            {new Date(item.updatedAt).toLocaleString()}
                          </p>
                          {individual &&
                            (item.status === "REQUESTED" ||
                              item.status === "REVIEWING" ||
                              item.status === "CONFIRMED") && (
                              <button
                                className="text-button"
                                disabled={busy}
                                onClick={() => withdraw(item)}
                              >
                                Withdraw request
                              </button>
                            )}
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="empty-state">
                      <ClipboardList size={30} />
                      <h3>No care requests yet</h3>
                      <p>
                        Browse offerings and request care directly from a
                        provider.
                      </p>
                      <button
                        className="button button-primary"
                        onClick={() => {
                          closeModal();
                          scrollToResults();
                        }}
                      >
                        Find care
                      </button>
                    </div>
                  )}
                </>
              )}
              {session && operationError && (
                <p className="error-message" role="alert">
                  {operationError}
                </p>
              )}
            </div>
          )}
        </Dialog>
      )}
    </div>
  );
}
