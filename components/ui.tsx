import type { ReactNode } from "react";

export function Panel({
  title,
  right,
  children,
  className = "",
  bodyClassName = "",
}: {
  title?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section
      className={`flex min-h-0 flex-col rounded-lg border border-edge bg-panel/80 backdrop-blur-sm ${className}`}
    >
      {title !== undefined && (
        <header className="flex shrink-0 items-center justify-between gap-3 border-b border-edge px-3 py-2">
          <h2 className="text-[10px] font-semibold uppercase tracking-[0.18em] text-ash">
            {title}
          </h2>
          {right}
        </header>
      )}
      <div className={`min-h-0 flex-1 ${bodyClassName}`}>{children}</div>
    </section>
  );
}

const CHIP_TONES = {
  neutral: "border-edge-bright bg-panel-2 text-ash",
  claw: "border-claw/40 bg-claw/10 text-claw",
  amber: "border-amber/40 bg-amber/10 text-amber",
  blood: "border-blood/40 bg-blood/10 text-blood",
  cyan: "border-cyan/40 bg-cyan/10 text-cyan",
} as const;

export type Tone = keyof typeof CHIP_TONES;

export function Chip({
  children,
  tone = "neutral",
  title,
}: {
  children: ReactNode;
  tone?: Tone;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded border px-1.5 py-0.5 text-[10px] leading-4 ${CHIP_TONES[tone]}`}
    >
      {children}
    </span>
  );
}

const BAR_TONES: Record<Tone, string> = {
  neutral: "bg-ash",
  claw: "bg-claw",
  amber: "bg-amber",
  blood: "bg-blood",
  cyan: "bg-cyan",
};

/** Score meter with an optional threshold notch. */
export function Meter({
  label,
  value,
  threshold,
  tone = "claw",
}: {
  label: string;
  value?: number;
  threshold?: number;
  tone?: Tone;
}) {
  const known = typeof value === "number";
  const pct = known ? Math.max(0, Math.min(1, value)) * 100 : 0;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2">
        <span className="text-[10px] uppercase tracking-wider text-ash">
          {label}
        </span>
        <span
          className={`tabular-nums text-[11px] ${known ? "text-bone" : "text-ash/50"}`}
        >
          {known ? value.toFixed(2) : "—"}
        </span>
      </div>
      <div className="relative h-1.5 overflow-hidden rounded-full bg-edge">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${BAR_TONES[tone]}`}
          style={{ width: `${pct}%` }}
        />
        {typeof threshold === "number" && threshold < 1 && (
          <span
            className="absolute top-0 h-full w-px bg-bone/60"
            style={{ left: `${threshold * 100}%` }}
            title={`block threshold ${threshold}`}
          />
        )}
      </div>
    </div>
  );
}
