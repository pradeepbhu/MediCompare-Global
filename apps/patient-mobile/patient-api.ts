import type { components } from "@medicompare/api-client/schema";

type Schemas = components["schemas"];
export type PatientCase = Schemas["CaseView"];
export type PatientLogin = Schemas["PatientLogin"];

export class RequestError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Local API request failed");
    this.status = status;
  }
}

async function request<T>(
  path: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  const response = await fetch("http://127.0.0.1:4000/v1" + path, {
    ...init,
    cache: "no-store",
    redirect: "error",
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
  });
  if (!response.ok) throw new RequestError(response.status);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function signInPatient(input: PatientLogin) {
  return request<Schemas["Credentials"]>("/auth/patient", {
    method: "POST",
    body: JSON.stringify(input),
  });
}

export function getPatientProfile(token: string, signal: AbortSignal) {
  return request<Schemas["SessionView"]>("/auth/session", { signal }, token);
}

export function getPatientHistory(
  token: string,
  signal: AbortSignal,
  after?: string,
) {
  return request<Schemas["Queue"]>(
    "/cases" + (after ? "?after=" + encodeURIComponent(after) : ""),
    { signal },
    token,
  );
}

export function revokePatientSession(token: string, everywhere = false) {
  return request<void>(
    everywhere ? "/auth/sessions" : "/auth/session",
    { method: "DELETE" },
    token,
  );
}
