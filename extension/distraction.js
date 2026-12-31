// Mo Time — optional distraction sites (Reddit, Discord web, Facebook, Snapchat web,
// news, sports, shopping, streaming, games). Registered only for categories the user
// turns on and grants. Shows the paused screen in Posting or Business mode.
// Optionally counts visible time for the opt-in usage summary and daily caps.
// Stores aggregate seconds per category only: no page content, no URLs, no history.
(function () {
  "use strict";
  if (window.__moTimeDistractionLoaded || window.__moTimeLoaded) return;
  window.__moTimeDistractionLoaded = true;
  const R = globalThis.MoTimeRules;
  if (!R) return;
  const id = R.distractionForHost(location.hostname);
  if (!id) return;

  let state = null;
  let host = null;
  let root = null;
  let lastTick = Date.now();
  let counted = false;

  function send(msg) {
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage(msg, (res) => {
          if (chrome.runtime.lastError) return resolve(null);
          resolve(res);
        });
      } catch (e) { resolve(null); }
    });
  }

  const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", "Helvetica Neue", "Segoe UI", system-ui, sans-serif';
  const css = `
    :host { all: initial; }
    .wrap { position: fixed; inset: 0; z-index: 2147483646; display: flex; align-items: center; justify-content: center;
      font-family: ${FONT}; background: rgba(245,245,247,0.78); -webkit-backdrop-filter: saturate(180%) blur(28px); backdrop-filter: saturate(180%) blur(28px); color: #1d1d1f; }
    .card { width: min(440px, calc(100vw - 48px)); padding: 44px 40px 36px; border-radius: 28px; background: rgba(255,255,255,0.86);
      border: 1px solid rgba(0,0,0,0.06); text-align: center; box-shadow: 0 30px 80px -30px rgba(0,0,0,0.28); }
    .eyebrow { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #86868b; font-weight: 600; margin: 0 0 10px; }
    h1 { font-size: 28px; line-height: 1.15; letter-spacing: -0.02em; font-weight: 600; margin: 0 0 12px; }
    p { font-size: 15px; line-height: 1.5; color: #6e6e73; margin: 0; }
    @media (prefers-color-scheme: dark) {
      .wrap { background: rgba(0,0,0,0.66); color: #f5f5f7; }
      .card { background: rgba(28,28,30,0.88); border-color: rgba(255,255,255,0.08); }
      p { color: #a1a1a6; }
    }
  `;

  let ownHeld = false;
  function show(label, reason) {
    if (!host) {
      host = document.createElement("mo-time-block");
      host.setAttribute("data-mo-time", "blocked");
      root = host.attachShadow({ mode: "open" });
      (document.documentElement || document.body).appendChild(host);
    }
    root.innerHTML = "<style>" + css + "</style><div class=\"wrap\" role=\"dialog\" aria-modal=\"true\"><div class=\"card\"><p class=\"eyebrow\">Mo Time</p><h1>" +
      label + " is paused</h1><p>" + reason + "</p></div></div>";
    document.documentElement.style.setProperty("overflow", "hidden", "important");
    if (globalThis.MoTimeMedia) { ownHeld = true; globalThis.MoTimeMedia.setBlocked(true); } // v2.1.3
  }

  function hide() {
    const M = globalThis.MoTimeMedia;
    if (M && M.isBlocked() && ownHeld) { ownHeld = false; M.setBlocked(false); } // v2.1.3: restore mute, no resume
    if (host) { host.remove(); host = null; root = null; document.documentElement.style.removeProperty("overflow"); }
  }

  function render() {
    if (!state) return hide();
    const eff = R.effectiveMode(state.settings, state.session, new Date());
    const d = R.classifyDistraction(location.href, eff.mode, state.settings);
    const capHit = state.capReached && state.capReached[id];
    const active = eff.mode === "posting" || eff.mode === "business";
    if (d.block) show(d.label, "This distraction is turned on in Mo Time. Change it anytime in Mo Time settings.");
    else if (capHit && active && state.settings.dailyCap.enabled) show(R.DISTRACTIONS[id].label, "Today's time limit for this site is used up. It opens again tomorrow.");
    else hide();
  }

  async function refresh() {
    const res = await send({ type: "getState" });
    state = res && res.ok ? res.state : null;
    render();
  }

  // Aggregate time on this category while the tab is visible. Only sent when the
  // user turned on the usage summary or daily caps.
  setInterval(() => {
    const now = Date.now();
    const secs = (now - lastTick) / 1000;
    lastTick = now;
    if (!state) return;
    const wants = state.settings.audit.enabled || state.settings.dailyCap.enabled;
    if (!wants || document.visibilityState === "hidden") return;
    send({ type: "usageTick", category: id, seconds: Math.min(secs, 30), blocked: !!host });
  }, 5000);

  try {
    chrome.storage.onChanged.addListener((changes, area) => { if (area === "local") refresh(); });
  } catch (e) {}
  refresh();
})();
