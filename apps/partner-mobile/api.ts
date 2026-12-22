import type { components } from "@medicompare/api-client/schema";
export type Case = components["schemas"]["CaseView"];
export type Queue = components["schemas"]["Queue"];
export type Session = components["schemas"]["Credentials"];
export type Profile = components["schemas"]["SessionView"];
export type Login = components["schemas"]["StaffLogin"];

export class RequestError extends Error {
  readonly status: number;
  constructor(status: number) {
    super("Local API request failed");
    this.status = status;
  }
}

export async function api<T>(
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
export const canViewQueue = (session: Profile) => {
  const membership = session.memberships.find(
    (item) => item.id === session.membershipId,
  );
  return (
    session.user.role === "STAFF" &&
    !!membership &&
    membership.configAccess !== "review" &&
    !membership.teamAdmin
  );
};
