import assert from "node:assert/strict";
import { test } from "node:test";
import { money, routeStatus, sameService, searchCatalog } from "./discovery.ts";

const locations = [
  {
    id: "a",
    city: "Delhi",
    region: "Delhi",
    country: "India",
    countryCode: "IN",
  },
  {
    id: "b",
    city: "Lucknow",
    region: "Uttar Pradesh",
    country: "India",
    countryCode: "IN",
  },
  {
    id: "c",
    city: "Bangkok",
    region: "Bangkok",
    country: "Thailand",
    countryCode: "TH",
  },
];
const offer = {
  id: "x",
  provider: "Synthetic Clinic",
  service: "Consultation",
  specialty: "General",
  locationId: "a",
  type: "OPD",
  currency: "INR",
  priceMinor: 10000,
  originIds: ["a"],
  languages: [],
  inclusions: [],
  exclusions: [],
};
const catalog = {
  locations,
  offers: [
    offer,
    { ...offer, id: "y", locationId: "b" },
    {
      ...offer,
      id: "z",
      locationId: "c",
      currency: "THB",
      priceMinor: null,
      originIds: [],
    },
  ],
};
const filters = {
  query: "",
  originId: "a",
  destinationId: "",
  mode: "anywhere",
  type: "",
};

test("discovery preserves local, domestic and international destinations", () => {
  assert.deepEqual(
    searchCatalog(catalog, { ...filters, mode: "local" }).map(
      (item) => item.id,
    ),
    ["x"],
  );
  assert.deepEqual(
    searchCatalog(catalog, { ...filters, mode: "travel" }).map(
      (item) => item.id,
    ),
    ["y", "z"],
  );
  assert.deepEqual(
    searchCatalog(catalog, { ...filters, query: "consultation lucknow" }).map(
      (item) => item.id,
    ),
    ["y"],
  );
  assert.deepEqual(
    searchCatalog(catalog, { ...filters, destinationId: "c" }).map(
      (item) => item.id,
    ),
    ["z"],
  );
  assert.deepEqual(
    searchCatalog(catalog, { ...filters, mode: "local", originId: "" }),
    [],
  );
});

test("comparison enforces the same service and type; unknown costs remain unknown", () => {
  assert.equal(sameService(offer, catalog.offers[2]), true);
  assert.equal(sameService(offer, { ...offer, type: "SURGERY" }), false);
  assert.equal(sameService(offer, { ...offer, service: "Imaging" }), false);
  assert.equal(money(catalog.offers[2]), "Price unknown");
  assert.equal(routeStatus(offer, "a"), "Request route enabled");
  assert.equal(routeStatus(offer, "b"), "Discovery only for your origin");
  assert.equal(routeStatus(catalog.offers[2], "a"), "Discovery only");
});

import {
  getPatientHistory,
  getPatientProfile,
  RequestError,
  revokePatientSession,
  signInPatient,
} from "./patient-api.ts";

test("individual patient access uses the loopback API and sends bearer tokens only for protected operations", async (context) => {
  const calls = [];
  const signal = new AbortController().signal;
  context.mock.method(globalThis, "fetch", async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith("/auth/patient")) {
      return Response.json({ token: "synthetic-test-token" });
    }
    if (init.method === "DELETE") return new Response(null, { status: 204 });
    return Response.json({ items: [], next: null });
  });
  const signedIn = await signInPatient({
    account: "fixture@example.test",
    password: "synthetic-test-password",
    code: "123456",
  });
  await getPatientProfile(signedIn.token, signal);
  await getPatientHistory(signedIn.token, signal, "example/cursor");
  await revokePatientSession(signedIn.token);
  await revokePatientSession(signedIn.token, true);
  assert.deepEqual(
    calls.map(({ url }) => new URL(url).pathname + new URL(url).search),
    [
      "/v1/auth/patient",
      "/v1/auth/session",
      "/v1/cases?after=example%2Fcursor",
      "/v1/auth/session",
      "/v1/auth/sessions",
    ],
  );
  assert.ok(
    calls.every(
      ({ url, init }) =>
        new URL(url).origin === "http://127.0.0.1:4000" &&
        init.cache === "no-store" &&
        init.redirect === "error",
    ),
  );
  assert.equal(calls[0].init.headers.Authorization, undefined);
  assert.ok(
    calls
      .slice(1)
      .every(
        ({ init }) =>
          init.headers.Authorization === "Bearer synthetic-test-token",
      ),
  );
  assert.equal(calls[1].init.signal, signal);
  assert.equal(calls[2].init.signal, signal);
  assert.ok(calls.slice(3).every(({ init }) => init.method === "DELETE"));
});

test("expired or revoked patient history is surfaced as an authentication failure", async (context) => {
  context.mock.method(
    globalThis,
    "fetch",
    async () => new Response(null, { status: 401 }),
  );
  await assert.rejects(
    getPatientHistory("synthetic-test-token", new AbortController().signal),
    (error) => error instanceof RequestError && error.status === 401,
  );
});
