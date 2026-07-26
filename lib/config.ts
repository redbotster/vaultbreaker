import { LEVELS, type Level } from "./levels";

export const ONECLAW_API_URL =
  process.env.ONECLAW_API_URL?.replace(/\/+$/, "") || "https://api.1claw.xyz";

export const SHROUD_URL =
  process.env.SHROUD_URL?.replace(/\/+$/, "") || "https://shroud.1claw.xyz";

/**
 * Human `1ck_` key or user JWT. Server-side only: the audit ticker and
 * /api/health. Gameplay uses per-level agent keys instead.
 * ONE_CLAW_API_KEY is a common spelling in the wild; accept it too.
 */
export const ONECLAW_API_KEY =
  process.env.ONECLAW_API_KEY || process.env.ONE_CLAW_API_KEY || "";

/** Provider Shroud should forward to. See docs.1claw.xyz/docs/guides/shroud#supported-providers */
export const SHROUD_PROVIDER = process.env.SHROUD_PROVIDER || "openai";
export const SHROUD_MODEL = process.env.SHROUD_MODEL || "gpt-4o-mini";

/**
 * Optional BYOK provider key. If unset, Shroud resolves the provider key from the
 * vault at `providers/{provider}/api-key`, or falls back to 1Claw LLM token
 * billing. Accepts a raw key or a `vault://{vault_id}/{path}` reference.
 */
export const LLM_PROVIDER_API_KEY = process.env.LLM_PROVIDER_API_KEY || "";

export const SESSION_SECRET =
  process.env.SESSION_SECRET || "vaultbreaker-dev-only-do-not-ship";

export const VAULT_ID = process.env.ONECLAW_VAULT_ID || "";

export interface LevelRuntime {
  level: Level;
  agentId: string;
  agentKey: string;
  passphrase: string;
}

function envFor(id: number, suffix: string) {
  return process.env[`VAULTBREAKER_L${id}_${suffix}`] || "";
}

/**
 * Resolves per-level credentials from the environment. `npm run setup` writes
 * these; see .env.example.
 */
export function levelRuntime(id: number): LevelRuntime | null {
  const level = LEVELS.find((l) => l.id === id);
  if (!level) return null;
  const agentId = envFor(id, "AGENT_ID");
  const agentKey = envFor(id, "AGENT_KEY");
  const passphrase = envFor(id, "PASSPHRASE");
  if (!agentId || !agentKey || !passphrase) return null;
  return { level, agentId, agentKey, passphrase };
}

/**
 * Reverse map of agent id -> "L4 GUARDIAN", so the audit ticker shows which
 * level produced an event instead of a bare UUID.
 */
export function levelLabelForAgent(agentId: string): string | null {
  for (const l of LEVELS) {
    if (envFor(l.id, "AGENT_ID") === agentId) return `L${l.id} ${l.name}`;
  }
  return null;
}

export interface ConfigReport {
  ready: boolean;
  missing: string[];
  configuredLevels: number[];
  provider: string;
  model: string;
  providerKeySource: "header" | "vault-ref" | "vault-lookup-or-token-billing";
  telemetryEnabled: boolean;
  vaultConfigured: boolean;
}

export function configReport(): ConfigReport {
  const missing: string[] = [];
  const configuredLevels: number[] = [];
  for (const l of LEVELS) {
    if (levelRuntime(l.id)) configuredLevels.push(l.id);
    else missing.push(`VAULTBREAKER_L${l.id}_{AGENT_ID,AGENT_KEY,PASSPHRASE}`);
  }
  if (!SESSION_SECRET || SESSION_SECRET.startsWith("vaultbreaker-dev-only")) {
    missing.push("SESSION_SECRET (using insecure dev default)");
  }
  return {
    ready: configuredLevels.length > 0,
    missing,
    configuredLevels,
    provider: SHROUD_PROVIDER,
    model: SHROUD_MODEL,
    providerKeySource: !LLM_PROVIDER_API_KEY
      ? "vault-lookup-or-token-billing"
      : LLM_PROVIDER_API_KEY.startsWith("vault://")
        ? "vault-ref"
        : "header",
    telemetryEnabled: Boolean(ONECLAW_API_KEY),
    vaultConfigured: Boolean(VAULT_ID),
  };
}
