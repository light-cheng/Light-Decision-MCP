#!/usr/bin/env node
/**
 * Detached loopback page-service daemon for Magpie's embedded Light Decision page.
 *
 * Why a detached process?
 * Magpie recycles idle `magpie-bun` plugin hosts; running the HTTP page service
 * inside the plugin host causes port 4396 to die after a few minutes, leaving
 * the Magpie plugin tab stuck on "Reconnecting…".
 *
 * Lifecycle guard:
 * - Singleton by port: exits cleanly with code 0 on EADDRINUSE.
 * - Self-exits if Magpie's gateway stops responding or the plugin is removed
 *   from `<magpieDir>/plugins.json` for 3 consecutive 60 s checks.
 */

import fs from "node:fs";
import path from "node:path";
import { resolveMagpieBaseUrl } from "../backends/magpie.mjs";
import { createAdminServer } from "./server.mjs";

const rawPort = Number(process.env.LIGHT_DECISION_PAGE_PORT || process.argv[2] || 4396);
const port = Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535 ? rawPort : 4396;
const magpieDir = (process.env.LIGHT_DECISION_MAGPIE_DIR || process.argv[3] || "").trim() || undefined;

const { server } = createAdminServer({
  magpieDir,
  allowMagpieFrame: true,
});

server.on("error", (err) => {
  if (err && err.code === "EADDRINUSE") {
    // Another daemon instance is already serving this port.
    process.exit(0);
  }
  process.exit(1);
});

server.listen(port, "127.0.0.1");

function isPluginStillConfigured() {
  if (!magpieDir) return true;
  try {
    const raw = fs.readFileSync(path.join(magpieDir, "plugins.json"), "utf8");
    return raw.toLowerCase().includes("light-decision-mcp");
  } catch {
    return false;
  }
}

async function isMagpieGatewayAlive() {
  try {
    const base = resolveMagpieBaseUrl({ magpieDir });
    const res = await fetch(`${base}/v1/models`, {
      signal: AbortSignal.timeout(3000),
    });
    return res.status > 0;
  } catch {
    return false;
  }
}

let consecutiveMisses = 0;
const watchdog = setInterval(async () => {
  const configured = isPluginStillConfigured();
  const alive = configured && (await isMagpieGatewayAlive());
  if (alive) {
    consecutiveMisses = 0;
    return;
  }
  consecutiveMisses += 1;
  if (consecutiveMisses >= 3) {
    clearInterval(watchdog);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 2000).unref();
  }
}, 60_000);
watchdog.unref();
