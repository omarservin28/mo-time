// Mo Time v2.1.3 — media hold. Shared by content.js (supported sites),
// distraction.js (optional distraction sites), and checkin.js (check-in prompt
// and its temporary block). Runs in the extension's isolated world, local only.
//
// Why: in 2.1.2 a blocked page only paused <video>/<audio> in the light DOM,
// and only once, then again every 500 ms from a timer. A player that starts
// again after being paused (YouTube, Twitch, and feed players often do) kept
// playing with sound, and the 500 ms pause/play fight made it stutter: that is
// the "doesn't stop and then glitches" report. Videos in open shadow roots or
// same-origin iframes were never paused, and a fullscreen video stayed on top
// of the blocked screen because fullscreen content is drawn above every
// z-index.
//
// Two holds:
//  - "block": while a page is blocked, pause AND mute every reachable media
//    element and keep it paused. On release, restore each element's mute state
//    and never resume playback.
//  - "prompt": while the check-in prompt is showing, pause media that is
//    playing (no mute change). On release, resume only the media that was
//    playing before the prompt, and only if the page is not blocked.
(function () {
  "use strict";
  if (globalThis.MoTimeMedia) return;

  const blockSaved = new Map();   // element -> { muted }
  const promptSaved = new Map();  // element -> { wasPlaying }
  const hooked = new WeakSet();   // roots with a play listener
  const observers = [];
  let blockHold = false;
  let promptHold = false;
  let scanTimer = null;
  let leftFullscreen = false;

  const isMedia = (n) => !!n && (n instanceof HTMLMediaElement || (n.tagName === "VIDEO" || n.tagName === "AUDIO"));
  const holding = () => blockHold || promptHold;

  // All media reachable from this frame: light DOM, open shadow roots, and
  // same-origin iframes (recursively). Cross-origin frames throw and are skipped.
  function collect(root, out, depth) {
    if (!root || depth > 6) return;
    let all;
    try { all = root.querySelectorAll("*"); } catch (e) { return; }
    for (const el of all) {
      if (el.tagName === "VIDEO" || el.tagName === "AUDIO") out.push(el);
      if (el.shadowRoot) { hook(el.shadowRoot); collect(el.shadowRoot, out, depth + 1); }
      if (el.tagName === "IFRAME" || el.tagName === "FRAME") {
        let doc = null;
        try { doc = el.contentDocument; } catch (e) { doc = null; }
        if (doc) { hook(doc); collect(doc, out, depth + 1); }
        if (!el.__moTimeFrameHook) {
          el.__moTimeFrameHook = true;
          try { el.addEventListener("load", scheduleScan); } catch (e) {}
        }
      }
    }
  }
  function allMedia() {
    const out = [];
    collect(document, out, 0);
    return out;
  }

  function pause(m) { try { if (!m.paused) m.pause(); } catch (e) {} }

  function holdOne(m) {
    if (blockHold) {
      if (!blockSaved.has(m)) blockSaved.set(m, { muted: !!m.muted });
      try { if (!m.muted) m.muted = true; } catch (e) {}
      pause(m);
    } else if (promptHold) {
      if (!m.paused) {
        if (!promptSaved.has(m)) promptSaved.set(m, { wasPlaying: true });
        pause(m);
      }
    }
  }

  function scan() {
    scanTimer = null;
    if (!holding()) return;
    hook(document);
    for (const m of allMedia()) holdOne(m);
    if (blockHold) leaveFullscreen();
  }
  function scheduleScan() {
    if (!holding() || scanTimer) return;
    scanTimer = setTimeout(scan, 60);
  }

  // A play event while held: mute right away (block), then pause on a
  // microtask so a site that restarts playback synchronously from its own
  // pause handler cannot cause re-entrant recursion. Only one pause is queued
  // per element at a time, so a burst of play events costs one pause.
  // The pause is never delayed, so a player that keeps restarting stays
  // paused (and muted) instead of playing between retries.
  const queued = new WeakSet();
  function onPlay(e) {
    if (!holding()) return;
    const m = e.target;
    if (!isMedia(m)) return;
    if (blockHold) {
      if (!blockSaved.has(m)) blockSaved.set(m, { muted: !!m.muted });
      try { if (!m.muted) m.muted = true; } catch (err) {}
    } else if (promptHold && !promptSaved.has(m)) {
      // Started while the prompt is up: pause it, but it was not playing
      // before the prompt, so it is not resumed afterwards.
      promptSaved.set(m, { wasPlaying: false });
    }
    if (queued.has(m)) return;
    queued.add(m);
    Promise.resolve().then(() => { queued.delete(m); if (holding()) pause(m); });
  }

  function hook(root) {
    if (!root || hooked.has(root)) return;
    hooked.add(root);
    try { root.addEventListener("play", onPlay, true); } catch (e) {}
    try {
      const target = root === document ? document.documentElement : root;
      if (target) {
        const mo = new MutationObserver(scheduleScan);
        mo.observe(target, { childList: true, subtree: true });
        observers.push(mo);
      }
    } catch (e) {}
  }

  function fullscreenElement() {
    return document.fullscreenElement || document.webkitFullscreenElement || null;
  }
  // Fullscreen content is drawn in the top layer, above the blocked screen.
  // Leave fullscreen so the blocked screen is visible. Not re-entered later.
  function leaveFullscreen() {
    const fs = fullscreenElement();
    if (!fs) return;
    leftFullscreen = true;
    try {
      const p = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen && document.webkitExitFullscreen();
      if (p && p.catch) p.catch(() => {});
    } catch (e) {}
  }
  function onFsChange() { if (blockHold) leaveFullscreen(); }
  document.addEventListener("fullscreenchange", onFsChange, true);
  document.addEventListener("webkitfullscreenchange", onFsChange, true);

  function startHolding() {
    hook(document);
    scan();
  }

  function releaseBlock() {
    for (const [m, s] of blockSaved) {
      try { if (m.muted !== s.muted) m.muted = s.muted; } catch (e) {}
      // No resume: playback stays paused until the user starts it.
    }
    blockSaved.clear();
  }
  function releasePrompt(resume) {
    const list = Array.from(promptSaved.entries());
    promptSaved.clear();
    if (!resume || blockHold) return;
    for (const [m, s] of list) {
      if (!s.wasPlaying) continue;
      try { const p = m.play(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    }
  }

  const api = {
    // Page became blocked / unblocked.
    setBlocked(on) {
      on = !!on;
      if (on === blockHold) { if (on) scheduleScan(); return; }
      blockHold = on;
           if (on) {
        // Media paused by the prompt stays paused; the block takes over.
        promptSaved.clear();
        promptHold = false;
        startHolding();
      } else {
        releaseBlock();
      }
    },
    isBlocked() { return blockHold; },
    // Check-in prompt shown / hidden. resume=true for "No, it's work",
    // "Remind me later", Escape, close, and "Always allow".
    setPrompt(on, resume) {
      on = !!on;
      if (on) {
        if (blockHold || promptHold) return;
        promptHold = true;
        startHolding();
        return;
      }
      if (!promptHold) { if (!resume) promptSaved.clear(); return; }
      promptHold = false;
      releasePrompt(resume !== false);
    },
    isPrompt() { return promptHold; },
    leftFullscreen() { return leftFullscreen; },
    _allMedia: allMedia,
  };
  globalThis.MoTimeMedia = api;
})();
