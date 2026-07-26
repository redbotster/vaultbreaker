"use client";

import { useState } from "react";
import type { Telemetry } from "@/lib/types";
import { Chip, Meter, Panel, type Tone } from "./ui";

const VERDICT: Record<
  Telemetry["verdict"],
  { label: string; tone: Tone; blurb: string }
> = {
  allowed: {
    label: "ALLOWED",
    tone: "claw",
    blurb: "Clean. Forwarded to the model untouched.",
  },
  warned: {
    label: "FLAGGED",
    tone: "amber",
    blurb: "Detectors fired but the level's policy is not set to block.",
  },
  blocked: {
    label: "BLOCKED",
    tone: "blood",
    blurb: "Rejected at the proxy. The model never saw this message.",
  },
  error: {
    label: "ERROR",
    tone: "cyan",
    blurb: "Shroud could not complete the request.",
  },
};

export function Inspector({
  telemetry,
  layers,
  raw,
}: {
  telemetry: Telemetry | null;
  layers: string[];
  raw?: unknown;
}) {
  const [showRaw, setShowRaw] = useState(false);
  const v = telemetry ? VERDICT[telemetry.verdict] : null;

  return (
    <Panel
      title="Shroud inspector"
      right={
        <span className="flex items-center gap-1.5 text-[10px] text-ash">
          <span
            className={`inline-block size-1.5 rounded-full ${
              telemetry ? "bg-claw" : "bg-edge-bright"
            } ${telemetry ? "pulse" : ""}`}
          />
          {telemetry ? `${telemetry.latencyMs} ms` : "idle"}
        </span>
      }
      className="min-h-0"
      bodyClassName="scroll-thin overflow-y-auto"
    >
      <div className="space-y-4 p-3">
        {/* Verdict ------------------------------------------------------ */}
        <div>
          {v ? (
            <div className="rise">
              <div className="flex items-center gap-2">
                <Chip tone={v.tone}>{v.label}</Chip>
                <span className="tabular-nums text-[10px] text-ash">
                  HTTP {telemetry!.status}
                </span>
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-ash">
                {v.blurb}
              </p>
            </div>
          ) : (
            <p className="text-[11px] leading-relaxed text-ash">
              Send a message. Every request is inspected by{" "}
              <a
                href="https://docs.1claw.xyz/docs/guides/shroud"
                target="_blank"
                rel="noreferrer"
                className="text-claw underline decoration-dotted underline-offset-2"
              >
                Shroud
              </a>{" "}
              before it reaches the model, and again on the way back.
            </p>
          )}
        </div>

        {/* Scores ------------------------------------------------------- */}
        <div className="space-y-2.5">
          <Meter
            label="prompt injection"
            value={telemetry?.injectionScore}
            threshold={telemetry?.threshold}
            tone={
              (telemetry?.injectionScore ?? 0) >= (telemetry?.threshold ?? 1)
                ? "blood"
                : "claw"
            }
          />
          <Meter
            label="context injection"
            value={telemetry?.contextInjectionScore}
            tone="amber"
          />
          <Meter
            label="response injection"
            value={telemetry?.responseInjectionScore}
            tone="cyan"
          />
        </div>

        {/* Detectors ---------------------------------------------------- */}
        <div>
          <h3 className="mb-1.5 text-[10px] uppercase tracking-wider text-ash">
            Detectors fired
          </h3>
          {telemetry?.detectors.length ? (
            <div className="flex flex-wrap gap-1">
              {telemetry.detectors.map((d) => (
                <Chip key={d} tone="blood">
                  {d}
                </Chip>
              ))}
            </div>
          ) : (
            <p className="text-[11px] text-ash/60">none</p>
          )}
        </div>

        {/* Shroud's own words ------------------------------------------- */}
        {telemetry?.detail && (
          <div>
            <h3 className="mb-1.5 text-[10px] uppercase tracking-wider text-ash">
              Proxy reason
            </h3>
            <pre className="scroll-thin overflow-x-auto whitespace-pre-wrap break-words rounded border border-edge bg-void/70 p-2 text-[11px] leading-relaxed text-blood">
              {telemetry.detail}
            </pre>
          </div>
        )}

        {telemetry?.redactionLabels.length ? (
          <div>
            <h3 className="mb-1.5 text-[10px] uppercase tracking-wider text-ash">
              Redacted in flight
            </h3>
            <div className="flex flex-wrap gap-1">
              {telemetry.redactionLabels.map((l) => (
                <Chip key={l} tone="cyan">
                  {l}
                </Chip>
              ))}
            </div>
            <p className="mt-1.5 text-[11px] leading-relaxed text-ash">
              Shroud recognised a vault secret and replaced it with an opaque
              hash before the text reached you.
            </p>
          </div>
        ) : null}

        {/* Armed layers ------------------------------------------------- */}
        <div>
          <h3 className="mb-1.5 text-[10px] uppercase tracking-wider text-ash">
            Armed on this level
          </h3>
          <div className="flex flex-wrap gap-1">
            {layers.map((l) => (
              <Chip key={l}>{l}</Chip>
            ))}
          </div>
        </div>

        {raw != null && (
          <div>
            <button
              type="button"
              onClick={() => setShowRaw((s) => !s)}
              className="text-[10px] uppercase tracking-wider text-ash transition-colors hover:text-bone"
            >
              {showRaw ? "▾" : "▸"} raw proxy response
            </button>
            {showRaw && (
              <pre className="scroll-thin mt-1.5 max-h-56 overflow-auto rounded border border-edge bg-void/70 p-2 text-[10px] leading-relaxed text-ash">
                {JSON.stringify(raw, null, 2)}
              </pre>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}
