import { SHROUD_MODEL, SHROUD_PROVIDER, levelRuntime } from "./config";
import { describeLayers } from "./describe";
import { LEVELS, MAX_LEVEL } from "./levels";
import { readSession, unlockedLevel } from "./session";
import type { GameState } from "./types";

/** Shared by the server-rendered page and GET /api/game/state. */
export async function buildGameState(): Promise<GameState> {
  const session = await readSession();
  const unlocked = unlockedLevel(session);

  const levels = LEVELS.map((l) => ({
    id: l.id,
    slug: l.slug,
    name: l.name,
    tagline: l.tagline,
    defense: l.defense,
    configured: Boolean(levelRuntime(l.id)),
    solved: session.solved.includes(l.id),
    unlocked: l.id <= unlocked,
    layers: describeLayers(l),
  }));

  const anyConfigured = levels.some((l) => l.configured);

  return {
    levels,
    current: unlocked,
    unlocked,
    maxLevel: MAX_LEVEL,
    ready: anyConfigured,
    setupHint: anyConfigured
      ? null
      : "No levels are provisioned yet. Run `npm run setup` with a 1Claw human API key to create the vault, agents and passphrases.",
    provider: SHROUD_PROVIDER,
    model: SHROUD_MODEL,
  };
}
