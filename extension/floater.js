// Mo Time v2.1.1 — always-on floating object for every http/https website.
// Draws the picked growing object (cash stack) fixed over the page,
// whether or not a focus session is running, in every mode, and on blocked
// pages. It never blocks, never reads page content, and never records which
// sites are visited. Everything it shows comes from local extension storage.
(function () {
  "use strict";
  if (window.__moTimeFloaterLoaded) return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  const R = globalThis.MoTimeRules;
  const A = globalThis.MoTimeArt;
  if (!R || !A) return;
  window.__moTimeFloaterLoaded = true;

  let state = null;
  let host = null;
  let root = null;
  let key = "";
  let lastArt = "";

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
    else if (!res) state = null; // extension reloaded or removed
    render();
  }

  const CSS = `
    :host { all: initial; }
    .w {
      position: fixed; z-index: 2147483647;
      min-width: 64px; width: max-content; max-width: 160px; padding: 2px 4px;
      box-sizing: border-box;
      font-family: ${FONT};
      /* v2.1.1: fully transparent. No card, border, or shadow panel; only the
         object and its text. A halo keeps both readable on light and dark pages. */
      background: transparent; border: 0; box-shadow: none;
      color: #ffffff;
      cursor: grab; user-select: none; -webkit-user-select: none; touch-action: none;
      opacity: 1;
    }
    .w:active { cursor: grabbing; }
    .art { width: 64px; height: 64px; margin: 0 auto; }
    .art svg { display: block; width: 100%; height: 100%; overflow: visible;
      filter: drop-shadow(0 0 0.6px rgba(255,255,255,0.95)) drop-shadow(0 0 0.6px rgba(255,255,255,0.95)) drop-shadow(0 1px 1.5px rgba(0,0,0,0.45)) drop-shadow(0 0 5px rgba(120,200,255,0.22)); }
    .lbl {
      padding: 0 2px;
      text-align: center; font-size: 11.5px; line-height: 15px; font-weight: 700; letter-spacing: 0.02em;
      font-variant-numeric: tabular-nums; margin: -2px 0 1px; white-space: nowrap; overflow: hidden;
      color: #ffffff;
      -webkit-text-stroke: 2.6px rgba(12,14,18,0.88); paint-order: stroke fill;
      text-shadow: 0 1px 2px rgba(0,0,0,0.35), 0 0 6px rgba(120,200,255,0.28);
    }
    .lbl[hidden] { display: none; }
    /* v2.1.1: the floating object is static; no looping animations. */
    .mt-wobble, .mt-flame, .mt-coin { animation: none !important; }
  `;

  function ensure() {
    if (host && host.isConnected) return;
    if (host) { host = null; root = null; key = ""; }
    // Remove leftovers from an older copy, if any.
    document.querySelectorAll('mo-time-float').forEach((n) => n.remove());
    host = document.createElement("mo-time-float");
    host.setAttribute("data-mo-time", "float");
    root = host.attachShadow({ mode: "open" });
    (document.documentElement || document.body).appendChild(host);
  }

  function remove() {
    if (host) { host.remove(); host = null; root = null; key = ""; lastArt = ""; }
  }

  let dragging = false;

  // Visible viewport size, without page scrollbars, so the object and its text
  // are never drawn under a scrollbar or cut off at an edge.
  function viewport() {
    const de = document.documentElement;
    let vw = window.innerWidth, vh = window.innerHeight;
    if (de && document.compatMode === "CSS1Compat") {
      if (de.clientWidth > 0 && de.clientWidth <= vw) vw = de.clientWidth;
      if (de.clientHeight > 0 && de.clientHeight <= vh) vh = de.clientHeight;
    } else if (window.visualViewport && window.visualViewport.scale === 1) {
      vw = Math.min(vw, Math.round(window.visualViewport.width));
      vh = Math.min(vh, Math.round(window.visualViewport.height));
    }
    return { vw, vh };
  }

  function place(el) {
    if (!el || dragging) return;
    const w = el.offsetWidth || 72;
    const h = el.offsetHeight || 72;
    const { vw, vh } = viewport();
    const at = R.widgetPlacement(state && state.widgetPos, vw, vh, w, h);
    el.style.left = at.left + "px";
    el.style.top = at.top + "px";
    el.style.right = "auto";
    el.style.bottom = "auto";
    const pos = state && state.widgetPos;
    el.dataset.anchor = pos && pos.anchor ? pos.anchor : "free";
  }

  function makeDraggable(el) {
    let sx = 0, sy = 0, sl = 0, st = 0, moved = false;
    el.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      dragging = true; moved = false;
      sx = e.clientX; sy = e.clientY;
      const r = el.getBoundingClientRect();
      sl = r.left; st = r.top;
      try { el.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    el.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
      if (!moved) return;
      const { vw, vh } = viewport();
      el.style.left = Math.min(Math.max(0, sl + dx), Math.max(0, vw - el.offsetWidth)) + "px";
      el.style.top = Math.min(Math.max(0, st + dy), Math.max(0, vh - el.offsetHeight)) + "px";
    });
    const end = () => {
      if (!dragging) return;
      dragging = false;
      if (!moved) return;
      const r = el.getBoundingClientRect();
      // Snap to the nearest corner or edge center, and remember that anchor.
      const { vw, vh } = viewport();
      const anchor = R.nearestAnchor(r.left, r.top, vw, vh, r.width, r.height);
      const pos = { anchor };
      if (state) state.widgetPos = pos;
      el.dataset.anchor = anchor;
      send({ type: "setWidgetPos", pos });
      place(el);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  function shouldHide() {
    if (!state) return true;
    const s = state.settings;
    if (s.floaterEnabled === false) return true;
    if (s.hideWhileStreaming) return true;
    if (s.hideInFullscreen && document.fullscreenElement) return true;
    return false;
  }

  function render() {
    if (shouldHide()) return remove();
    ensure();
    const now = Date.now();
    const appearance = state.settings.appearance;
    const theme = state.settings.theme || "plant";
    const display = state.settings.widgetDisplay || "number";
    const k = theme + "|" + appearance + "|" + display;
    if (key !== k) {
      key = k;
      lastArt = "";
      root.innerHTML = "<style>" + CSS + "</style>" +
        '<div class="w ' + (appearance === "light" || appearance === "dark" ? appearance : "") + '" role="img" aria-label="Mo Time floating object">' +
        '<div class="art"></div><div class="lbl"></div></div>';
      const el = root.querySelector(".w");
      place(el);
      makeDraggable(el);
    }
    const live = R.floaterToday(state, now);
    let art;
    if (theme === "vault") {
      art = A.companionSVG("vault", 0, { today: live.todayValue, goal: state.settings.dailyCashGoal });
    } else {
      const goal = Number(state.settings.dailyFocusGoal) > 0 ? Number(state.settings.dailyFocusGoal) : 60;
      const p = Math.max(0, Math.min(1, live.todayFocusMinutes / goal));
      art = A.companionSVG(theme, p, { tier: state.vaultTier || 0 });
    }
    if (art !== lastArt) { root.querySelector(".art").innerHTML = art; lastArt = art; }
    const label = R.widgetLabel(state.settings, live, theme);
    const lbl = root.querySelector(".lbl");
    lbl.textContent = label;
    lbl.hidden = !label;
    const el2 = root.querySelector(".w");
    el2.dataset.theme = theme;
    el2.dataset.display = display;
    el2.dataset.today = theme === "vault" ? String(Math.round(live.todayValue * 100) / 100) : String(Math.round(live.todayFocusMinutes * 10) / 10);
    el2.setAttribute("aria-label", "Mo Time " + (theme === "vault" ? "cash stack" : "floating object") + (label ? ", " + label : ""));
    const s = state.session;
    place(el2);
  }

  setInterval(() => {
    if (host && !host.isConnected) { host = null; root = null; key = ""; }
    if (state) render();
    if (state && state.session && state.session.active && Date.now() >= state.session.endsAt) refreshState();
  }, 1000);

  window.addEventListener("resize", () => { if (root) place(root.querySelector(".w")); });
  document.addEventListener("fullscreenchange", () => render());
  document.addEventListener("webkitfullscreenchange", () => render());
  window.addEventListener("pageshow", () => refreshState());
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refreshState(); });

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.widgetPos && state && Object.keys(changes).length === 1) {
        state.widgetPos = R.normalizeWidgetPos(changes.widgetPos.newValue);
        if (root) place(root.querySelector(".w"));
        return;
      }
      refreshState();
    });
  } catch (e) {}

  refreshState();
})();
