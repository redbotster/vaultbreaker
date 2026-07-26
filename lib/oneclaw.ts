import { ONECLAW_API_KEY, ONECLAW_API_URL } from "./config";

/**
 * Minimal client for the 1Claw Vault API (https://api.1claw.xyz).
 * Authenticated with a human `1ck_` API key or user JWT — never an agent key.
 */
export async function vaultFetch<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<{ ok: boolean; status: number; data: T | null }> {
  if (!ONECLAW_API_KEY) return { ok: false, status: 0, data: null };
  const res = await fetch(`${ONECLAW_API_URL}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${ONECLAW_API_KEY}`,
      "Content-Type": "application/json",
      ...(init.headers as Record<string, string> | undefined),
    },
    cache: "no-store",
  });
  const text = await res.text();
  let data: T | null = null;
  try {
    data = text ? (JSON.parse(text) as T) : null;
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

/** Shape returned by GET /v1/shroud/activity. */
export interface ActivityEvent {
  id?: string;
  timestamp?: string;
  agent_id?: string;
  provider?: string;
  model?: string;
  /** "allowed" | "blocked" | "warned" */
  action?: string;
  injection_score?: number;
  response_injection_score?: number;
  latency_ms?: number | null;
  had_secrets_redacted?: boolean;
  had_pii_detected?: boolean;
  content_filtered?: boolean;
  policy_violations?: unknown[];
  [k: string]: unknown;
}

/**
 * Recent Shroud inspection events for the org. Feeds the live audit ticker.
 * The response envelope is not pinned in the docs, so unwrap defensively.
 */
export async function shroudActivity(limit = 25): Promise<ActivityEvent[]> {
  const { ok, data } = await vaultFetch<unknown>(
    `/v1/shroud/activity?limit=${limit}`,
  );
  if (!ok || !data) return [];
  if (Array.isArray(data)) return data as ActivityEvent[];
  const rec = data as Record<string, unknown>;
  for (const key of ["events", "activity", "items", "results", "data"]) {
    if (Array.isArray(rec[key])) return rec[key] as ActivityEvent[];
  }
  return [];
}
