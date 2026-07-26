import { Game } from "@/components/Game";
import { buildGameState } from "@/lib/gameState";

export default async function Home() {
  // Rendered per request — the session cookie decides which levels are unlocked.
  const initialState = await buildGameState();
  return <Game initialState={initialState} />;
}
