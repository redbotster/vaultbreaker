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
        return (
          <button
            key={l.id}
            type="button"
            onClick={() => onSelect(l.id)}
            title={`${l.name} — ${l.tagline}`}
            className={`rounded border px-2 py-1 text-[10px] uppercase tracking-wider transition-colors ${
              l.solved
                ? "border-claw/50 bg-claw/10 text-claw"
                : "border-edge-bright bg-panel-2 text-bone hover:border-claw/60"
            } ${active ? "ring-1 ring-claw ring-offset-1 ring-offset-void" : ""}`}
          >
            <span className="tabular-nums opacity-60">{l.id}</span> {l.name}
            {l.solved && <span className="ml-1 text-claw">✓</span>}
            {!l.configured && (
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
