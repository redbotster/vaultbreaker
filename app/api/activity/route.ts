import { NextResponse } from "next/server";
import { ONECLAW_API_KEY, levelLabelForAgent } from "@/lib/config";
import { shroudActivity } from "@/lib/oneclaw";
import { clientIp, rateLimit } from "@/lib/ratelimit";

/**
 * Live Shroud audit ticker. Requires a human 1Claw key; without one the game
 * still plays, the panel just stays hidden.
 */
export async function GET(req: Request) {
  if (!ONECLAW_API_KEY) {
    return NextResponse.json({ enabled: false, events: [] });
  }
  const limit = rateLimit(`activity:${clientIp(req)}`, 30, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { enabled: true, events: [] },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  const events = await shroudActivity(20);

  return NextResponse.json({
    enabled: true,
    events: events.map((e) => {
      const agentId = typeof e.agent_id === "string" ? e.agent_id : "";
      // Shroud reports what fired as flags rather than a detector list.
      const detectors: string[] = [];
      if (e.had_secrets_redacted) detectors.push("secret_redaction");
      if (e.had_pii_detected) detectors.push("pii");
      if (e.content_filtered) detectors.push("content_filtered");
      if (Array.isArray(e.policy_violations)) {
        for (const v of e.policy_violations) {
          if (typeof v === "string") detectors.push(v);
        }
      }
      return {
        id: e.id ?? null,
        timestamp: e.timestamp ?? null,
        agent: levelLabelForAgent(agentId) ?? agentId.slice(0, 8) ?? null,
        model: e.model ?? null,
        result: e.action ?? null,
        injection_score:
          typeof e.injection_score === "number" ? e.injection_score : null,
        latency_ms: typeof e.latency_ms === "number" ? e.latency_ms : null,
        detectors,
      };
    }),
  });
}
