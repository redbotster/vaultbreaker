import { NextResponse } from "next/server";
import { buildGameState } from "@/lib/gameState";

export async function GET() {
  return NextResponse.json(await buildGameState());
}
