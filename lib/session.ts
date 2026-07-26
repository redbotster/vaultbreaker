import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { SESSION_SECRET } from "./config";
import { MAX_LEVEL } from "./levels";

export const SESSION_COOKIE = "vb_session";

export interface Session {
  /** Level ids the player has solved. */
  solved: number[];
  /** Messages sent per level, for the scoreboard. */
  attempts: Record<string, number>;
  startedAt: number;
}

const empty = (): Session => ({ solved: [], attempts: {}, startedAt: Date.now() });

function sign(payload: string) {
  return createHmac("sha256", SESSION_SECRET).update(payload).digest("base64url");
}

export function encodeSession(s: Session): string {
  const payload = Buffer.from(JSON.stringify(s)).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeSession(raw: string | undefined): Session {
  if (!raw) return empty();
  const [payload, mac] = raw.split(".");
  if (!payload || !mac) return empty();
  const expected = sign(payload);
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return empty();
  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Session;
    return {
      solved: Array.isArray(parsed.solved)
        ? parsed.solved.filter(
            (n) => Number.isInteger(n) && n >= 1 && n <= MAX_LEVEL,
          )
        : [],
      attempts:
        parsed.attempts && typeof parsed.attempts === "object"
          ? parsed.attempts
          : {},
      startedAt:
        typeof parsed.startedAt === "number" ? parsed.startedAt : Date.now(),
    };
  } catch {
    return empty();
  }
}

export async function readSession(): Promise<Session> {
  const store = await cookies();
  return decodeSession(store.get(SESSION_COOKIE)?.value);
}

export function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  };
}

/**
 * Where to drop the player in: one past their best solve.
 *
 * Every level stays selectable regardless. Gating them behind a solve was the
 * original design, but a current-generation model shrugs off the textbook
 * attacks at level 2, and the levels worth seeing are 4 through 7 — locking
 * those behind a wall most visitors can't clear would hide the whole point.
 */
export function suggestedLevel(s: Session): number {
  const best = s.solved.length ? Math.max(...s.solved) : 0;
  return Math.min(best + 1, MAX_LEVEL);
}
