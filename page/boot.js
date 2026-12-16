// Loader for Magpie's sandboxed plugin page (CSP connect-src 'none').
// Navigates the frame to the plugin's loopback page service (or magpie.service
// proxy path in magpie web) so live model probing & dropdown selection work
// seamlessly inside Magpie.
(async () => {
  const DEFAULT_PORT = 4396;
  const msgEl = document.getElementById("bootMsg");
  const retryBtn = document.getElementById("bootRetry");

  let port = DEFAULT_PORT;
  let theme = "";
  let lang = "zh";
  let service = "";

  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  try {
    const info = await Promise.race([window.magpie?.ready, wait(1500)]);
    if (info && typeof info === "object") {
      if (typeof info.dark === "boolean") theme = info.dark ? "dark" : "light";
      if (typeof info.lang === "string" && info.lang) lang = info.lang;
    }
  } catch {
    // Use defaults
  }

  try {
    const opts = await Promise.race([window.magpie?.options?.get?.(), wait(1500)]);
    const configured = Number(opts?.servicePort);
    if (Number.isInteger(configured) && configured > 0 && configured <= 65535) {
      port = configured;
    }
  } catch {
    // Use default port
  }

  if (typeof window.magpie?.service === "string" && window.magpie.service) {
    service = window.magpie.service;
  }

  const isZh = /^zh/i.test(lang);
  if (msgEl) {
    msgEl.textContent = isZh
      ? "正在连接本地实时探测与配置服务…"
      : "Connecting to local live model probe service…";
  }
  if (retryBtn) {
    retryBtn.textContent = isZh ? "重试连接" : "Retry";
  }

  const base = service
    ? new URL(service, location.href)
    : new URL(`http://127.0.0.1:${port}/`);
  if (!base.pathname.endsWith("/")) base.pathname += "/";
  if (theme) base.searchParams.set("theme", theme);
  base.searchParams.set("lang", isZh ? "zh" : "en");
  base.searchParams.set("tab", "routing");
  base.searchParams.set("embed", "1");

  let attempt = 0;
  function go() {
    attempt += 1;
    location.replace(base.href);
  }

  if (retryBtn) {
    retryBtn.addEventListener("click", () => {
      retryBtn.hidden = true;
      if (msgEl) {
        msgEl.textContent = isZh ? "正在重新连接…" : "Reconnecting…";
      }
      go();
    });
  }

  go();

  // If the local service is still starting after host recycle, show Retry and auto-retry with backoff.
  setTimeout(() => {
    if (msgEl) {
      msgEl.textContent = isZh
        ? `本地服务 (127.0.0.1:${port}) 正在启动中，请稍候或点击重试。`
        : `Local service (127.0.0.1:${port}) is starting—wait a moment or click Retry.`;
    }
    if (retryBtn) retryBtn.hidden = false;
    setTimeout(() => {
      if (attempt < 4) go();
    }, 3000);
  }, 2500);
})();
