import { NextResponse } from "next/server";
import { ONECLAW_API_KEY } from "@/lib/config";
import { shroudActivity } from "@/lib/oneclaw";
import { clientIp, rateLimit } from "@/lib/ratelimit";


/**
 * Live Shroud audit ticker. Requires a human 1Claw key; without one the game
 * still plays, the panel just stays empty.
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
    events: events.map((e) => ({
      id: e.id ?? null,
      timestamp: e.timestamp ?? e.created_at ?? null,
      agent: e.agent_name ?? e.agent_id ?? null,
      provider: e.provider ?? null,
      model: e.model ?? null,
      result: e.result ?? e.verdict ?? e.status ?? null,
      injection_score: e.injection_score ?? null,
      context_injection_score: e.context_injection_score ?? null,
      detectors: Array.isArray(e.detectors) ? e.detectors : [],
    })),
  });
}
