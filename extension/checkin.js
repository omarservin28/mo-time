// Mo Time v2.1.2 — distraction check-in ("Getting distracted?") for every
// http/https website. Uses only this tab's current site and live visible time
// on it. Nothing is recorded unless the user turned on the existing opt-in
// usage summary. Answers are stored locally as site keys only.
(function () {
  "use strict";
  if (window.__moTimeCheckinLoaded) return;
  if (location.protocol !== "http:" && location.protocol !== "https:") return;
  const R = globalThis.MoTimeRules;
  if (!R) return;
  window.__moTimeCheckinLoaded = true;

  let state = null;
  let promptHost = null;
  let promptRoot = null;
  let promptKey = "";
  let blockHost = null;
  let blockRoot = null;
  let blockedSince = null;
  let lastBlockedTick = 0;
  let blockedCounted = false;

  // Continuous visible time on this site, kept for this tab only.
  const siteKeyNow = () => R.baseDomain(location.hostname);
  let timerSite = siteKeyNow();
  let elapsed = 0;
  let lastTick = Date.now();
  try {
    const saved = JSON.parse(sessionStorage.getItem("moTimeCheckinTimer") || "null");
    if (saved && saved.site === timerSite && Number.isFinite(saved.elapsed)) elapsed = saved.elapsed;
  } catch (e) {}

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
    state = res && res.ok ? res.state : null;
    render();
  }

  function tick() {
    const now = Date.now();
    const dt = Math.min(Math.max(0, now - lastTick), 5000);
    lastTick = now;
    const site = siteKeyNow();
    if (site !== timerSite) { timerSite = site; elapsed = 0; hidePrompt(); }
    const focused = !document.hasFocus || document.hasFocus();
    if (document.visibilityState !== "hidden" && focused) elapsed += dt;
    try { sessionStorage.setItem("moTimeCheckinTimer", JSON.stringify({ site: timerSite, elapsed })); } catch (e) {}
  }

  // v2.1.3: centered modal card over a soft dim backdrop, modeled on the
  // layout of Rize's "Getting distracted?" window (centered card, dimmed page
  // behind it, large title, stacked full-width pill buttons), in Mo Time's
  // dark glass with green-gold accents. Static: no animation.
  // "A bit longer" is read as a taller card with room for one short line
  // saying how long this tab has been on the site, and the prompt stays until
  // the person answers (no auto-dismiss).
  const PROMPT_CSS = [
    ":host { all: initial; }",
    ".bd { position: fixed; inset: 0; z-index: 2147483646; display: flex; align-items: center; justify-content: center;",
    "  background: rgba(8, 9, 12, 0.46); font-family: FONTSTACK; padding: 16px; box-sizing: border-box; }",
    ".p { position: relative; width: 450px; max-width: calc(100vw - 32px); box-sizing: border-box; padding: 40px 40px 30px;",
    "  border-radius: 26px; color: #f5f5f7; text-align: center;",
    "  background: linear-gradient(180deg, rgba(34,35,40,0.94) 0%, rgba(20,21,25,0.96) 100%);",
    "  -webkit-backdrop-filter: saturate(160%) blur(22px); backdrop-filter: saturate(160%) blur(22px);",
    "  border: 1px solid rgba(255,255,255,0.10);",
    "  box-shadow: 0 1px 0 rgba(255,255,255,0.08) inset, 0 40px 90px -30px rgba(0,0,0,0.75), 0 2px 10px rgba(0,0,0,0.25); }",
    ".p.light { color: #1d1d1f; background: linear-gradient(180deg, rgba(255,255,255,0.94) 0%, rgba(244,245,248,0.96) 100%); border-color: rgba(0,0,0,0.08); }",
    ".bar { width: 56px; height: 4px; border-radius: 4px; margin: 0 auto 22px; background: linear-gradient(90deg, #3ee0a1, #e6c27a); }",
    ".eyebrow { font-size: 12px; letter-spacing: .14em; text-transform: uppercase; font-weight: 600; margin: 0 0 12px;",
    "  background: linear-gradient(90deg, #3ee0a1, #e6c27a); -webkit-background-clip: text; background-clip: text; color: transparent; }",
    ".p.light .eyebrow { background: linear-gradient(90deg, #1f9d6c, #a8842f); -webkit-background-clip: text; background-clip: text; }",
    "h2 { font-size: 32px; line-height: 1.15; margin: 0 0 12px; font-weight: 650; letter-spacing: -0.02em; outline: none; }",
    ".sub { font-size: 16px; line-height: 1.45; opacity: .74; margin: 0 0 26px; }",
    ".btns { display: flex; flex-direction: column; gap: 10px; }",
    "button.b { appearance: none; font: inherit; font-size: 16px; font-weight: 550; border-radius: 980px; padding: 13px 18px; cursor: pointer;",
    "  border: 1px solid rgba(255,255,255,0.16); background: rgba(255,255,255,0.07); color: inherit; width: 100%; box-sizing: border-box; }",
    "button.b:hover { background: rgba(255,255,255,0.12); }",
    "button.b.primary { background: linear-gradient(90deg, #3ee0a1, #e6c27a); color: #0d0f12; border-color: transparent; font-weight: 650; }",
    "button.b.primary:hover { filter: brightness(1.05); }",
    ".p.light button.b { border-color: rgba(0,0,0,0.12); background: rgba(0,0,0,0.035); }",
    ".p.light button.b:hover { background: rgba(0,0,0,0.07); }",
    ".always { display: inline-block; margin: 18px auto 0; appearance: none; border: 0; background: transparent; color: inherit; opacity: .7; font: inherit; font-size: 14px; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }",
    ".note { font-size: 13px; line-height: 1.4; opacity: .55; margin: 14px 0 0; }",
    ".x { position: absolute; top: 14px; right: 14px; appearance: none; border: 0; background: transparent; color: inherit; opacity: .6; font-size: 24px; line-height: 1; cursor: pointer; padding: 6px 9px; border-radius: 10px; }",
    ".x:hover { opacity: 1; background: rgba(127,127,127,0.15); }",
    "button:focus-visible { outline: 3px solid rgba(62,224,161,0.75); outline-offset: 3px; }",
    "* { animation: none !important; transition: none !important; }",
  ].join("\n").split("FONTSTACK").join(FONT);

  function esc(s) { return String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch])); }

  function timeLine(label) {
    const mins = Math.floor(elapsed / 60000);
    const t = mins < 1 ? "less than a minute" : mins === 1 ? "1 minute" : mins + " minutes";
    return "You've been on " + label + " for " + t + ".";
  }

  let promptPrevFocus = null;
  let promptTarget = null;

  function focusables() {
    return promptRoot ? Array.from(promptRoot.querySelectorAll("button")) : [];
  }
  function onPromptKey(e) {
    if (!promptHost) return;
    if (e.key === "Escape" || e.key === "Esc") {
      e.preventDefault(); e.stopPropagation();
      if (promptTarget) answer("later", promptTarget.key);
      return;
    }
    if (e.key !== "Tab") return;
    const list = focusables();
    if (!list.length) return;
    const active = promptRoot.activeElement;
    let i = list.indexOf(active);
    e.preventDefault(); e.stopPropagation();
    if (i === -1) i = e.shiftKey ? 0 : -1;
    const next = e.shiftKey ? (i - 1 + list.length) % list.length : (i + 1) % list.length;
    list[next].focus();
  }

  function placeCard() {
    if (!promptRoot) return;
    const card = promptRoot.querySelector(".p");
    if (!card) return;
    card.style.transform = "";
    // Keep the floating object visible and clickable: if it sits over the
    // card, move the card up or down just enough to clear it.
    const fl = document.querySelector("mo-time-float");
    const fw = fl && fl.shadowRoot && fl.shadowRoot.querySelector(".w");
    if (!fw) return;
    const f = fw.getBoundingClientRect();
    const c = card.getBoundingClientRect();
    const gap = 12;
    const overlaps = f.left < c.right + gap && f.right > c.left - gap && f.top < c.bottom + gap && f.bottom > c.top - gap;
    if (!overlaps) return;
    const vh = window.innerHeight;
    const up = f.top - gap - c.height;          // card bottom above floater
    const down = f.bottom + gap;                 // card top below floater
    let top;
    if (up >= 8) top = up;
    else if (down + c.height <= vh - 8) top = down;
    else {
      // No room above or below: move the card sideways instead.
      const vw = document.documentElement.clientWidth || window.innerWidth;
      const leftRoom = f.left - gap - 8;
      const rightRoom = vw - (f.right + gap) - 8;
      let left = null;
      if (leftRoom >= c.width) left = f.left - gap - c.width;
      else if (rightRoom >= c.width) left = f.right + gap;
      if (left === null) return; // no room: floater stays on top (higher z-index)
      card.style.transform = "translateX(" + Math.round(left - c.left) + "px)";
      card.dataset.shifted = "x";
      return;
    }
    const shift = top - c.top;
    card.style.transform = "translateY(" + Math.round(shift) + "px)";
    card.dataset.shifted = "1";
  }

  function showPrompt(target) {
    if (promptHost && promptHost.isConnected && promptKey === target.key) { placeCard(); return; }
    hidePrompt(false);
    promptKey = target.key;
    promptTarget = target;
    promptHost = document.createElement("mo-time-checkin");
    promptHost.setAttribute("data-mo-time", "checkin");
    promptRoot = promptHost.attachShadow({ mode: "open" });
    const a = state.settings.appearance;
    const cls = a === "light" ? " light" : "";
    const inSession = R.sessionRunning(state.session, Date.now());
    promptRoot.innerHTML = "<style>" + PROMPT_CSS + "</style>" +
      '<div class="bd" data-mo-backdrop="1">' +
      '<div class="p' + cls + '" role="dialog" aria-modal="true" aria-labelledby="mt-ci-title" aria-describedby="mt-ci-sub">' +
      '<button class="x" aria-label="Close, remind me later" title="Remind me later">\u00d7</button>' +
      '<div class="bar" aria-hidden="true"></div>' +
      '<p class="eyebrow">Mo Time check-in</p>' +
      '<h2 id="mt-ci-title" tabindex="-1">Getting distracted?</h2>' +
      '<p class="sub" id="mt-ci-sub">' + esc(timeLine(target.label)) + "</p>" +
      '<div class="btns">' +
      '<button class="b primary" data-answer="block">Yes, block it</button>' +
      '<button class="b" data-answer="work">No, it\'s work</button>' +
      '<button class="b" data-answer="later">Remind me later</button>' +
      "</div>" +
      '<button class="always" data-answer="always">Always allow ' + esc(target.label) + "</button>" +
      '<p class="note">"Yes, block it" pauses it ' + (inSession ? "for the rest of this focus session." : "for 30 minutes.") + "</p>" +
      "</div></div>";
    promptRoot.querySelectorAll("[data-answer]").forEach((b) => b.addEventListener("click", () => answer(b.dataset.answer, target.key)));
    promptRoot.querySelector(".x").addEventListener("click", () => answer("later", target.key));
    try { promptPrevFocus = document.activeElement; } catch (e) { promptPrevFocus = null; }
    (document.documentElement || document.body).appendChild(promptHost);
    window.addEventListener("keydown", onPromptKey, true);
    placeCard();
    try { promptRoot.querySelector("h2").focus({ preventScroll: true }); } catch (e) {}
    // v2.1.3: pause videos while the prompt is up.
    if (globalThis.MoTimeMedia) globalThis.MoTimeMedia.setPrompt(true);
  }

  // resume: restart media that the prompt paused and that was playing before.
  function hidePrompt(resume) {
    if (!promptHost) return;
    promptHost.remove(); promptHost = null; promptRoot = null; promptKey = ""; promptTarget = null;
    window.removeEventListener("keydown", onPromptKey, true);
    if (globalThis.MoTimeMedia) globalThis.MoTimeMedia.setPrompt(false, resume !== false);
    try { if (promptPrevFocus && promptPrevFocus.focus && promptPrevFocus.isConnected) promptPrevFocus.focus({ preventScroll: true }); } catch (e) {}
    promptPrevFocus = null;
  }

  async function answer(kind, key) {
    hidePrompt(kind !== "block");
    elapsed = 0;
    const res = await send({ type: "checkinAnswer", key, answer: kind });
    if (res && res.ok) state = res.state;
    render();
  }

  // Temporary block for sites that content.js does not cover (optional
  // distraction categories). Supported sites are blocked by content.js.
  const BLOCK_CSS = [
    ":host { all: initial; }",
    ".wrap { position: fixed; inset: 0; z-index: 2147483646; display: flex; align-items: center; justify-content: center;",
    "  font-family: FONTSTACK; background: radial-gradient(120% 90% at 50% 0%, #ffffff 0%, #f2f3f6 60%, #e9ebf0 100%); color: #1d1d1f; }",
    ".card { width: min(440px, calc(100vw - 48px)); padding: 44px 40px 36px; border-radius: 28px; background: #ffffff;",
    "  border: 1px solid rgba(0,0,0,0.06); text-align: center; box-shadow: 0 30px 80px -30px rgba(0,0,0,0.28); box-sizing: border-box; }",
    ".eyebrow { font-size: 12px; letter-spacing: .12em; text-transform: uppercase; color: #86868b; font-weight: 600; margin: 0 0 10px; }",
    "h1 { font-size: 28px; line-height: 1.15; letter-spacing: -0.02em; font-weight: 600; margin: 0 0 12px; }",
    "p { font-size: 15px; line-height: 1.5; color: #6e6e73; margin: 0; }",
    "@media (prefers-color-scheme: dark) {",
    "  .wrap { background: radial-gradient(120% 90% at 50% 0%, #1c1d22 0%, #0d0d10 60%, #050506 100%); color: #f5f5f7; }",
    "  .card { background: #1c1c1e; border-color: rgba(255,255,255,0.08); }",
    "  p { color: #a1a1a6; }",
    "}",
  ].join("\n").split("FONTSTACK").join(FONT);

  function esc(s) { return String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch])); }

  let tempHeld = false;
  function showTempBlock(label) {
    if (document.querySelector('mo-time-block[data-mo-time="blocked"]')) return;
    if (!blockHost) {
      blockHost = document.createElement("mo-time-block");
      blockHost.setAttribute("data-mo-time", "checkin-block");
      blockRoot = blockHost.attachShadow({ mode: "open" });
    }
    if (!blockHost.isConnected) (document.documentElement || document.body).appendChild(blockHost);
    blockRoot.innerHTML = "<style>" + BLOCK_CSS + "</style>" +
      '<div class="wrap" role="dialog" aria-modal="true"><div class="card"><p class="eyebrow">Mo Time · Check-in</p><h1>' + esc(label) +
      ' is paused</h1><p>You chose to block this from the "Getting distracted?" check-in. It opens again when your focus session ends, or after 30 minutes.</p></div></div>';
    document.documentElement.style.setProperty("overflow", "hidden", "important");
    if (globalThis.MoTimeMedia) { tempHeld = true; globalThis.MoTimeMedia.setBlocked(true); } // v2.1.3
  }
  function hideTempBlock() {
    const M = globalThis.MoTimeMedia;
    // Only release a hold this temporary block owns (content.js owns supported sites).
    if (M && M.isBlocked() && tempHeld) { tempHeld = false; M.setBlocked(false); }
    if (blockHost && blockHost.isConnected) {
      blockHost.remove();
      document.documentElement.style.removeProperty("overflow");
    }
  }

  // Cash stack: time this blocked screen is visible counts like any blocked screen.
  function trackBlocked(isBlocked) {
    const now = Date.now();
    if (isBlocked && document.visibilityState !== "hidden") {
      if (blockedSince === null) { blockedSince = now; lastBlockedTick = now; }
      const newBlock = !blockedCounted;
      blockedCounted = true;
      const secs = (now - lastBlockedTick) / 1000;
      if (secs >= 5 || newBlock) { lastBlockedTick = now; send({ type: "blockedTick", seconds: newBlock ? 0 : secs, newBlock }); }
    } else if (blockedSince !== null) {
      const secs = (now - lastBlockedTick) / 1000;
      blockedSince = null;
      if (secs > 0) send({ type: "blockedTick", seconds: secs, newBlock: false });
    }
    if (!isBlocked) blockedCounted = false;
  }

  function currentKeyGuess() {
    const site = R.siteForHost(location.hostname);
    if (site) return { key: site, label: R.SITES[site].label, supported: true };
    const id = R.distractionForHost(location.hostname);
    if (id) return { key: "dist:" + id, label: R.DISTRACTIONS[id].label, supported: false };
    return null;
  }

  function render() {
    if (!state) { hidePrompt(true); hideTempBlock(); return; }
    const now = Date.now();
    const eff = R.effectiveMode(state.settings, state.session, new Date(now));
    const guess = currentKeyGuess();
    const tempBlocked = !!(guess && state.checkinState && R.checkinBlockActive(state.checkinState, guess.key, state.session, now));
    const ownTemp = tempBlocked && guess && !guess.supported;
    if (ownTemp) showTempBlock(guess.label);
    else hideTempBlock();
    trackBlocked(!!ownTemp);

    const pageBlocked = tempBlocked || !!document.querySelector('mo-time-block, mo-time-cover');
    const d = R.checkinDecision(location.href, eff.mode, state.settings, state.checkinState, state.session, now, elapsed, {
      hidden: document.visibilityState === "hidden",
      fullscreen: !!document.fullscreenElement,
      blocked: pageBlocked,
    });
    if (d.show) showPrompt(d.target);
    // Hidden because the page got blocked: keep media paused.
    else hidePrompt(!pageBlocked);
  }

  setInterval(() => { tick(); render(); }, 1000);
  document.addEventListener("visibilitychange", () => { lastTick = Date.now(); if (document.visibilityState === "visible") refreshState(); });
  document.addEventListener("fullscreenchange", () => render());
  window.addEventListener("focus", () => { lastTick = Date.now(); });
  window.addEventListener("pageshow", () => refreshState());
  try { chrome.storage.onChanged.addListener((changes, area) => { if (area === "local") refreshState(); }); } catch (e) {}
  refreshState();
})();
