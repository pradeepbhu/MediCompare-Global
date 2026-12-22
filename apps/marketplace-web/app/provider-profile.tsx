import { useState } from "react";
import { money, type Offer } from "./api";

export function ProviderProfile({
  initial,
  offers,
  place,
  open,
}: {
  initial: Offer;
  offers: Offer[];
  place: (id: string) => string;
  open: (offer: Offer) => void;
}) {
  const [other, setOther] = useState("");
  const providers = [...new Set(offers.map((o) => o.provider))]
    .filter((name) => name !== initial.provider)
    .sort();
  return (
    <div className="dialog-body">
      <p>
        Fictional locations and sample estimates. Confirm prices and
        availability directly with a provider.
      </p>
      <label className="profile-select">
        Compare with another provider
        <select
          value={other}
          onChange={(event) => setOther(event.target.value)}
        >
          <option value="">Single profile</option>
          {providers.map((name) => (
            <option key={name}>{name}</option>
          ))}
        </select>
      </label>
      <div className="profile-grid">
        {[initial.provider, other].filter(Boolean).map((name) => {
          const listings = offers.filter((o) => o.provider === name);
          const languages = [
            ...new Set(listings.flatMap((o) => o.languages)),
          ].sort();
          return (
            <section key={name} aria-label={name}>
              <h3>{name}</h3>
              <p>{place(listings[0].locationId)}</p>
              <h4>Languages across listings</h4>
              <p>{languages.join(", ") || "Unknown"}</p>
              <h4>Listed services</h4>
              {listings.map((o) => (
                <button key={o.id} onClick={() => open(o)}>
                  <small>{o.specialty}</small>
                  <strong>{o.service}</strong>
                  <span>{money(o.priceMinor, o.currency)}</span>
                </button>
              ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
