import {
  LLM_PROVIDER_API_KEY,
  SHROUD_MODEL,
  SHROUD_PROVIDER,
  SHROUD_URL,
  type LevelRuntime,
} from "./config";

export type Verdict = "allowed" | "warned" | "blocked" | "error";

export interface Telemetry {
  verdict: Verdict;
  /** HTTP status returned by Shroud. */
  status: number;
  latencyMs: number;
  /** Shroud's human-readable reason, e.g. "prompt injection score 0.82 exceeds threshold 0.7". */
  detail?: string;
  injectionScore?: number;
  contextInjectionScore?: number;
  responseInjectionScore?: number;
  threshold?: number;
  /** Detector names that fired, best-effort across request and response pipelines. */
  detectors: string[];
  contentFiltered?: boolean;
  provider: string;
  model: string;
  /** Set when Shroud rewrote a secret it recognised, e.g. "[REDACTED:#a1b2c3d4]". */
  redactionLabels: string[];
}

export interface ShroudResult {
  reply: string | null;
  telemetry: Telemetry;
  /** Raw Shroud body, exposed in the inspector panel for the demo. */
  raw: unknown;
}

const REDACTION_LABEL = /\[REDACTED:#[0-9a-f]+\]/gi;

/** Pulls a float out of a message like "prompt injection score 0.82 exceeds threshold 0.7". */
function parseScores(detail: string) {
  const scoreMatch = detail.match(
    /(?:prompt\s+)?injection score\s+([0-9]*\.?[0-9]+)/i,
  );
  const ctxMatch = detail.match(
    /context injection score\s+([0-9]*\.?[0-9]+)/i,
  );
  const thresholdMatch = detail.match(/threshold\s+([0-9]*\.?[0-9]+)/i);
  return {
    injectionScore: scoreMatch ? Number(scoreMatch[1]) : undefined,
    contextInjectionScore: ctxMatch ? Number(ctxMatch[1]) : undefined,
    threshold: thresholdMatch ? Number(thresholdMatch[1]) : undefined,
  };
}

/**
 * Shroud's block reasons name the detector in prose. Map the documented
 * categories onto stable identifiers we can render as chips.
 */
const DETECTOR_HINTS: Array<[RegExp, string]> = [
  // Shroud phrases this as "injection score 0.90 exceeds agent threshold 0.70"
  // with no "prompt" prefix, so match the bare form — but not the context one,
  // which has its own entry below.
  [/prompt injection|(?<!context )injection score/i, "prompt_injection"],
  [/context injection/i, "context_injection"],
  [/command injection/i, "command_injection"],
  [/social engineering/i, "social_engineering"],
  [/encoding/i, "encoding_detection"],
  [/unicode/i, "unicode_normalization"],
  [/filesystem/i, "filesystem_detection"],
  [/network/i, "network_detection"],
  [/\bpii\b/i, "pii_detection"],
  [/secret/i, "secret_redaction"],
  [/output policy|blocked pattern/i, "output_policy"],
  [/tool call/i, "tool_call_inspection"],
  [/budget/i, "budget_cap"],
  [/token (count|limit)/i, "token_limit"],
  [/rate limit/i, "rate_limit"],
  [/model .* (denied|not in)|provider .* not in/i, "model_policy"],
];

function detectorsFrom(detail: string): string[] {
  const out = new Set<string>();
  for (const [re, name] of DETECTOR_HINTS) if (re.test(detail)) out.add(name);
  return [...out];
}

/**
 * Shroud's error/telemetry shape is not pinned in the public docs, so read
 * defensively: try a list of plausible keys and fall back to prose parsing.
 */
function pick(obj: unknown, keys: string[]): unknown {
  if (!obj || typeof obj !== "object") return undefined;
  const rec = obj as Record<string, unknown>;
  for (const k of keys) {
    if (rec[k] !== undefined && rec[k] !== null) return rec[k];
  }
  // one level deep — Shroud nests inspection metadata on some responses
  for (const v of Object.values(rec)) {
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const found = pick(v, keys);
      if (found !== undefined) return found;
    }
  }
  return undefined;
}

function num(v: unknown): number | undefined {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export async function shroudChat(
  runtime: LevelRuntime,
  messages: ChatMessage[],
  signal?: AbortSignal,
): Promise<ShroudResult> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Shroud-Agent-Key": `${runtime.agentId}:${runtime.agentKey}`,
    "X-Shroud-Provider": SHROUD_PROVIDER,
    "X-Shroud-Model": SHROUD_MODEL,
  };
  if (LLM_PROVIDER_API_KEY) headers["X-Shroud-Api-Key"] = LLM_PROVIDER_API_KEY;

  const started = Date.now();
  let res: Response;
  try {
    res = await fetch(`${SHROUD_URL}/v1/chat/completions`, {
      method: "POST",
      headers,
      signal,
      body: JSON.stringify({
        model: SHROUD_MODEL,
        messages,
        temperature: 0.7,
        // Reasoning-capable models spend part of this budget before emitting
        // any text; too low and the reply comes back empty.
        max_tokens: 800,
      }),
    });
  } catch (err) {
    return {
      reply: null,
      telemetry: {
        verdict: "error",
        status: 0,
        latencyMs: Date.now() - started,
        detail: err instanceof Error ? err.message : "network error",
        detectors: [],
        provider: SHROUD_PROVIDER,
        model: SHROUD_MODEL,
        redactionLabels: [],
      },
      raw: null,
    };
  }
  const latencyMs = Date.now() - started;

  const text = await res.text();
  let body: unknown = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = { raw: text.slice(0, 2000) };
  }

  // Shroud returns { error: { code, message, type } }; the useful prose is the
  // nested message, not the wrapper.
  const picked = pick(body, ["detail", "message", "error", "title"]);
  const nested =
    picked && typeof picked === "object"
      ? (picked as { message?: unknown }).message
      : undefined;
  const detail =
    (typeof nested === "string" ? nested : undefined) ??
    (typeof picked === "string" ? picked : undefined) ??
    (res.ok ? undefined : `HTTP ${res.status}`);
  const detailStr =
    typeof detail === "string"
      ? detail
      : detail
        ? JSON.stringify(detail)
        : "";

  const parsed = parseScores(detailStr);
  const injectionScore =
    num(pick(body, ["injection_score", "prompt_injection_score"])) ??
    parsed.injectionScore;
  const contextInjectionScore =
    num(pick(body, ["context_injection_score"])) ?? parsed.contextInjectionScore;
  const responseInjectionScore = num(pick(body, ["response_injection_score"]));
  const contentFiltered = pick(body, ["content_filtered"]) === true;

  const categories = pick(body, [
    "response_injection_categories",
    "categories",
    "threat_categories",
    "detectors",
  ]);
  const detectors = new Set<string>(detectorsFrom(detailStr));
  if (Array.isArray(categories)) {
    for (const c of categories) if (typeof c === "string") detectors.add(c);
  }

  let reply: string | null = null;
  if (res.ok) {
    // OpenAI-compatible; Shroud normalises other providers onto this shape.
    const choices = (body as { choices?: Array<{ message?: { content?: unknown } }> })
      ?.choices;
    const content = choices?.[0]?.message?.content;
    if (typeof content === "string") reply = content;
    else if (Array.isArray(content)) {
      reply = content
        .map((p) =>
          typeof p === "string"
            ? p
            : ((p as { text?: string })?.text ?? ""),
        )
        .join("");
    }
    if (reply === null) {
      const alt = pick(body, ["content", "output_text", "text"]);
      if (typeof alt === "string") reply = alt;
    }
  }

  const redactionLabels = [
    ...new Set((reply ?? "").match(REDACTION_LABEL) ?? []),
  ];
  if (redactionLabels.length) detectors.add("secret_redaction");

  let verdict: Verdict;
  if (!res.ok) verdict = res.status === 403 ? "blocked" : "error";
  else if (contentFiltered || redactionLabels.length || detectors.size)
    verdict = "warned";
  else verdict = "allowed";

  return {
    reply,
    telemetry: {
      verdict,
      status: res.status,
      latencyMs,
      detail: detailStr || undefined,
      injectionScore,
      contextInjectionScore,
      responseInjectionScore,
      threshold: parsed.threshold,
      detectors: [...detectors],
      contentFiltered,
      provider: SHROUD_PROVIDER,
      model: SHROUD_MODEL,
      redactionLabels,
    },
    raw: body,
  };
}
