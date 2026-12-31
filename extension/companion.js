// Mo Time — companion-only script for other websites (optional).
// Registered only after the user turns on "Show companion on other websites"
// and grants the optional permission. It draws the corner companion during a
// focus session and nothing else: it never blocks, never reads page content,
// and never records which sites are visited. It does nothing on the five
// supported sites, where content.js already shows the companion.
(function () {
  "use strict";
  if (window.__moTimeCompanionLoaded || window.__moTimeLoaded) return;

  const R = globalThis.MoTimeRules;
  const A = globalThis.MoTimeArt;
  if (!R || !A) return;
  // Only the site name is checked, to avoid a second companion on the five supported sites.
  if (R.siteForHost(location.hostname)) return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  window.__moTimeCompanionLoaded = true;

  let state = null;
  let widgetHost = null;
  let widgetRoot = null;
  let widgetKey = "";
  let tickTimer = null;

  const FONT = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "SF Pro Display", "Inter", "Helvetica Neue", "Segoe UI", system-ui, sans-serif';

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

  async function refreshState() {
    const res = await send({ type: "getState" });
    if (res && res.ok) state = res.state;
    else if (!res) state = null; // extension was reloaded or removed
    renderWidget();
  }

  // ---- Companion widget (v2.1: super small on-screen object) ---------------
  const widgetCSS = `
    :host { all: initial; }
    .w {
      position: fixed; z-index: 2147483645;
      width: 50px; padding: 2px 2px 2px;
      box-sizing: border-box;
      border-radius: 14px;
      font-family: ${FONT};
      color: #1d1d1f;
      background: rgba(255,255,255,0.80);
      -webkit-backdrop-filter: saturate(180%) blur(18px);
      backdrop-filter: saturate(180%) blur(18px);
      border: 1px solid rgba(0,0,0,0.07);
      box-shadow: 0 1px 0 rgba(255,255,255,0.9) inset, 0 8px 20px -10px rgba(0,0,0,0.35), 0 1px 3px rgba(0,0,0,0.05);
      cursor: grab; user-select: none; -webkit-user-select: none; touch-action: none;
      animation: pop .45s cubic-bezier(.2,.9,.25,1.1) both;
    }
    .w:active { cursor: grabbing; }
    .art { width: 42px; height: 42px; margin: 0 auto; }
    .art svg { display: block; width: 100%; height: 100%; overflow: visible; }
    .lbl { text-align: center; font-size: 9px; line-height: 11px; font-weight: 600; letter-spacing: -0.01em; font-variant-numeric: tabular-nums; margin: -1px 0 1px; white-space: nowrap; overflow: hidden; }
    .lbl[hidden] { display: none; }
    @keyframes pop { from { opacity: 0; transform: translateY(4px) scale(.94) } to { opacity: 1; transform: none } }
    .mt-wobble { animation: wobble 1.6s ease-in-out infinite; }
    @keyframes wobble { 0%,100% { transform: rotate(0) } 25% { transform: rotate(-3deg) } 75% { transform: rotate(3deg) } }
    .mt-flame { animation: flick 1.1s ease-in-out infinite alternate; }
    @keyframes flick { from { transform: scale(var(--s, 1)) } to { transform: scale(var(--s, 1)) translateY(-1px); } }
    .mt-coin { animation: drop 2.4s ease-in infinite; }
    @keyframes drop { 0% { transform: translateY(-4px); opacity: 0 } 20% { opacity: 1 } 70% { transform: translateY(12px); opacity: 1 } 100% { transform: translateY(16px); opacity: 0 } }
    .w.dark { color: #f5f5f7; background: rgba(28,28,30,0.80); border-color: rgba(255,255,255,0.09); box-shadow: 0 1px 0 rgba(255,255,255,0.06) inset, 0 8px 20px -10px rgba(0,0,0,0.8); }
    @media (prefers-color-scheme: dark) {
      .w:not(.light) { color: #f5f5f7; background: rgba(28,28,30,0.80); border-color: rgba(255,255,255,0.09); box-shadow: 0 1px 0 rgba(255,255,255,0.06) inset, 0 8px 20px -10px rgba(0,0,0,0.8); }
    }
    @media (prefers-reduced-motion: reduce) { .w, .mt-wobble, .mt-flame, .mt-coin { animation: none; } }
  `;

  function fmtRemaining(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  function ensureWidget() {
    if (widgetHost) return;
    widgetHost = document.createElement("mo-time-widget");
    widgetHost.setAttribute("data-mo-time", "widget");
    widgetRoot = widgetHost.attachShadow({ mode: "open" });
    (document.documentElement || document.body).appendChild(widgetHost);
  }

  function removeWidget() {
    if (widgetHost) { widgetHost.remove(); widgetHost = null; widgetRoot = null; widgetKey = ""; }
  }

  let draggingWidget = false;

  function placeWidget(el) {
    if (!el || draggingWidget) return;
    const w = el.offsetWidth || 52;
    const h = el.offsetHeight || 52;
    const at = R.widgetPlacement(state && state.widgetPos, window.innerWidth, window.innerHeight, w, h);
    el.style.left = at.left + "px";
    el.style.top = at.top + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
    const pos = state && state.widgetPos;
    el.dataset.anchor = pos && pos.anchor ? pos.anchor : "free";
  }

  function makeDraggable(el) {
    let startX = 0, startY = 0, startLeft = 0, startTop = 0, moved = false;
    el.addEventListener("pointerdown", (e) => {
      draggingWidget = true;
      moved = false;
      startX = e.clientX; startY = e.clientY;
      const r = el.getBoundingClientRect();
      startLeft = r.left; startTop = r.top;
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
    });
    el.addEventListener("pointermove", (e) => {
      if (!draggingWidget) return;
      const dx = e.clientX - startX, dy = e.clientY - startY;
      if (Math.abs(dx) + Math.abs(dy) > 2) moved = true;
      if (!moved) return;
      const left = Math.min(Math.max(0, startLeft + dx), Math.max(0, window.innerWidth - el.offsetWidth));
      const top = Math.min(Math.max(0, startTop + dy), Math.max(0, window.innerHeight - el.offsetHeight));
      el.style.left = left + "px";
      el.style.top = top + "px";
    });
    const end = () => {
      if (!draggingWidget) return;
      draggingWidget = false;
      if (!moved) return;
      const r = el.getBoundingClientRect();
      const pos = { left: Math.round(r.left), top: Math.round(r.top) };
      if (state) state.widgetPos = pos;
      el.dataset.anchor = "free";
      send({ type: "setWidgetPos", pos });
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  function renderWidget() {
    if (!state) return removeWidget();
    const now = Date.now();
    const s = state.session;
    const running = R.sessionRunning(s, now);
    const hidden = state.settings.hideWhileStreaming;
    if (!running || hidden || !state.settings.companionEverywhere) return removeWidget();

    ensureWidget();
    const appearance = state.settings.appearance;
    const theme = state.settings.theme || s.theme; // remembered object choice
    const display = state.settings.widgetDisplay || "number";
    const key = theme + "|" + appearance + "|" + s.startedAt + "|" + display;
    if (widgetKey !== key) {
      widgetKey = key;
      widgetRoot.innerHTML = "<style>" + widgetCSS + "</style>" +
        '<div class="w ' + (appearance === "light" || appearance === "dark" ? appearance : "") + '" role="timer" aria-live="off" aria-label="Mo Time focus session">' +
        '<div class="art"></div><div class="lbl"></div></div>';
      const el = widgetRoot.querySelector(".w");
      placeWidget(el);
      makeDraggable(el);
    }
    const p = R.sessionProgress(s, now);
    const tier = state.vaultTier || 0;
    widgetRoot.querySelector(".art").innerHTML = A.companionSVG(theme, p, theme === "vault" && state.cash ? { value: state.cash.lifetimeValue } : { tier });
    const label = R.widgetLabel(state.settings, state.cash, theme);
    const lbl = widgetRoot.querySelector(".lbl");
    lbl.textContent = label;
    lbl.hidden = !label;
    const el2 = widgetRoot.querySelector(".w");
    el2.dataset.theme = theme;
    el2.dataset.display = state.settings.widgetDisplay || "number";
    el2.setAttribute("aria-label", "Mo Time " + (theme === "vault" ? "cash stack" : "companion") + (label ? ", " + label : ""));
    el2.title = fmtRemaining(s.endsAt - now) + " left in this focus session";
    placeWidget(el2);
  }


  // Local ticking for countdown and growth; no data leaves the page.
  tickTimer = setInterval(() => {
    if (state && state.session) renderWidget();
    if (state && state.session && Date.now() >= state.session.endsAt) refreshState();
  }, 500);

  window.addEventListener("resize", () => { if (widgetRoot) { const el = widgetRoot.querySelector(".w"); if (el) placeWidget(el); } });

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.widgetPos && state && Object.keys(changes).length === 1) {
        state.widgetPos = R.normalizeWidgetPos(changes.widgetPos.newValue);
        if (widgetRoot) { const el = widgetRoot.querySelector(".w"); if (el) placeWidget(el); }
        return;
      }
      refreshState();
    });
  } catch (e) {}

  refreshState();
})();
