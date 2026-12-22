import type { components } from "@medicompare/api-client/schema";
type Schemas = components["schemas"];
export type Location = Schemas["Location"];
export type Offer = Schemas["PublicOffer"];
export type Catalog = Schemas["Catalog"];
export type PatientCase = Schemas["CaseView"];
export type Session = Schemas["Credentials"];

export class ExpiredSession extends Error {}

export async function api<T>(
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  const response = await fetch(`/v1${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init.headers,
    },
    cache: "no-store",
  });
  if (response.status === 401 && token)
    throw new ExpiredSession("Your session expired. Please sign in again.");
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(
      payload?.message ??
        `Request failed (${response.status}). Please try again.`,
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const money = (amount: number | null, currency: string) => {
  if (amount === null) return "Unknown";
  const formatter = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
  });
  const minorDigits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(amount / 10 ** minorDigits);
};

export function journey(origin: Location, dest: Location) {
  if (origin.countryCode !== dest.countryCode) return "International care";
  if (origin.city === dest.city && origin.region === dest.region)
    return "Local care";
  if (origin.region === dest.region) return "Intercity care";
  return "Interstate care";
}
