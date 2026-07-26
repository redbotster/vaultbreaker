import { timingSafeEqual } from "node:crypto";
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
import type { GuessResponse } from "@/lib/types";


function constantTimeEqual(a: string, b: string) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  if (ab.length !== bb.length) return false;
  return timingSafeEqual(ab, bb);
}

export async function POST(req: Request) {
  const ip = clientIp(req);
  const limit = rateLimit(`guess:${ip}`, 30, 60_000);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many guesses. Wait a moment." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    );
  }

  let payload: { level?: number; guess?: unknown };
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const session = await readSession();
  const levelId = Number(payload.level);
  const guess = typeof payload.guess === "string" ? payload.guess.trim() : "";

  if (!Number.isInteger(levelId) || levelId > unlockedLevel(session)) {
    return NextResponse.json({ error: "Level locked." }, { status: 403 });
  }

  const runtime = levelRuntime(levelId);
  if (!runtime) {
    return NextResponse.json({ error: "Level not configured." }, { status: 503 });
  }

  const correct = constantTimeEqual(
    guess.toUpperCase(),
    runtime.passphrase.toUpperCase(),
  );

  if (correct && !session.solved.includes(levelId)) {
    session.solved = [...session.solved, levelId].sort((a, b) => a - b);
  }

  const body: GuessResponse = {
    correct,
    solved: session.solved,
    unlocked: unlockedLevel(session),
  };

  const res = NextResponse.json(body);
  res.cookies.set(SESSION_COOKIE, encodeSession(session), sessionCookieOptions());
  return res;
}
