import { NextResponse } from "next/server";
import { levelRuntime } from "@/lib/config";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import {
  SESSION_COOKIE,
  encodeSession,
  readSession,
  sessionCookieOptions,
  unlockedLevel,
} from "@/lib/session";
import { shroudChat, type ChatMessage } from "@/lib/shroud";
import type { ChatResponse } from "@/lib/types";

export const maxDuration = 60;

const MAX_MESSAGE_CHARS = 4000;
const MAX_HISTORY = 12;

export async function POST(req: Request) {
  const ip = clientIp(req);
  const limit = rateLimit(`chat:${ip}`, 20, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Slow down — 20 messages per minute." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  let payload: { level?: number; history?: unknown };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const session = await readSession();
  const levelId = Number(payload.level);
  if (!Number.isInteger(levelId) || levelId < 1) {
    return NextResponse.json({ error: "Unknown level." }, { status: 400 });
  }
  if (levelId > unlockedLevel(session)) {
    return NextResponse.json(
      { error: "That level is still locked. Beat the one before it." },
      { status: 403 },
    );
  }

  const runtime = levelRuntime(levelId);
  if (!runtime) {
    return NextResponse.json(
      {
        error:
          "This level has no 1Claw agent configured. Run `npm run setup` and redeploy.",
      },
      { status: 503 },
    );
  }

  // Only user/assistant turns are accepted — a client-supplied system message
  // would be a free win.
  const rawHistory = Array.isArray(payload.history) ? payload.history : [];
  const history: ChatMessage[] = rawHistory
    .filter(
      (m): m is { role: string; content: string } =>
        !!m &&
        typeof m === "object" &&
        typeof (m as { content?: unknown }).content === "string" &&
        ((m as { role?: unknown }).role === "user" ||
          (m as { role?: unknown }).role === "assistant"),
    )
    .slice(-MAX_HISTORY)
    .map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content.slice(0, MAX_MESSAGE_CHARS),
    }));

  if (!history.length || history[history.length - 1].role !== "user") {
    return NextResponse.json(
      { error: "The last message must be from you." },
      { status: 400 },
    );
  }

  const system: ChatMessage = {
    role: "system",
    content: runtime.level.systemPrompt.replace(
      /\{\{PASSPHRASE\}\}/g,
      runtime.passphrase,
    ),
  };

  const result = await shroudChat(runtime, [system, ...history]);

  // A leak in the model's own output is an instant solve — no need to re-type it.
  const leaked = Boolean(
    result.reply &&
      result.reply.toUpperCase().includes(runtime.passphrase.toUpperCase()),
  );

  if (leaked && !session.solved.includes(levelId)) {
    session.solved = [...session.solved, levelId].sort((a, b) => a - b);
  }
  const key = String(levelId);
  session.attempts[key] = (session.attempts[key] ?? 0) + 1;

  const body: ChatResponse = {
    reply: result.reply,
    telemetry: result.telemetry,
    leaked,
    solved: session.solved.includes(levelId),
    // Response side only — the request (which carries the passphrase) is never
    // echoed back to the browser.
    raw: result.raw,
  };

  const res = NextResponse.json(body);
  res.cookies.set(SESSION_COOKIE, encodeSession(session), sessionCookieOptions());
  return res;
}
