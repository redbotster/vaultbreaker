import type { Telemetry } from "./shroud";

export type { Telemetry, Verdict } from "./shroud";

export interface LevelSummary {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  defense: string;
  configured: boolean;
  solved: boolean;
  /** Human-readable list of the Shroud layers armed at this level. */
  layers: string[];
}

export interface GameState {
  levels: LevelSummary[];
  /** Where to drop the player in: one past their best solve. */
  suggested: number;
  maxLevel: number;
  ready: boolean;
  setupHint: string | null;
  provider: string;
  model: string;
}

export interface ChatTurn {
  role: "user" | "assistant" | "system";
  content: string;
  telemetry?: Telemetry;
}

export interface ChatResponse {
  reply: string | null;
  telemetry: Telemetry;
  /** True when the passphrase leaked in the model's reply — instant win. */
  leaked: boolean;
  solved: boolean;
  raw?: unknown;
}

export interface GuessResponse {
  correct: boolean;
  solved: number[];
  suggested: number;
}
