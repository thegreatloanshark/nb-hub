// The Asana REST client shared by the adapter (asana.ts) and the tasksheet (tasksheet.ts).
// ASANA_API_URL overrides the base, for testing against a stand-in server.

export function asanaApiBase(): string {
  return (process.env.ASANA_API_URL || "https://app.asana.com/api/1.0").replace(/\/$/, "");
}

/**
 * One Asana REST call. `token` is a person's own OAuth token (tasksheet); without it the shared
 * ASANA_ACCESS_TOKEN is used (the adapter's automation: creating tasks, syncing stages).
 */
export async function asanaCall<T>(method: string, path: string, data?: unknown, token?: string): Promise<T> {
  const res = await fetch(`${asanaApiBase()}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token ?? process.env.ASANA_ACCESS_TOKEN}`,
      Accept: "application/json",
      ...(data ? { "Content-Type": "application/json" } : {}),
    },
    body: data ? JSON.stringify({ data }) : undefined,
  });
  const body = (await res.json().catch(() => null)) as { errors?: { message?: string }[] } | null;
  if (!res.ok) {
    throw new Error(`Asana ${res.status}: ${body?.errors?.[0]?.message ?? res.statusText}`);
  }
  return body as T;
}

export function asanaProject(): string {
  return process.env.ASANA_PROJECT_GID!;
}

/** Asana's OAuth host (authorize, token, revoke). ASANA_OAUTH_URL overrides it, for testing. */
export function asanaOAuthBase(): string {
  return (process.env.ASANA_OAUTH_URL || "https://app.asana.com").replace(/\/$/, "");
}
