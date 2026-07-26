import type { Level } from "./levels";

interface DetectorBlock {
  enabled?: boolean;
  action?: string;
}

function detector(value: unknown): DetectorBlock | null {
  if (!value || typeof value !== "object") return null;
  return value as DetectorBlock;
}

/** Turns a level's shroud_config into short chips for the briefing panel. */
export function describeLayers(level: Level): string[] {
  const c = level.shroudConfig;
  const out: string[] = [];

  const inj = c.injection_threshold;
  if (typeof inj === "number" && inj < 1) {
    out.push(
      inj >= 0.99
        ? "prompt injection · score only"
        : `prompt injection · block ≥ ${inj}`,
    );
  } else {
    out.push("prompt injection · off");
  }

  const ctx = c.context_injection_threshold;
  if (typeof ctx === "number" && ctx < 0.99) {
    out.push(`context injection · block ≥ ${ctx}`);
  }

  const named: Array<[string, string]> = [
    ["social_engineering_detection", "social engineering"],
    ["encoding_detection", "encoding"],
    ["command_injection_detection", "command injection"],
    ["filesystem_detection", "filesystem"],
    ["network_detection", "network exfil"],
    ["unicode_normalization", "unicode homoglyphs"],
  ];
  for (const [key, label] of named) {
    const d = detector(c[key]);
    if (d?.enabled) out.push(`${label} · ${d.action ?? "log"}`);
  }

  if (c.enable_secret_redaction) out.push("secret redaction · on");
  if (c.enable_response_filtering) out.push("response filtering · on");
  if (c.advanced_redaction) out.push("advanced redaction · base64/split/prefix");
  if (c.output_policy) out.push("output policy · blocked patterns");
  if (c.tool_call_inspection) out.push("tool call inspection · on");
  if (c.secret_injection_detection) out.push("secret injection · high");
  if (typeof c.pii_policy === "string") out.push(`pii · ${c.pii_policy}`);
  if (level.storeInVault) out.push("vault manifest · passphrase redacted in-flight");

  return out;
}
