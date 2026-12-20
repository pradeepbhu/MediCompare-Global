type Level = "platform" | "country" | "tenant" | "branch" | "user";
type Scope = { level: Level; id: string };
type Settings = {
  brand: string;
  theme: "light" | "dark";
  comparisonLimit: number;
};
type Revision = Readonly<{
  scope: Scope;
  version: number;
  author: string;
  patch: Partial<Settings>;
  state: "draft" | "approved" | "published";
  reviewer?: string;
  publisher?: string;
  effectiveAt?: number;
  restoredFrom?: number;
}>;
type Actor = {
  id: string;
  grants: readonly { scope: Scope; action: "draft" | "approve" | "publish" }[];
};
const same = (a: Scope, b: Scope) => a.level === b.level && a.id === b.id;
function authorize(
  actor: Actor,
  scope: Scope,
  action: Actor["grants"][number]["action"],
) {
  if (
    !actor.id ||
    !scope.id ||
    !actor.grants.some((g) => same(g.scope, scope) && g.action === action)
  )
    throw Error("Forbidden");
}

export function draft(
  actor: Actor,
  scope: Scope,
  version: number,
  input: unknown,
): Revision {
  authorize(actor, scope, "draft");
  if (
    !Number.isSafeInteger(version) ||
    version < 1 ||
    !input ||
    typeof input !== "object" ||
    Object.getPrototypeOf(input) !== Object.prototype ||
    !Object.keys(input).length
  )
    throw Error("Invalid draft");
  const patch: Partial<Settings> = {};
  for (const [key, value] of Object.entries(input)) {
    if (key === "theme" && (value === "light" || value === "dark"))
      patch.theme = value;
    else if (
      scope.level !== "user" &&
      key === "brand" &&
      typeof value === "string" &&
      value.trim() &&
      value.length <= 60 &&
      !/[<>]/.test(value)
    )
      patch.brand = value.trim();
    else if (
      scope.level !== "user" &&
      key === "comparisonLimit" &&
      Number.isInteger(value) &&
      value >= 2 &&
      value <= 4
    )
      patch.comparisonLimit = value;
    else throw Error("Unsupported setting or value");
  }
  return Object.freeze({
    author: actor.id,
    scope: Object.freeze({ ...scope }),
    version,
    patch: Object.freeze(patch),
    state: "draft",
  });
}

export function approve(actor: Actor, row: Revision): Revision {
  authorize(actor, row.scope, "approve");
  if (row.state !== "draft" || actor.id === row.author)
    throw Error("Independent review required");
  return Object.freeze({ ...row, reviewer: actor.id, state: "approved" });
}

export function publish(
  actor: Actor,
  row: Revision,
  effectiveAt: number,
): Revision {
  authorize(actor, row.scope, "publish");
  if (
    row.state !== "approved" ||
    actor.id === row.author ||
    !Number.isSafeInteger(effectiveAt)
  )
    throw Error("Invalid publication");
  return Object.freeze({
    ...row,
    publisher: actor.id,
    state: "published",
    effectiveAt,
  });
}

// Each revision replaces the entire override at its scope. Restoration requires new review.
export function restore(
  actor: Actor,
  row: Revision,
  version: number,
): Revision {
  if (row.state !== "published" || version <= row.version)
    throw Error("Invalid restoration");
  return Object.freeze({
    ...draft(actor, row.scope, version, row.patch),
    restoredFrom: row.version,
  });
}

// Only pass a server-derived hierarchy and trusted revision records.
export function resolveSettings(
  path: Partial<Record<Level, string>>,
  history: readonly Revision[],
  now: number,
) {
  const result: Settings = {
    brand: "MediCompare Global",
    theme: "light",
    comparisonLimit: 4,
  };
  for (const level of [
    "platform",
    "country",
    "tenant",
    "branch",
    "user",
  ] as const) {
    const active = history
      .filter(
        (row) =>
          row.scope.level === level &&
          row.scope.id === path[level] &&
          row.state === "published" &&
          row.effectiveAt !== undefined &&
          row.effectiveAt <= now,
      )
      .sort((a, b) => b.version - a.version)[0];
    if (active) Object.assign(result, active.patch);
  }
  return Object.freeze(result);
}
