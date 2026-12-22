import type { components } from "@medicompare/api-client/schema";

export type Catalog = components["schemas"]["Catalog"];
export type Location = components["schemas"]["Location"];
export type Offer = components["schemas"]["PublicOffer"];
export type Mode = "local" | "anywhere" | "travel";

export interface SearchFilters {
  query: string;
  originId: string;
  destinationId: string;
  mode: Mode;
  type: Offer["type"] | "";
}

export async function getCatalog(signal: AbortSignal): Promise<Catalog> {
  const response = await fetch("http://127.0.0.1:4000/v1/catalog", {
    signal,
    cache: "no-store",
    redirect: "error",
  });
  if (!response.ok) throw new Error("Catalog unavailable. Try again.");
  return response.json() as Promise<Catalog>;
}

export const locationName = (location?: Location) =>
  location
    ? `${location.city}, ${location.region}, ${location.country}`
    : "Unknown location";

export function money(offer: Offer): string {
  if (offer.priceMinor === null) return "Price unknown";
  const formatter = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: offer.currency,
  });
  const digits = formatter.resolvedOptions().maximumFractionDigits ?? 2;
  return formatter.format(offer.priceMinor / 10 ** digits);
}

export function routeStatus(offer: Offer, originId: string) {
  if (offer.originIds.length === 0) return "Discovery only";
  if (!originId) return "Select your origin to check route availability";
  return offer.originIds.includes(originId)
    ? "Request route enabled"
    : "Discovery only for your origin";
}

export function searchCatalog(
  catalog: Catalog,
  filters: SearchFilters,
): Offer[] {
  const terms = filters.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return catalog.offers.filter((offer) => {
    const location = catalog.locations.find(
      (item) => item.id === offer.locationId,
    );
    const searchable = [
      offer.service,
      offer.provider,
      offer.specialty,
      locationName(location),
    ]
      .join(" ")
      .toLowerCase();
    if (!terms.every((term) => searchable.includes(term))) return false;
    if (filters.destinationId && offer.locationId !== filters.destinationId)
      return false;
    if (
      filters.mode === "local" &&
      (!filters.originId || offer.locationId !== filters.originId)
    )
      return false;
    if (
      filters.mode === "travel" &&
      (!filters.originId || offer.locationId === filters.originId)
    )
      return false;
    return !filters.type || filters.type === offer.type;
  });
}

export function sameService(left: Offer, right: Offer) {
  return (
    left.type === right.type &&
    left.service.toLowerCase() === right.service.toLowerCase()
  );
}
