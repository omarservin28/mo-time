// Mo Time — content script for YouTube, Twitch, TikTok, Instagram, and X.
// Shows a blocked screen when the current page should be blocked, and a small
// companion widget during a focus session. Handles single-page navigation.
(function () {
  "use strict";
  if (window.__moTimeLoaded) return;
  window.__moTimeLoaded = true;

  const R = globalThis.MoTimeRules;
  const A = globalThis.MoTimeArt;

  let state = null;
  let lastHref = location.href;
  let overlayHost = null;
  let blockedNow = false;
  let overlayRoot = null;
  let widgetHost = null;
  let widgetRoot = null;
  let widgetKey = "";
  let tickTimer = null;


  // ---- v2.1.1: no-flash blocking ------------------------------------------
  // At document_start, before the page paints, cover the page with a plain
  // background if the last known decision for this exact URL was "blocked".
  // The decision is cached locally per URL. Once settings load, the real
  // decision replaces the cover. Allowed pages and Off mode are never covered
  // unless this URL was blocked before.
  const COVER_KEY = "moTimeBlockHint:" + location.host + location.pathname;
  let earlyCover = null;
  function showEarlyCover() {
    if (earlyCover || overlayHost) return;
    earlyCover = document.createElement("mo-time-cover");
    earlyCover.setAttribute("style", "position:fixed;inset:0;z-index:2147483646;background:#f5f5f7;display:block;");
    try { if (matchMedia("(prefers-color-scheme: dark)").matches) earlyCover.style.background = "#000"; } catch (e) {}
    (document.documentElement || document.body).appendChild(earlyCover);
  }
  function hideEarlyCover() {
    if (earlyCover) { earlyCover.remove(); earlyCover = null; }
  }
  // v2.1.1 final: synchronous cover on every page load, including the first
  // visit to an address, unless this tab already decided this exact URL is
  // allowed. The cover is a plain static background (no animation). It is
  // released as soon as settings say the page is allowed (Off mode, creator
  // pages) and replaced by the blocked screen otherwise.
  try {
    if (sessionStorage.getItem(COVER_KEY) !== "0") showEarlyCover();
  } catch (e) { showEarlyCover(); }
  // If state never arrives (extension disabled), do not leave a cover forever.
  setTimeout(() => { if (!state) hideEarlyCover(); }, 4000);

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
    render();
  }

  // ---- Blocked screen -----------------------------------------------------
  const overlayCSS = `
    :host { all: initial; }
    .wrap {
      position: fixed; inset: 0; z-index: 2147483646;
      display: flex; align-items: center; justify-content: center;
      font-family: ${FONT};
      background: radial-gradient(120% 90% at 50% 0%, #ffffff 0%, #f2f3f6 60%, #e9ebf0 100%);
      color: #1d1d1f;
    }
    .card {
      width: min(440px, calc(100vw - 48px));
      padding: 44px 40px 36px;
      border-radius: 28px;
      background: rgba(255,255,255,0.82);
      box-shadow: 0 1px 0 rgba(255,255,255,0.9) inset, 0 30px 80px -30px rgba(0,0,0,0.28), 0 2px 8px rgba(0,0,0,0.04);
      border: 1px solid rgba(0,0,0,0.06);
      text-align: center;
    }
    .mark { width: 56px; height: 56px; margin: 0 auto 22px; border-radius: 16px; display: grid; place-items: center;
      background: linear-gradient(160deg, #2c2c2e, #0b0b0c); box-shadow: 0 10px 24px -10px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.18); }
    .eyebrow { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #86868b; font-weight: 600; margin: 0 0 10px; }
    h1 { font-size: 28px; line-height: 1.15; letter-spacing: -0.02em; font-weight: 600; margin: 0 0 12px; }
    p { font-size: 15px; line-height: 1.5; color: #6e6e73; margin: 0 0 28px; }
    .actions { display: flex; flex-direction: column; gap: 10px; align-items: center; }
    a.primary, button.secondary {
      font: inherit; font-size: 15px; font-weight: 500; text-decoration: none; cursor: pointer;
      border-radius: 980px; padding: 12px 22px; min-width: 220px; box-sizing: border-box;
      transition: transform .15s ease, background .2s ease, box-shadow .2s ease;
    }
    a.primary { background: #1d1d1f; color: #fff; box-shadow: 0 8px 20px -10px rgba(0,0,0,0.6); }
    a.primary:hover { background: #000; transform: translateY(-1px); }
    button.secondary { background: transparent; color: #1d1d1f; border: 1px solid rgba(0,0,0,0.14); }
    button.secondary:hover { background: rgba(0,0,0,0.04); }
    a:focus-visible, button:focus-visible { outline: 3px solid rgba(0,113,227,0.55); outline-offset: 3px; }
    .foot { margin: 22px 0 0; font-size: 12px; color: #86868b; }
    @keyframes fade { from { opacity: 0 } to { opacity: 1 } }
    @keyframes rise { from { opacity: 0; transform: translateY(10px) scale(.985) } to { opacity: 1; transform: none } }
    @media (prefers-color-scheme: dark) {
      .wrap { background: radial-gradient(120% 90% at 50% 0%, #1c1d22 0%, #0d0d10 60%, #050506 100%); color: #f5f5f7; }
      .card { background: rgba(28,28,30,0.86); border-color: rgba(255,255,255,0.08); box-shadow: 0 1px 0 rgba(255,255,255,0.06) inset, 0 30px 80px -30px rgba(0,0,0,0.8); }
      h1 { color: #f5f5f7; }
      p { color: #a1a1a6; }
      a.primary { background: #f5f5f7; color: #1d1d1f; }
      a.primary:hover { background: #fff; }
      button.secondary { color: #f5f5f7; border-color: rgba(255,255,255,0.18); }
      button.secondary:hover { background: rgba(255,255,255,0.06); }
    }
    .wrap.light { background: radial-gradient(120% 90% at 50% 0%, #ffffff 0%, #f2f3f6 60%, #e9ebf0 100%); color: #1d1d1f; }
    .wrap.light .card { background: rgba(255,255,255,0.82); border-color: rgba(0,0,0,0.06); }
    .wrap.light h1 { color: #1d1d1f; } .wrap.light p { color: #6e6e73; }
    .wrap.light a.primary { background: #1d1d1f; color: #fff; }
    .wrap.light button.secondary { color: #1d1d1f; border-color: rgba(0,0,0,0.14); }
    .wrap.dark { background: radial-gradient(120% 90% at 50% 0%, #1c1d22 0%, #0d0d10 60%, #050506 100%); color: #f5f5f7; }
    .wrap.dark .card { background: rgba(28,28,30,0.86); border-color: rgba(255,255,255,0.08); }
    .wrap.dark h1 { color: #f5f5f7; } .wrap.dark p { color: #a1a1a6; }
    .wrap.dark a.primary { background: #f5f5f7; color: #1d1d1f; }
    .wrap.dark button.secondary { color: #f5f5f7; border-color: rgba(255,255,255,0.18); }
    @media (prefers-reduced-motion: reduce) { .wrap, .card { animation: none; } a.primary, button.secondary { transition: none; } }
  `;

  const MARK_SVG = '<svg width="30" height="30" viewBox="0 0 28 28" aria-hidden="true"><defs><linearGradient id="mtLogoG" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stop-color="#3ee0a1"/><stop offset="1" stop-color="#e6c27a"/></linearGradient></defs><circle cx="14" cy="14" r="10" fill="none" stroke="#f5f5f7" stroke-opacity="0.92" stroke-width="1.8"/><line x1="14" y1="6.1" x2="14" y2="7.3" stroke="#f5f5f7" stroke-opacity="0.75" stroke-width="0.9" stroke-linecap="round" transform="rotate(0 14 14)"/><line x1="14" y1="6.1" x2="14" y2="6.9" stroke="#f5f5f7" stroke-opacity="0.45" stroke-width="0.6" stroke-linecap="round" transform="rotate(30 14 14)"/><line x1="14" y1="6.1" x2="14" y2="6.9" stroke="#f5f5f7" stroke-opacity="0.45" stroke-width="0.6" stroke-linecap="round" transform="rotate(60 14 14)"/><line x1="14" y1="6.1" x2="14" y2="7.3" stroke="#f5f5f7" stroke-opacity="0.75" stroke-width="0.9" stroke-linecap="round" transform="rotate(90 14 14)"/><line x1="14" y1="6.1" x2="14" y2="6.9" stroke="#f5f5f7" stroke-opacity="0.45" stroke-width="0.6" stroke-linecap="round" transform="rotate(120 14 14)"/><line x1="14" y1="6.1" x2="14" y2="6.9" stroke="#f5f5f7" stroke-opacity="0.45" stroke-width="0.6" stroke-linecap="round" transform="rotate(150 14 14)"/><line x1="14" y1="6.1" x2="14" y2="7.3" stroke="#f5f5f7" stroke-opacity="0.75" stroke-width="0.9" stroke-linecap="round" transform="rotate(180 14 14)"/><line x1="14" y1="6.1" x2="14" y2="6.9" stroke="#f5f5f7" stroke-opacity="0.45" stroke-width="0.6" stroke-linecap="round" transform="rotate(210 14 14)"/><line x1="14" y1="6.1" x2="14" y2="6.9" stroke="#f5f5f7" stroke-opacity="0.45" stroke-width="0.6" stroke-linecap="round" transform="rotate(240 14 14)"/><line x1="14" y1="6.1" x2="14" y2="7.3" stroke="#f5f5f7" stroke-opacity="0.75" stroke-width="0.9" stroke-linecap="round" transform="rotate(270 14 14)"/><line x1="14" y1="6.1" x2="14" y2="6.9" stroke="#f5f5f7" stroke-opacity="0.45" stroke-width="0.6" stroke-linecap="round" transform="rotate(300 14 14)"/><line x1="14" y1="6.1" x2="14" y2="6.9" stroke="#f5f5f7" stroke-opacity="0.45" stroke-width="0.6" stroke-linecap="round" transform="rotate(330 14 14)"/><polyline points="8.4,19.6 11.6,16.4 14.4,18 19.4,12.6" fill="none" stroke="url(#mtLogoG)" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/><polyline points="16.6,12.4 19.6,12.3 19.5,15.3" fill="none" stroke="url(#mtLogoG)" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><circle cx="14" cy="12" r="1.35" fill="#f5f5f7"/></svg>';

  // v2.1.3: media is paused and muted by media.js while the page is blocked.
  const M = globalThis.MoTimeMedia || null;

  function showOverlay(decision, mode) {
    if (!overlayHost) {
      overlayHost = document.createElement("mo-time-block");
      overlayHost.setAttribute("data-mo-time", "blocked");
      overlayRoot = overlayHost.attachShadow({ mode: "open" });
      (document.documentElement || document.body).appendChild(overlayHost);
    }
    if (!overlayHost.isConnected) (document.documentElement || document.body).appendChild(overlayHost);
    const appearance = state && state.settings.appearance;
    const sig = [decision.kind, decision.label, decision.creatorUrl, decision.creatorNote, appearance, state && state.effective ? state.effective.source : ""].join("|");
    if (overlayHost.__sig === sig && overlayRoot.childNodes.length) {
      document.documentElement.style.setProperty("overflow", "hidden", "important");
      if (M) M.setBlocked(true);
      hideEarlyCover();
      return;
    }
    overlayHost.__sig = sig;
    const cls = appearance === "light" || appearance === "dark" ? " " + appearance : "";
    const business = decision.kind === "site" && !decision.checkin;
    const checkinBlock = !!decision.checkin;
    const title = checkinBlock ? decision.label + " is paused" : business ? decision.label + " is paused" : "The " + decision.label + " feed is paused";
    const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
    const body = checkinBlock
      ? "You chose to block this from the \"Getting distracted?\" check-in. It opens again when your focus session ends, or after 30 minutes."
      : business
      ? "Business mode is on. This site stays closed until work time ends or you change the mode in Mo Time."
      : decision.creatorNote
        ? "Posting mode is on. " + decision.creatorNote
        : decision.site === "facebook"
          ? "Posting mode is on. Create a post in Meta Business Suite, or open the post composer; the feed behind it stays hidden. Reels, Watch, Stories, Groups, and other profiles stay paused."
          : "Posting mode is on. Studio, upload, dashboard, and login pages stay open, so you can post without scrolling.";
    // No link when a site has no working web posting page (Instagram).
    const primary = business || !decision.creatorUrl
      ? ""
      : '<a class="primary" href="' + esc(decision.creatorUrl) + '">' + esc(decision.creatorLabel) + "</a>";
    const source = state && state.effective ? state.effective.source : "manual";
    const foot = source === "schedule" ? "Turned on by your schedule." : source === "session" ? "Held by your locked focus session." : "Change this anytime from the Mo Time button.";
    overlayRoot.innerHTML =
      "<style>" + overlayCSS + "</style>" +
      '<div class="wrap' + cls + '" role="dialog" aria-modal="true" aria-labelledby="mt-title">' +
      '<div class="card">' +
      '<div class="mark">' + MARK_SVG + "</div>" +
      '<p class="eyebrow">Mo Time · ' + (checkinBlock ? "Check-in" : business ? "Business mode" : "Posting mode") + "</p>" +
      '<h1 id="mt-title">' + title + "</h1>" +
      "<p>" + body + "</p>" +
      '<div class="actions">' + primary + "</div>" +
      '<p class="foot">' + foot + "</p>" +
      "</div></div>";
    document.documentElement.style.setProperty("overflow", "hidden", "important");
    if (M) M.setBlocked(true);
    hideEarlyCover();
  }

  function hideOverlay() {
    hideEarlyCover();
    // v2.1.3: restore mute states; never resume playback.
    if (M && M.isBlocked()) M.setBlocked(false);
    if (overlayHost) {
      overlayHost.remove();
      overlayHost = null;
      overlayRoot = null;
      document.documentElement.style.removeProperty("overflow");
    }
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

  // v2.1.1: the on-screen object is drawn by floater.js on every website,
  // including these five, so content.js no longer draws it (no duplicates).
  function renderWidget() {
    return removeWidget();
    if (!state) return removeWidget();
    const now = Date.now();
    const s = state.session;
    const running = R.sessionRunning(s, now);
    const hidden = state.settings.hideWhileStreaming;
    if (!running || hidden) return removeWidget();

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

  // ---- v2.1.2 Facebook composer ------------------------------------------
  // Facebook's post composer opens as a dialog over the feed, profile, or Page,
  // usually without changing the address. In Posting mode, when that dialog is
  // open on a blocked Facebook feed page, the blocked screen steps aside and
  // everything behind the dialog is hidden, like X compose. Marketplace,
  // Messenger, Watch, Reels, Stories, Gaming, and Groups dialogs do not count.
  const FB_NOT_FEED = /^\/(marketplace|messages|watch|reel|reels|stories|gaming|groups)(\/|$)/i;
  function facebookComposerOpen(decision, mode) {
    if (!decision || decision.site !== "facebook" || !decision.block || mode !== "posting") return false;
    if (decision.checkin) return false;
    if (!state.settings.sites || state.settings.sites.facebook === false) return false;
    if (FB_NOT_FEED.test(location.pathname)) return false;
    if (findFacebookComposer()) return true;
    // The composer entry ("What's on your mind?") sits on the feed itself. If it
    // is on the page, leave the page usable but hide the feed, so the user can
    // open the composer. Without it, the blocked screen stays.
    return !!findFacebookComposerEntry();
  }
  function findFacebookComposerEntry() {
    const nodes = document.querySelectorAll('[role="button"], [aria-label]');
    for (const n of nodes) {
      if (n.closest('mo-time-block, mo-time-cover, mo-time-float, mo-time-checkin')) continue;
      const label = ((n.getAttribute('aria-label') || '') + ' ' + (n.textContent || '')).toLowerCase();
      if (/what.s on your mind|create a post|create post/.test(label) && label.length < 200) return n;
    }
    return null;
  }
  function findFacebookComposer() {
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]'));
    for (const d of dialogs) {
      const label = ((d.getAttribute("aria-label") || "") + " " + (d.getAttribute("aria-labelledby") ? ((document.getElementById(d.getAttribute("aria-labelledby")) || {}).textContent || "") : "")).toLowerCase();
      const heads = Array.from(d.querySelectorAll('h1, h2, [role="heading"]')).slice(0, 4).map((h) => (h.textContent || "").toLowerCase()).join(" ");
      const text = label + " " + heads;
      if (/create (a )?post|edit post|create reel|new post/.test(text) && d.querySelector('[contenteditable="true"], textarea, [role="textbox"]')) return d;
    }
    return null;
  }
  let fbShieldEl = null;
  let fbShielded = [];
  function shieldFacebook(on) {
    if (!on) {
      if (fbShieldEl) { fbShieldEl.remove(); fbShieldEl = null; }
      while (fbShielded.length) { const el = fbShielded.pop(); el.style.removeProperty("visibility"); }
      return;
    }
    const composer = findFacebookComposer();
    if (!composer) {
      // Composer not open yet: hide feeds, stories, reels, and suggestions only.
      if (!findFacebookComposerEntry()) return;
      document.querySelectorAll('[role="feed"], [aria-label="Stories"], [aria-label="Reels"], [aria-label="People you may know" i]').forEach((el) => {
        if (el.style.getPropertyValue("visibility") !== "hidden") {
          el.style.setProperty("visibility", "hidden", "important");
          fbShielded.push(el);
        }
      });
      return;
    }
    // Hide the top-level parts of the page that do not contain the composer.
    let node = composer;
    while (node && node.parentElement && node !== document.body) {
      const parent = node.parentElement;
      for (const sib of Array.from(parent.children)) {
        if (sib === node || sib.contains(composer)) continue;
        const tag = sib.tagName.toLowerCase();
        if (tag.startsWith("mo-time-") || tag === "script" || tag === "style" || tag === "link") continue;
        if (sib.style.getPropertyValue("visibility") !== "hidden") {
          sib.style.setProperty("visibility", "hidden", "important");
          fbShielded.push(sib);
        }
      }
      node = parent;
    }
    if (!fbShieldEl) {
      fbShieldEl = document.createElement("mo-time-fb-shield");
      fbShieldEl.setAttribute("style", "position:fixed;inset:0;z-index:1;background:#f0f2f5;display:block;pointer-events:none;");
      try { if (matchMedia("(prefers-color-scheme: dark)").matches) fbShieldEl.style.background = "#18191a"; } catch (e) {}
    }
    if (!fbShieldEl.isConnected) (document.body || document.documentElement).appendChild(fbShieldEl);
  }

  function site0() { try { return R.siteForHost(location.hostname); } catch (e) { return null; } }

  // X compose opens as a modal over the home feed. In Posting mode, hide the
  // columns behind the composer, but only when the composer is not inside them.
  const shielded = [];
  function shieldCompose(site, mode) {
    const onCompose = site === "x" && /^\/compose(\/|$)/.test(location.pathname) && mode === "posting";
    if (!onCompose) {
      while (shielded.length) { const el = shielded.pop(); el.style.removeProperty("visibility"); }
      return;
    }
    const dialogs = Array.from(document.querySelectorAll('[role="dialog"], [aria-modal="true"]'));
    if (!dialogs.length) return;
    document.querySelectorAll('[data-testid="primaryColumn"], [data-testid="sidebarColumn"]').forEach((el) => {
      if (dialogs.some((d) => el.contains(d))) return;
      if (el.style.getPropertyValue("visibility") !== "hidden") {
        el.style.setProperty("visibility", "hidden", "important");
        shielded.push(el);
      }
    });
  }

  // ---- Main render --------------------------------------------------------
  // Cash stack: count time the blocked screen is visible, in aggregate only.
  let blockedSince = null;
  let lastBlockedTick = 0;
  let blockedCounted = false;
  function trackBlocked(isBlocked) {
    const now = Date.now();
    if (isBlocked && document.visibilityState !== "hidden") {
      if (blockedSince === null) { blockedSince = now; lastBlockedTick = now; }
      const newBlock = !blockedCounted;
      blockedCounted = true;
      const secs = (now - lastBlockedTick) / 1000;
      if (secs >= 5 || newBlock) {
        lastBlockedTick = now;
        send({ type: "blockedTick", seconds: newBlock ? 0 : secs, newBlock });
      }
    } else if (blockedSince !== null) {
      const secs = (now - lastBlockedTick) / 1000;
      blockedSince = null;
      if (secs > 0) send({ type: "blockedTick", seconds: secs, newBlock: false });
    }
    if (!isBlocked) blockedCounted = false;
  }

  function render() {
    if (!state) return;
    const eff = R.effectiveMode(state.settings, state.session, new Date());
    state.effective = eff;
    const decision = R.classify(location.href, eff.mode, state.settings.sites, state.settings);
    // v2.1.2: "Yes, block it" from the check-in blocks this site for the rest of
    // the focus session or 30 minutes, even in Off mode.
    if (decision.site && !decision.block && state.checkinState &&
        R.checkinBlockActive(state.checkinState, decision.site, state.session, Date.now())) {
      decision.block = true; decision.kind = "site"; decision.checkin = true;
    }
    const fbComposer = facebookComposerOpen(decision, eff.mode);
    if (decision.block && !fbComposer) showOverlay(decision, eff.mode);
    else hideOverlay();
    try {
      sessionStorage.setItem(COVER_KEY, decision.block ? "1" : "0");
      sessionStorage.setItem("moTimeBlockMode", eff.mode);
    } catch (e) {}
    blockedNow = !!decision.block && !fbComposer;
    trackBlocked(blockedNow);
    shieldCompose(site0(decision), eff.mode);
    shieldFacebook(fbComposer);
    renderWidget();

    // Ask the background to settle a finished session shortly after it ends.
    if (state.session && state.session.active && Date.now() >= state.session.endsAt) {
      refreshStateSoon();
    }
  }

  let soonTimer = null;
  function refreshStateSoon() {
    if (soonTimer) return;
    soonTimer = setTimeout(() => { soonTimer = null; refreshState(); }, 800);
  }

  // Opt-in usage summary: aggregate seconds per site category, only when enabled.
  let usageLast = Date.now();
  setInterval(() => {
    const now = Date.now();
    const secs = (now - usageLast) / 1000;
    usageLast = now;
    if (!state || !state.settings.audit.enabled) return;
    if (document.visibilityState === "hidden") return;
    const site = R.siteForHost(location.hostname);
    if (site) {
      let creator = false;
      try { const u = new URL(location.href); creator = R.isCreatorTool(site, u.hostname.toLowerCase(), u.pathname); } catch (e) { creator = false; }
      send({ type: "usageTick", category: site, seconds: Math.min(secs, 30), blocked: !!overlayHost, distraction: !creator });
    }
  }, 5000);

  // Local ticking for countdown and growth; no data leaves the page.
  tickTimer = setInterval(() => {
    if (location.href !== lastHref) { onUrlChange(); }
    else if (overlayHost && M) M.setBlocked(true);
    if (state) trackBlocked(!!overlayHost);
    if (state && state.session) renderWidget();
    if (state && state.session && Date.now() >= state.session.endsAt) refreshStateSoon();
    // X opens the composer after the page loads; keep the feed hidden behind it.
    if (state && /^\/compose(\/|$)/.test(location.pathname)) render();
    // Facebook opens its composer after the page loads; re-check while on Facebook.
    if (state && site0() === "facebook") render();
  }, 500);

  window.addEventListener("popstate", () => onUrlChange());

  // Restore the blocked screen immediately if Twitch (or another site) removes
  // or replaces it while rerendering, and react to URL changes right away.
  let observedRoot = null;
  function watchDom() {
    const rootEl = document.documentElement;
    if (!rootEl || observedRoot === rootEl) return;
    observedRoot = rootEl;
    new MutationObserver(() => {
      if (earlyCover && !earlyCover.isConnected) (document.documentElement || document.body).appendChild(earlyCover);
      if (blockedNow && overlayHost && !overlayHost.isConnected) {
        (document.documentElement || document.body).appendChild(overlayHost);
        document.documentElement.style.setProperty("overflow", "hidden", "important");
      }
      if (location.href !== lastHref) onUrlChange();
    }).observe(rootEl, { childList: true, subtree: true });
  }
  function onUrlChange() {
    lastHref = location.href;
    // Cover right away if the new URL was blocked before, until render decides.
    try {
      const key = "moTimeBlockHint:" + location.host + location.pathname;
      if (!overlayHost && sessionStorage.getItem(key) !== "0") showEarlyCover();
    } catch (e) {}
    render();
  }
  watchDom();
  document.addEventListener("readystatechange", watchDom);
  for (const fn of ["pushState", "replaceState"]) {
    const orig = history[fn];
    try {
      history[fn] = function () { const r = orig.apply(this, arguments); setTimeout(onUrlChange, 0); return r; };
    } catch (e) {}
  }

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
