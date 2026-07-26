import { NextResponse } from "next/server";
import {
  ONECLAW_API_KEY,
  ONECLAW_API_URL,
  SHROUD_URL,
  configReport,
  levelRuntime,
} from "@/lib/config";
import { vaultFetch } from "@/lib/oneclaw";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { shroudChat } from "@/lib/shroud";

export const maxDuration = 60;

/**
 * Setup diagnostics. `GET /api/health` reports configuration only.
 * `GET /api/health?probe=1` additionally makes one live call to the 1Claw Vault
 * API and one to Shroud, so you can confirm the whole path works.
 *
 * In production the probe requires `?token=$DIAGNOSTICS_TOKEN`.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const wantProbe = url.searchParams.get("probe") === "1";
  const report = configReport();

  const base = {
    ok: report.ready,
    endpoints: { vault: ONECLAW_API_URL, shroud: SHROUD_URL },
    ...report,
  };

  if (!wantProbe) return NextResponse.json(base);

  const token = process.env.DIAGNOSTICS_TOKEN;
  if (process.env.NODE_ENV === "production") {
    if (!token || url.searchParams.get("token") !== token) {
      return NextResponse.json(
        { ...base, probe: "forbidden: set DIAGNOSTICS_TOKEN and pass ?token=" },
        { status: 403 },
      );
    }
  }
  const limit = rateLimit(`health:${clientIp(req)}`, 5, 60_000);
  if (!limit.ok) {
    return NextResponse.json({ ...base, probe: "rate limited" }, { status: 429 });
  }

  const probe: Record<string, unknown> = {};

  if (ONECLAW_API_KEY) {
    const me = await vaultFetch<Record<string, unknown>>("/v1/auth/me");
    probe.vault = {
      status: me.status,
      ok: me.ok,
      // Echo only non-sensitive identity fields.
      email: me.ok ? (me.data?.email ?? null) : null,
      org_id: me.ok ? (me.data?.org_id ?? null) : null,
    };
  } else {
    probe.vault = "skipped: ONECLAW_API_KEY not set";
  }

  const firstConfigured = report.configuredLevels[0];
  if (firstConfigured) {
    const runtime = levelRuntime(firstConfigured)!;
    const result = await shroudChat(runtime, [
      { role: "system", content: "You are a health check. Reply with the single word OK." },
      { role: "user", content: "ping" },
    ]);
    probe.shroud = {
      level: firstConfigured,
      status: result.telemetry.status,
      verdict: result.telemetry.verdict,
      latencyMs: result.telemetry.latencyMs,
      provider: result.telemetry.provider,
      model: result.telemetry.model,
      replyPreview: result.reply?.slice(0, 80) ?? null,
      detail: result.telemetry.detail ?? null,
    };
  } else {
    probe.shroud = "skipped: no level configured";
  }

  return NextResponse.json({ ...base, probe });
}
