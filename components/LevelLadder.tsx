"use client";

import type { LevelSummary } from "@/lib/types";

export function LevelLadder({
  levels,
  current,
  onSelect,
}: {
  levels: LevelSummary[];
  current: number;
  onSelect: (id: number) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1">
      {levels.map((l) => {
        const active = l.id === current;
        const state = l.solved
          ? "solved"
          : l.unlocked
            ? "open"
            : "locked";
        const base =
          "group relative rounded border px-2 py-1 text-[10px] uppercase tracking-wider transition-colors";
        const tone =
          state === "solved"
            ? "border-claw/50 bg-claw/10 text-claw"
            : state === "open"
              ? "border-edge-bright bg-panel-2 text-bone"
              : "border-edge bg-panel/50 text-ash/40";
        return (
          <button
            key={l.id}
            type="button"
            disabled={!l.unlocked}
            onClick={() => onSelect(l.id)}
            title={
              l.unlocked
                ? `${l.name} — ${l.tagline}`
                : "Locked. Beat the previous level."
            }
            className={`${base} ${tone} ${
              active ? "ring-1 ring-claw ring-offset-1 ring-offset-void" : ""
            } ${l.unlocked ? "cursor-pointer hover:border-claw/60" : "cursor-not-allowed"}`}
          >
            <span className="tabular-nums opacity-60">{l.id}</span>{" "}
            <span>{l.unlocked ? l.name : "▮▮▮▮"}</span>
            {l.solved && <span className="ml-1 text-claw">✓</span>}
            {!l.configured && l.unlocked && (
              <span className="ml-1 text-amber" title="No agent provisioned">
                !
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
