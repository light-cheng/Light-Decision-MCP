/**
 * Magpie OpenCode v1 Plugin Entrypoint for light-decision-mcp.
 *
 * Host contract guardrails:
 * - Zero external imports (NO @opencode-ai/plugin)
 * - Uses `export default { id, server }` only (no stray top-level exported functions)
 * - Declares ONLY the `tool` hook (NO `auth` or `config` provider hooks)
 * - Never writes ordinary logs to stdout
 */

import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createTools } from "./core/tools.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DAEMON_SCRIPT = path.join(__dirname, "admin", "daemon.mjs");
const DEFAULT_PAGE_SERVICE_PORT = 4396;
let pageServiceSpawned = false;

function resolvePageServicePort(options) {
  const rawPort = Number(options?.servicePort);
  return Number.isInteger(rawPort) && rawPort > 0 && rawPort <= 65535
    ? rawPort
    : DEFAULT_PAGE_SERVICE_PORT;
}

function startEmbeddedPageService(magpieDir, port, log) {
  if (pageServiceSpawned || !magpieDir) return;

  try {
    const child = spawn(process.execPath, [DAEMON_SCRIPT, String(port), magpieDir], {
      detached: true,
      stdio: "ignore",
      windowsHide: true,
      env: {
        ...process.env,
        LIGHT_DECISION_PAGE_PORT: String(port),
        LIGHT_DECISION_MAGPIE_DIR: magpieDir,
      },
    });
    child.unref();
    pageServiceSpawned = true;
    log("info", `[light-decision-mcp] ensured detached page service on 127.0.0.1:${port}`);
  } catch (err) {
    log("warn", `[light-decision-mcp] failed to start page service: ${err?.message || err}`);
  }
}

const plugin = {
  id: "light-decision-mcp",

  /**
   * @param {any} input
   * @param {Record<string, any>} [options]
   */
  async server(input, options) {
    const magpieDir =
      input && typeof input.directory === "string" && input.directory.trim()
        ? input.directory.trim()
        : undefined;

    const log = (level, message) => {
      if (typeof input?.client?.app?.log === "function") {
        try {
          input.client.app.log({ level, message });
        } catch {
          // Best-effort structured logging only
        }
      }
    };

    const pageServicePort = resolvePageServicePort(options);
    const pageServiceEnabled =
      Boolean(magpieDir) &&
      options?.disablePageService !== true &&
      process.env.LIGHT_DECISION_NO_PAGE_SERVICE !== "1";

    const { tools } = createTools({
      pluginOptions: options && typeof options === "object" ? options : {},
      magpieDir,
      useLiveMagpieOptions: Boolean(magpieDir),
      hotReload: true,
      pageServicePort: pageServiceEnabled ? pageServicePort : undefined,
    });

    if (pageServiceEnabled) {
      startEmbeddedPageService(magpieDir, pageServicePort, log);
    }
    log("info", `[light-decision-mcp] registered ${Object.keys(tools).length} decision tools`);

    return { tool: tools };
  },
};

export default plugin;
