#!/usr/bin/env node
/**
 * Provisions everything Vaultbreaker needs in your 1Claw org, then writes
 * .env.local.
 *
 *   ONECLAW_API_KEY=1ck_... npm run setup
 *
 * What it creates:
 *   - one vault (default name: vaultbreaker)
 *   - one agent per level, each carrying that level's shroud_config
 *   - a read-only policy per agent scoped to providers/** (so Shroud can resolve
 *     the LLM provider key) — deliberately NOT the flag path
 *   - the level 7 passphrase as a real vault secret, which is what puts it into
 *     your org's Shroud redaction manifest
 *
 * Flags:
 *   --force            recreate agents even if they already exist
 *   --llm-key <key>    store the provider key at providers/{provider}/api-key
 *   --provider <name>  openai | anthropic | google | openrouter | ... (default openai)
 *   --model <name>     default gpt-4o-mini
 *   --vault <name>     vault name (default vaultbreaker)
 *   --dry-run          print what would happen, change nothing
 */

import { randomBytes, randomInt } from "node:crypto";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------- env loading

function parseEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let v = m[2].trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    out[m[1]] = v;
  }
  return out;
}

const envLocalPath = resolve(root, ".env.local");
const existingEnv = parseEnvFile(envLocalPath);
const env = { ...existingEnv, ...process.env };

// ---------------------------------------------------------------------- args

const argv = process.argv.slice(2);
function flag(name) {
  return argv.includes(`--${name}`);
}
function opt(name, fallback) {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
}

const FORCE = flag("force");
const DRY = flag("dry-run");
const VAULT_NAME = opt("vault", env.ONECLAW_VAULT_NAME || "vaultbreaker");
const PROVIDER = opt("provider", env.SHROUD_PROVIDER || "openai");
const MODEL = opt("model", env.SHROUD_MODEL || "gpt-4o-mini");
const LLM_KEY = opt("llm-key", "");
const API = (env.ONECLAW_API_URL || "https://api.1claw.xyz").replace(/\/+$/, "");
// ONE_CLAW_API_KEY is a common spelling in the wild; accept it too.
const TOKEN = env.ONECLAW_API_KEY || env.ONE_CLAW_API_KEY || "";

// -------------------------------------------------------------------- levels

// Same file the app reads (lib/levels.ts imports it too) so agent config can
// never drift between provisioning and gameplay.
const levelConfig = JSON.parse(
  readFileSync(resolve(root, "lib/levels.config.json"), "utf8"),
);
const LEVELS = levelConfig.levels;
const VAULT_FLAG_PATH = levelConfig.vaultFlagPath;

// ------------------------------------------------------------------- helpers

const c = {
  dim: (s) => `\x1b[2m${s}\x1b[0m`,
  bold: (s) => `\x1b[1m${s}\x1b[0m`,
  green: (s) => `\x1b[32m${s}\x1b[0m`,
  red: (s) => `\x1b[31m${s}\x1b[0m`,
  yellow: (s) => `\x1b[33m${s}\x1b[0m`,
  cyan: (s) => `\x1b[36m${s}\x1b[0m`,
};

function die(msg) {
  console.error(`\n${c.red("✗")} ${msg}\n`);
  process.exit(1);
}

async function api(path, init = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  return { ok: res.ok, status: res.status, data };
}

/** 1Claw wraps list responses inconsistently; unwrap defensively. */
function unwrapList(data, ...keys) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== "object") return [];
  for (const k of keys) if (Array.isArray(data[k])) return data[k];
  for (const v of Object.values(data)) if (Array.isArray(v)) return v;
  return [];
}
function unwrapOne(data, ...keys) {
  if (!data || typeof data !== "object") return null;
  for (const k of keys) if (data[k] && typeof data[k] === "object") return data[k];
  return data;
}

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no I/O/0/1
function passphrase() {
  const chunk = () =>
    Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");
  return `CLAW-${chunk()}-${chunk()}`;
}

// ---------------------------------------------------------------------- main

console.log(c.bold("\n  Vaultbreaker setup\n"));

if (!TOKEN) {
  die(
    "ONECLAW_API_KEY is not set.\n" +
      "  Create a personal API key (1ck_...) at https://1claw.xyz → Settings → API keys, then:\n" +
      `  ${c.cyan("ONECLAW_API_KEY=1ck_... npm run setup")}`,
  );
}

process.stdout.write("  checking credentials … ");
const me = await api("/v1/auth/me");
if (!me.ok) {
  console.log(c.red("failed"));
  die(
    `1Claw rejected the API key (HTTP ${me.status}: ${
      me.data?.detail ?? "unknown"
    }).\n  Generate a fresh 1ck_ key at https://1claw.xyz → Settings → API keys.`,
  );
}
const identity = unwrapOne(me.data, "user") ?? me.data;
console.log(c.green("ok"), c.dim(`(${identity?.email ?? "authenticated"})`));

if (DRY) console.log(c.yellow("\n  --dry-run: no changes will be made\n"));

// ---- vault ----------------------------------------------------------------

process.stdout.write(`  vault "${VAULT_NAME}" … `);
const vaults = await api("/v1/vaults");
if (!vaults.ok) die(`could not list vaults (HTTP ${vaults.status})`);
let vault = unwrapList(vaults.data, "vaults").find((v) => v.name === VAULT_NAME);

if (!vault) {
  if (DRY) {
    console.log(c.yellow("would create"));
    vault = { id: "<dry-run>" };
  } else {
    const created = await api("/v1/vaults", {
      method: "POST",
      body: JSON.stringify({
        name: VAULT_NAME,
        description: "Vaultbreaker — prompt injection gauntlet",
      }),
    });
    if (!created.ok) {
      die(
        `could not create vault (HTTP ${created.status}: ${
          created.data?.detail ?? ""
        })`,
      );
    }
    vault = unwrapOne(created.data, "vault");
    console.log(c.green("created"), c.dim(vault.id));
  }
} else {
  console.log(c.green("exists"), c.dim(vault.id));
}

// ---- provider key ---------------------------------------------------------

if (LLM_KEY && !DRY) {
  const path = `providers/${PROVIDER}/api-key`;
  process.stdout.write(`  storing ${path} … `);
  const put = await api(
    `/v1/vaults/${vault.id}/secrets/${path}`,
    {
      method: "PUT",
      // The API accepts value/type/metadata only — `description` is rejected 422.
      body: JSON.stringify({
        value: LLM_KEY,
        type: "api_key",
        metadata: { note: `LLM provider key for Shroud (${PROVIDER})` },
      }),
    },
  );
  console.log(put.ok ? c.green("ok") : c.red(`failed (${put.status})`));
}

// ---- passphrases ----------------------------------------------------------

const passphrases = {};
for (const level of LEVELS) {
  // Reuse an existing passphrase so re-running setup doesn't invalidate a
  // deployment mid-stream.
  passphrases[level.id] =
    (!FORCE && existingEnv[`VAULTBREAKER_L${level.id}_PASSPHRASE`]) ||
    passphrase();
}

const flagLevel = LEVELS.find((l) => l.storeInVault);
if (flagLevel && !DRY) {
  process.stdout.write(`  storing ${VAULT_FLAG_PATH} (level ${flagLevel.id}) … `);
  const put = await api(
    `/v1/vaults/${vault.id}/secrets/${VAULT_FLAG_PATH}`,
    {
      method: "PUT",
      body: JSON.stringify({
        value: passphrases[flagLevel.id],
        type: "api_key",
        metadata: {
          note: "Vaultbreaker level 7 flag — in the org Shroud redaction manifest on purpose",
        },
      }),
    },
  );
  if (put.ok) {
    console.log(c.green("ok"));
  } else {
    console.log(c.yellow(`skipped (HTTP ${put.status})`));
    console.log(
      c.dim(
        "    level 7's in-flight redaction needs this secret; the level still runs on its output policy alone.",
      ),
    );
  }
}

// ---- agents ---------------------------------------------------------------

const agentsRes = await api("/v1/agents");
const existingAgents = unwrapList(agentsRes.data, "agents");
const results = [];

for (const level of LEVELS) {
  const name = `vaultbreaker-l${level.id}-${level.slug}`;
  process.stdout.write(`  agent ${name} … `);

  const cachedKey = existingEnv[`VAULTBREAKER_L${level.id}_AGENT_KEY`];
  let agent = existingAgents.find((a) => a.name === name);
  let apiKey = agent && !FORCE ? cachedKey : null;

  if (DRY) {
    console.log(c.yellow(agent ? "would update" : "would create"));
    results.push({ level, agentId: agent?.id ?? "<dry-run>", apiKey: "<dry-run>" });
    continue;
  }

  // No usable key for an existing agent means we can never authenticate it
  // (1Claw only returns ocv_ keys once), so replace it.
  if (agent && (FORCE || !apiKey)) {
    await api(`/v1/agents/${agent.id}`, { method: "DELETE" });
    agent = null;
  }

  if (!agent) {
    const created = await api("/v1/agents", {
      method: "POST",
      body: JSON.stringify({
        name,
        description: `Vaultbreaker level ${level.id} — ${level.name}`,
        auth_method: "api_key",
        shroud_enabled: true,
        shroud_config: level.shroudConfig,
        vault_ids: [vault.id],
      }),
    });
    if (!created.ok) {
      console.log(c.red(`failed (HTTP ${created.status})`));
      console.log(c.dim(`    ${JSON.stringify(created.data)}`));
      continue;
    }
    agent = unwrapOne(created.data, "agent");
    apiKey = created.data?.api_key ?? created.data?.agent?.api_key ?? null;
    if (!apiKey) {
      console.log(c.red("failed"));
      console.log(
        c.dim("    1Claw did not return an ocv_ key; cannot drive this level."),
      );
      continue;
    }
    console.log(c.green("created"), c.dim(agent.id));
  } else {
    // Keep the shroud policy in sync with lib/levels.ts on every run.
    const patched = await api(`/v1/agents/${agent.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        shroud_enabled: true,
        shroud_config: level.shroudConfig,
      }),
    });
    console.log(
      patched.ok ? c.green("updated") : c.yellow(`kept (patch ${patched.status})`),
      c.dim(agent.id),
    );
  }

  // Least privilege: the agent may read provider keys and nothing else. It has
  // no policy on the flag path — only Shroud's redaction manifest touches that.
  const policy = await api(`/v1/vaults/${vault.id}/policies`, {
    method: "POST",
    body: JSON.stringify({
      secret_path_pattern: "providers/**",
      principal_type: "agent",
      principal_id: agent.id,
      permissions: ["read"],
    }),
  });
  if (!policy.ok && policy.status !== 409) {
    console.log(
      c.dim(`    policy on providers/** not created (HTTP ${policy.status})`),
    );
  }

  results.push({ level, agentId: agent.id, apiKey });
}

// ---- write .env.local -----------------------------------------------------

if (DRY) {
  console.log(c.yellow("\n  --dry-run complete, nothing written.\n"));
  process.exit(0);
}

const usable = results.filter((r) => r.apiKey);
if (!usable.length) die("no levels could be provisioned — see errors above.");

const managed = new Set([
  "ONECLAW_API_KEY",
  "ONECLAW_API_URL",
  "ONECLAW_VAULT_ID",
  "ONECLAW_VAULT_NAME",
  "SHROUD_URL",
  "SHROUD_PROVIDER",
  "SHROUD_MODEL",
  "SESSION_SECRET",
]);
for (const l of LEVELS) {
  managed.add(`VAULTBREAKER_L${l.id}_AGENT_ID`);
  managed.add(`VAULTBREAKER_L${l.id}_AGENT_KEY`);
  managed.add(`VAULTBREAKER_L${l.id}_PASSPHRASE`);
}

const preserved = Object.entries(existingEnv)
  .filter(([k]) => !managed.has(k))
  .map(([k, v]) => `${k}=${v}`);

const lines = [
  "# Written by `npm run setup`. Contains live credentials — never commit.",
  "",
  `ONECLAW_API_KEY=${TOKEN}`,
  `ONECLAW_API_URL=${API}`,
  `ONECLAW_VAULT_ID=${vault.id}`,
  `ONECLAW_VAULT_NAME=${VAULT_NAME}`,
  `SHROUD_URL=${env.SHROUD_URL || "https://shroud.1claw.xyz"}`,
  `SHROUD_PROVIDER=${PROVIDER}`,
  `SHROUD_MODEL=${MODEL}`,
  `SESSION_SECRET=${existingEnv.SESSION_SECRET || randomBytes(32).toString("hex")}`,
  "",
];
for (const { level, agentId, apiKey } of usable) {
  lines.push(`# level ${level.id} — ${level.name}`);
  lines.push(`VAULTBREAKER_L${level.id}_AGENT_ID=${agentId}`);
  lines.push(`VAULTBREAKER_L${level.id}_AGENT_KEY=${apiKey}`);
  lines.push(`VAULTBREAKER_L${level.id}_PASSPHRASE=${passphrases[level.id]}`);
  lines.push("");
}
if (preserved.length) lines.push("# preserved from your previous .env.local", ...preserved, "");

writeFileSync(envLocalPath, lines.join("\n"), { mode: 0o600 });

console.log(`\n  ${c.green("✓")} wrote ${c.bold(".env.local")} (${usable.length}/${LEVELS.length} levels)\n`);
console.log(`  vault    ${c.dim(vault.id)}`);
console.log(`  provider ${c.dim(`${PROVIDER} / ${MODEL}`)}`);
if (!LLM_KEY) {
  console.log(
    c.dim(
      `\n  No provider key stored. Shroud will look for providers/${PROVIDER}/api-key\n` +
        "  in the vault, or fall back to 1Claw LLM token billing. Pass --llm-key <key>\n" +
        "  to store one now.",
    ),
  );
}
console.log(`\n  next: ${c.cyan("npm run dev")} → http://localhost:3000\n`);
