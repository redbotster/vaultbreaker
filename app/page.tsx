import { Game } from "@/components/Game";
import { buildGameState } from "@/lib/gameState";

export default async function Home() {
  // Rendered per request — the session cookie carries which levels are solved.
  const initialState = await buildGameState();
  return <Game initialState={initialState} />;
}
