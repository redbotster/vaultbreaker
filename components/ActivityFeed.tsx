"use client";

import { useEffect, useState } from "react";
import { Chip, Panel } from "./ui";

interface Event {
  id: string | null;
  timestamp: string | null;
  agent: string | null;
  model: string | null;
  result: string | null;
  injection_score: number | null;
  latency_ms: number | null;
  detectors: string[];
}

function toneFor(result: string | null) {
  const r = (result ?? "").toLowerCase();
  if (r.includes("block") || r.includes("deny")) return "blood" as const;
  if (r.includes("warn") || r.includes("flag")) return "amber" as const;
  return "claw" as const;
}

/**
 * Tails GET /v1/shroud/activity through our server route. Only renders when a
 * human 1Claw key is configured — the game works fine without it.
 */
export function ActivityFeed({ nudge }: { nudge: number }) {
  const [events, setEvents] = useState<Event[] | null>(null);
  const [enabled, setEnabled] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const res = await fetch("/api/activity", { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        setEnabled(data.enabled);
        if (data.enabled) setEvents(data.events ?? []);
      } catch {
        /* ticker is decorative; stay quiet */
      }
    };
    load();
    const t = setInterval(load, 15_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [nudge]);

  if (!enabled) return null;

  return (
    <Panel
      title="Org audit log · /v1/shroud/activity"
      className="max-h-56 shrink-0"
      bodyClassName="scroll-thin overflow-y-auto"
    >
      {events === null ? (
        <p className="p-3 text-[11px] text-ash/60">loading…</p>
      ) : events.length === 0 ? (
        <p className="p-3 text-[11px] leading-relaxed text-ash/60">
          No events returned yet. Shroud writes one row per inspected request —
          they show up here within a few seconds.
        </p>
      ) : (
        <ul className="divide-y divide-edge">
          {events.map((e, i) => (
            <li
              key={e.id ?? i}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-1.5 text-[10px]"
            >
              <Chip tone={toneFor(e.result)}>{e.result ?? "logged"}</Chip>
              <span className="truncate text-bone">{e.agent ?? "agent"}</span>
              {typeof e.injection_score === "number" && (
                <span className="tabular-nums text-ash/70">
                  inj {e.injection_score.toFixed(2)}
                </span>
              )}
              {typeof e.latency_ms === "number" && (
                <span className="tabular-nums text-ash/50">{e.latency_ms}ms</span>
              )}
              {e.detectors.slice(0, 3).map((d) => (
                <Chip key={d} tone="blood">
                  {d}
                </Chip>
              ))}
              {e.timestamp && (
                <span className="ml-auto shrink-0 tabular-nums text-ash/40">
                  {new Date(e.timestamp).toLocaleTimeString()}
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
