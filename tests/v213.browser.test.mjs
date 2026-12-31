// Mo Time v2.1.3 browser checks: video pause on block, no pause on allowed
// pages, no resume on unblock, centered check-in size/position, buttons,
// Escape, and video pause/restore around the prompt.
// PORT (default 9381). Social hosts mapped to the local mock server.
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9381), EXT = process.env.EXT_ID || "epnpnkpekdmmpoajmmibcgmeoilicfjl";
let pass = 0, fail = 0;
const check = (n, c, d = "") => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (d ? "  -- " + d : "")); };
const browser = await CDP.connect(await browserWS(PORT));
async function open(url, wait = 1800) {
  const { targetId } = await browser.send("Target.createTarget", { url });
  await sleep(wait);
  const t = (await targets(PORT)).find((x) => x.id === targetId);
  const c = await CDP.connect(t.webSocketDebuggerUrl); c.targetId = targetId;
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  return c;
}
async function ev(c, e) { const r = await c.send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) return "EXC " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const close = async (c) => { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} };
const st = await open("chrome-extension://" + EXT + "/settings.html");
const msg = (m) => ev(st, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
const store = (o) => ev(st, "chrome.storage.local.set(" + JSON.stringify(o) + ")");
check("extension version is 2.1.3", (await ev(st, "chrome.runtime.getManifest().version")) === "2.1.3");

async function reset(patch) {
  await store({ session: null, checkinState: null });
  const s = (await msg({ type: "getState" })).state.settings;
  const next = Object.assign({}, s, { mode: "off", sites: { youtube: true, twitch: true, tiktok: true, instagram: true, x: true, facebook: true }, facebook: { ads: true, marketplace: false, marketplaceScope: "selling", messenger: false }, checkin: { enabled: true, minutes: 5, alwaysAllow: [] }, hideWhileStreaming: false, distractions: Object.assign({}, s.distractions, { reddit: false }) }, patch || {});
  await store({ settings: next });
  await sleep(400);
}
async function setMode(m) { const s = (await msg({ type: "getState" })).state.settings; await store({ settings: Object.assign({}, s, { mode: m }) }); await sleep(700); }

// Media fixture: a canvas-stream video with sound and an audio element, both
// playing with sound. Optional behaviors: fight (restart 50 ms after pause),
// shadow (video in an open shadow root), frame (video in a same-origin iframe),
// cross (cross-origin iframe), fullscreen.
const FIXTURE = (opt = {}) => `(() => {
  const o = ${JSON.stringify(opt)};
  window.__log = [];
  const cv = document.createElement('canvas'); cv.width = 320; cv.height = 180; const x = cv.getContext('2d'); let n = 0;
  setInterval(() => { x.fillStyle = 'hsl(' + ((n += 7) % 360) + ',70%,50%)'; x.fillRect(0, 0, 320, 180); }, 66);
  const vs = cv.captureStream(15);
  const ac = new AudioContext(); const osc = ac.createOscillator(); const dest = ac.createMediaStreamDestination(); osc.connect(dest); osc.start();
  const watch = (m) => { for (const e of ['play', 'pause']) m.addEventListener(e, () => window.__log.push(Math.round(performance.now()) + ' ' + (m.id || m.tagName) + ' ' + e)); return m; };
  const jobs = [ac.resume()];
  const mk = (doc, tag, id) => { const m = doc.createElement(tag); m.id = id; m.loop = true; return watch(m); };
  if (o.shadow) {
    const h = document.createElement('div'); h.id = 'shadowHost'; document.body.appendChild(h);
    const v = mk(document, 'video', 'vid'); h.attachShadow({ mode: 'open' }).appendChild(v); v.srcObject = vs; jobs.push(v.play());
  } else if (o.frame) {
    const f = document.createElement('iframe'); f.id = 'samef'; f.src = '/embed/mock'; f.style.cssText = 'width:480px;height:300px'; document.body.appendChild(f);
    jobs.push(new Promise((r) => f.onload = r).then(() => { const v = mk(f.contentDocument, 'video', 'ifvid'); v.srcObject = vs; f.contentDocument.body.appendChild(v); return v.play(); }));
  } else {
    const v = mk(document, 'video', 'vid'); v.srcObject = vs; v.style.cssText = 'width:560px;height:315px;background:#000'; document.body.appendChild(v);
    if (o.fight) v.addEventListener('pause', () => { setTimeout(() => { if (v.paused) v.play().catch(() => {}); }, 50); });
    jobs.push(v.play());
    if (o.fullscreen) jobs.push(v.play().then(() => v.requestFullscreen()).catch((e) => 'fs ' + e.message));
  }
  if (o.cross) {
    const f = document.createElement('iframe'); f.id = 'crossf'; f.src = 'https://player.example.net/embed/mock'; f.style.cssText = 'width:480px;height:300px'; document.body.appendChild(f);
  }
  if (!o.noAudio) { const a = mk(document, 'audio', 'aud'); a.srcObject = dest.stream; a.controls = true; document.body.appendChild(a); jobs.push(a.play()); }
  window.__m = () => {
    const g = (doc, id) => { const m = doc.getElementById(id); return m ? { paused: m.paused, muted: m.muted, t: +m.currentTime.toFixed(2) } : null; };
    const out = { blocked: !!document.querySelector('mo-time-block'), prompt: !!document.querySelector('mo-time-checkin'), fs: !!document.fullscreenElement };
    if (o.shadow) out.v = g(document.getElementById('shadowHost').shadowRoot, 'vid');
    else if (o.frame) out.v = g(document.getElementById('samef').contentDocument, 'ifvid');
    else out.v = g(document, 'vid') || g(document, 'vid2');
    out.a = g(document, 'aud');
    return out;
  };
  window.__swap = () => {
    const old = o.shadow ? document.getElementById('shadowHost').shadowRoot.getElementById('vid') : document.getElementById('vid');
    const parent = old.parentNode; old.remove();
    const v = mk(document, 'video', 'vid2'); v.srcObject = vs; parent.appendChild(v); v.play().catch(() => {});
  };
  return Promise.all(jobs).then(() => window.__m());
})()`;
const M = (c) => ev(c, "window.__m()");
const J = (x) => JSON.stringify(x);

// ---------- 1. Video pauses when the page becomes blocked ----------
await reset({ mode: "off" });
let c = await open("https://www.youtube.com/watch?v=mock");
let s0 = await ev(c, FIXTURE());
check("video+audio playing with sound before block", s0.v && !s0.v.paused && !s0.v.muted && s0.a && !s0.a.paused && !s0.a.muted, J(s0));
await setMode("posting");
let s1 = await M(c);
check("mode switch to Posting: page blocked", s1.blocked === true, J(s1));
check("mode switch: playing video paused and muted", s1.v.paused === true && s1.v.muted === true, J(s1.v));
check("mode switch: playing audio paused and muted", s1.a.paused === true && s1.a.muted === true, J(s1.a));
// SPA-style in-place swap while blocked
await ev(c, "window.__swap()");
await sleep(900);
s1 = await M(c);
check("in-place content swap while blocked: new video paused and muted", s1.v && s1.v.paused === true && s1.v.muted === true, J(s1.v));
// unblock
await setMode("off");
await sleep(500);
s1 = await M(c);
check("unblock: blocked screen gone", s1.blocked === false, J(s1));
check("unblock: mute restored on video and audio", s1.v.muted === false && s1.a.muted === false, J(s1));
check("unblock: video and audio do not auto-resume", s1.v.paused === true && s1.a.paused === true, J(s1));
await sleep(1500);
s1 = await M(c);
check("unblock: still paused 1.5 s later", s1.v.paused === true && s1.a.paused === true, J(s1));
await close(c);

// Turning Mo Time on by starting a focus session is covered by mode; test schedule-like change via focus session start
await reset({ mode: "off", lockSessions: true });
c = await open("https://www.twitch.tv/somestreamer");
await ev(c, FIXTURE());
await msg({ type: "startSession", minutes: 25 });
await sleep(1200);
s1 = await M(c);
const sess = (await msg({ type: "getState" })).state;
check("focus session start: Twitch blocked, video paused+muted", s1.blocked === true && s1.v.paused === true && s1.v.muted === true, J(s1) + " mode=" + (sess.effective ? sess.effective.mode : ""));
await store({ session: null });
await reset({ lockSessions: false });
await close(c);

// Player that restarts itself after pause
await reset({ mode: "off" });
c = await open("https://www.youtube.com/watch?v=mock");
await ev(c, FIXTURE({ fight: true }));
await setMode("posting");
await ev(c, "window.__samples = []; window.__si = setInterval(() => { const v = document.getElementById('vid'); window.__samples.push(v.paused ? 0 : 1); }, 40)");
await sleep(4000);
const fs1 = await ev(c, "clearInterval(window.__si); ({playing: window.__samples.reduce((a,b)=>a+b,0), n: window.__samples.length, muted: document.getElementById('vid').muted})");
check("player that restarts after pause: stays paused while blocked (sampled)", fs1.playing <= Math.ceil(fs1.n * 0.1), J(fs1));
check("player that restarts after pause: stays muted", fs1.muted === true, J(fs1));
await close(c);

// Shadow root
await reset({ mode: "off" });
c = await open("https://www.youtube.com/watch?v=mock");
await ev(c, FIXTURE({ shadow: true }));
await setMode("posting");
s1 = await M(c);
check("video inside open shadow root paused and muted on block", s1.blocked && s1.v && s1.v.paused === true && s1.v.muted === true, J(s1));
await close(c);

// Same-origin iframe
await reset({ mode: "off" });
c = await open("https://www.youtube.com/watch?v=mock");
await ev(c, FIXTURE({ frame: true }));
await setMode("posting");
s1 = await M(c);
check("video inside same-origin iframe paused and muted on block", s1.blocked && s1.v && s1.v.paused === true && s1.v.muted === true, J(s1));
await close(c);

// Fullscreen video
await reset({ mode: "off" });
c = await open("https://www.youtube.com/watch?v=mock");
const fsr = await ev(c, FIXTURE({ fullscreen: true }));
check("fullscreen test: video is fullscreen before block", fsr.fs === true, J(fsr));
await setMode("posting");
await sleep(500);
s1 = await M(c);
const topEl = await ev(c, "(document.elementFromPoint(640, 300) || {}).tagName");
check("fullscreen video: leaves fullscreen so the blocked screen is visible", s1.fs === false && s1.blocked === true && topEl !== "VIDEO", J(s1) + " top=" + topEl);
check("fullscreen video: paused and muted", s1.v.paused === true && s1.v.muted === true, J(s1.v));
await close(c);

// Cross-origin iframe stays covered
await reset({ mode: "off" });
c = await open("https://www.youtube.com/watch?v=mock");
await ev(c, FIXTURE({ cross: true }));
await setMode("posting");
await sleep(500);
await ev(c, "document.getElementById('crossf').scrollIntoView({ block: 'center' })");
await sleep(300);
const crossTop = await ev(c, "(() => { const f = document.getElementById('crossf').getBoundingClientRect(); const el = document.elementFromPoint(f.left + f.width/2, f.top + f.height/2); return (el ? el.tagName : 'none') + ' rect=' + Math.round(f.top) + ',' + Math.round(f.left); })()");
check("cross-origin embedded player is covered by the blocked screen", String(crossTop).toLowerCase().startsWith("mo-time-block"), "top=" + crossTop);
await close(c);

// "Yes, block it" from the check-in
await reset({ mode: "off" });
c = await open("https://www.reddit.com/r/all");
await ev(c, FIXTURE());
await ev(c, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'reddit.com', elapsed: 6 * 60000 }))");
await c.send("Page.reload", {});
await sleep(2500);
// reload drops injected media; add again and wait for prompt (timer persisted in sessionStorage)
await ev(c, FIXTURE());
await sleep(1500);
let pr = await ev(c, "!!document.querySelector('mo-time-checkin')");
check("check-in prompt shows on Reddit in Off mode after the interval", pr === true);
s1 = await M(c);
check("prompt showing: playing video paused", s1.v.paused === true, J(s1));
check("prompt showing: playing audio paused", s1.a && s1.a.paused === true, J(s1.a));
check("prompt showing: no mute change", s1.v.muted === false, J(s1.v));
await ev(c, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=block]').click()");
await sleep(1500);
s1 = await M(c);
check("Yes, block it: paused screen shown, video stays paused and muted", s1.blocked === true && s1.v.paused === true && s1.v.muted === true, J(s1));
await close(c);

// ---------- 2. Allowed pages are never paused ----------
await reset({ mode: "posting" });
for (const [url, name] of [["https://studio.youtube.com/", "YouTube Studio"], ["https://dashboard.twitch.tv/", "Twitch dashboard"], ["https://adsmanager.facebook.com/adsmanager/manage/campaigns", "Meta Ads"]]) {
  c = await open(url);
  s0 = await ev(c, FIXTURE());
  await sleep(2500);
  s1 = await M(c);
  check("allowed creator page not paused: " + name, s1.blocked === false && s1.v.paused === false && s1.a.paused === false && s1.v.muted === false, J(s1));
  await close(c);
}
await reset({ mode: "off" });
c = await open("https://www.youtube.com/watch?v=mock");
await ev(c, FIXTURE());
await sleep(2500);
s1 = await M(c);
check("Off mode: YouTube watch video keeps playing", s1.blocked === false && s1.v.paused === false, J(s1));
await close(c);

// ---------- 3. Centered check-in ----------
async function showCheckin(url, site, patch) {
  await reset(Object.assign({ mode: "off" }, patch || {}));
  const p = await open(url);
  await ev(p, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: '" + site + "', elapsed: " + (6 * 60000 + 5000) + " }))");
  await p.send("Page.reload", {});
  await sleep(3000);
  return p;
}
const INFO = `(() => {
  const h = document.querySelector('mo-time-checkin'); if (!h) return null;
  const r = h.shadowRoot; const card = r.querySelector('.p'); const bd = r.querySelector('.bd');
  const c = card.getBoundingClientRect(); const b = bd.getBoundingClientRect();
  const btns = Array.from(r.querySelectorAll('[data-answer]')).map((x) => x.textContent.trim());
  return { w: Math.round(c.width), h: Math.round(c.height), cx: Math.round(c.left + c.width / 2), cy: Math.round(c.top + c.height / 2), vw: window.innerWidth, vh: window.innerHeight,
    bdW: Math.round(b.width), bdH: Math.round(b.height), bdBg: getComputedStyle(bd).backgroundColor, bg: getComputedStyle(card).backgroundImage.slice(0, 80),
    title: r.querySelector('h2').textContent, titleSize: getComputedStyle(r.querySelector('h2')).fontSize, sub: r.querySelector('.sub').textContent,
    btns, close: !!r.querySelector('.x'), anim: getComputedStyle(card).animationName, role: card.getAttribute('role'), modal: card.getAttribute('aria-modal'),
    focus: r.activeElement ? (r.activeElement.tagName + ':' + (r.activeElement.dataset.answer || '')) : null };
})()`;
c = await showCheckin("https://www.reddit.com/r/all", "reddit.com");
let info = await ev(c, INFO);
check("centered check-in: shown", !!info, J(info));
check("centered check-in: card about 420-480 px wide", info && info.w >= 420 && info.w <= 480, info && String(info.w));
check("centered check-in: centered horizontally and vertically", info && Math.abs(info.cx - info.bdW / 2) <= 2 && Math.abs(info.cy - info.bdH / 2) <= 2, info && J({ cx: info.cx, cy: info.cy, vw: info.vw, vh: info.vh }));
check("centered check-in: taller card with time line", info && info.h >= 380 && /You've been on Reddit for 6 minutes\./.test(info.sub), info && info.h + " " + info.sub);
check("centered check-in: larger title (>= 28px)", info && parseFloat(info.titleSize) >= 28, info && info.titleSize);
check("centered check-in: dim backdrop covers the screen", info && info.bdW >= info.vw - 20 && info.bdH >= info.vh - 20 && /rgba\(.*,\s*0\.[0-9]+\)/.test(info.bdBg), info && info.bdBg);
check("centered check-in: three buttons plus Always allow and close", info && J(info.btns) === J(["Yes, block it", "No, it's work", "Remind me later", "Always allow Reddit"]) && info.close, info && J(info.btns));
check("centered check-in: dialog semantics and static", info && info.role === "dialog" && info.modal === "true" && info.anim === "none", info && J({ role: info.role, modal: info.modal, anim: info.anim }));
check("centered check-in: focus moves into the dialog", info && /^H2:/.test(info.focus || ""), info && info.focus);
// stays until answered
await sleep(8000);
check("centered check-in: still showing after 8 s (no auto-dismiss)", (await ev(c, "!!document.querySelector('mo-time-checkin')")) === true);
// keyboard: Tab cycles within the dialog
const key = async (k, code, vk, mods = 0) => { await c.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers: mods }); await c.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers: mods }); await sleep(150); };
const activeAns = () => ev(c, "(() => { const a = document.querySelector('mo-time-checkin').shadowRoot.activeElement; return a ? (a.dataset.answer || a.className) : null; })()");
const tabs = [];
for (let i = 0; i < 6; i++) { await key("Tab", "Tab", 9); tabs.push(await activeAns()); }
check("keyboard: Tab moves through the buttons and wraps", tabs.includes("block") && tabs.includes("work") && tabs.includes("later") && tabs.includes("always") && tabs.includes("x"), J(tabs));
await key("Tab", "Tab", 9, 8);
// Escape = remind me later
await key("Escape", "Escape", 27);
await sleep(800);
let cs = (await store({}).then(() => ev(st, "chrome.storage.local.get('checkinState')"))).checkinState;
check("Escape closes the prompt as Remind me later (snoozed)", (await ev(c, "!!document.querySelector('mo-time-checkin')")) === false && cs && cs.snooze && cs.snooze["dist:reddit"] > Date.now(), J(cs));
await close(c);

// close button = remind me later
c = await showCheckin("https://www.reddit.com/r/all", "reddit.com");
await ev(c, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('.x').click()");
await sleep(800);
cs = (await ev(st, "chrome.storage.local.get('checkinState')")).checkinState;
check("close button acts as Remind me later", (await ev(c, "!!document.querySelector('mo-time-checkin')")) === false && cs && cs.snooze && cs.snooze["dist:reddit"] > Date.now(), J(cs));
await close(c);

// No, it's work button
c = await showCheckin("https://www.reddit.com/r/all", "reddit.com");
await ev(c, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=work]').click()");
await sleep(800);
cs = (await ev(st, "chrome.storage.local.get('checkinState')")).checkinState;
check("No, it's work button closes prompt and remembers today", (await ev(c, "!!document.querySelector('mo-time-checkin')")) === false && cs && cs.workToday && !!cs.workToday["dist:reddit"], J(cs));
await close(c);

// Always allow
c = await showCheckin("https://www.reddit.com/r/all", "reddit.com");
await ev(c, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=always]').click()");
await sleep(800);
const aa = (await msg({ type: "getState" })).state.settings.checkin.alwaysAllow;
check("Always allow button saves the site", (await ev(c, "!!document.querySelector('mo-time-checkin')")) === false && aa.includes("dist:reddit"), J(aa));
await close(c);

// Remind me later button
c = await showCheckin("https://www.reddit.com/r/all", "reddit.com");
await ev(c, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=later]').click()");
await sleep(800);
cs = (await ev(st, "chrome.storage.local.get('checkinState')")).checkinState;
check("Remind me later button closes prompt and snoozes", (await ev(c, "!!document.querySelector('mo-time-checkin')")) === false && cs && cs.snooze && cs.snooze["dist:reddit"] > Date.now(), J(cs));
await close(c);

// ---------- 4. Video pause/restore around the prompt ----------
async function promptWithVideo(answerSel, label) {
  await reset({ mode: "off" });
  const p = await open("https://www.reddit.com/r/all");
  await ev(p, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'reddit.com', elapsed: " + (6 * 60000) + " }))");
  await p.send("Page.reload", {});
  await sleep(2200);
  await ev(p, FIXTURE({ shadow: false }));
  // video started after reload; prompt appears within 1 s if timer persisted
  await sleep(2000);
  return p;
}
c = await promptWithVideo();
let before = await ev(c, "!!document.querySelector('mo-time-checkin')");
// If the prompt appeared before media was added, media started while prompt is up: restart media? Check.
s1 = await M(c);
console.log("   prompt+video state", before, J(s1));
await close(c);

// Deterministic: load page, start media, then make the prompt appear by advancing the stored timer and waiting for the 1 s tick.
async function promptAfterVideo(opt) {
  await reset({ mode: "off" });
  const p = await open("https://www.reddit.com/r/all");
  await ev(p, FIXTURE(opt || {}));
  await sleep(800);
  await ev(p, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'reddit.com', elapsed: " + (5 * 60000 - 1500) + " }))");
  // the in-memory timer ignores sessionStorage after load; instead wait for real time if needed
  return p;
}
// Use 1-minute interval and wait real time for determinism.
async function promptReal(opt, minutesWait = 1) {
  await reset({ mode: "off", checkin: { enabled: true, minutes: 1, alwaysAllow: [] } });
  const p = await open("https://www.reddit.com/r/all");
  await ev(p, "sessionStorage.removeItem('moTimeCheckinTimer')");
  await p.send("Page.reload", {});
  await sleep(2000);
  const m0 = await ev(p, FIXTURE(opt || {}));
  return { p, m0 };
}
let { p, m0 } = await promptReal();
check("prompt video test: media playing before prompt", m0.v && !m0.v.paused && m0.a && !m0.a.paused && !m0.prompt, J(m0));
// also a paused video that should stay paused afterwards
await ev(p, "(() => { const v = document.createElement('video'); v.id = 'vidPaused'; v.srcObject = document.getElementById('vid').srcObject; document.body.appendChild(v); return 1; })()");
let waited = 0;
while (waited < 75000 && !(await ev(p, "!!document.querySelector('mo-time-checkin')"))) { await sleep(1500); waited += 1500; }
s1 = await M(p);
check("prompt appears after 1 minute", s1.prompt === true, "waited " + waited + " ms " + J(s1));
check("prompt pauses the playing video", s1.v.paused === true, J(s1.v));
check("prompt pauses the playing audio", s1.a.paused === true, J(s1.a));
await ev(p, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=work]').click()");
await sleep(1200);
s1 = await M(p);
const vp = await ev(p, "document.getElementById('vidPaused').paused");
check("No, it's work: video that was playing resumes", s1.prompt === false && s1.v.paused === false, J(s1));
check("No, it's work: audio that was playing resumes", s1.a.paused === false, J(s1.a));
check("No, it's work: video that was paused before stays paused", vp === true, String(vp));
await close(p);

({ p, m0 } = await promptReal());
waited = 0;
while (waited < 75000 && !(await ev(p, "!!document.querySelector('mo-time-checkin')"))) { await sleep(1500); waited += 1500; }
s1 = await M(p);
check("prompt appears (Escape case), video paused", s1.prompt === true && s1.v.paused === true, J(s1));
c = p;
await key("Escape", "Escape", 27);
await sleep(1200);
s1 = await M(p);
check("Escape (Remind me later): video and audio resume", s1.prompt === false && s1.v.paused === false && s1.a.paused === false, J(s1));
await close(p);

({ p, m0 } = await promptReal());
waited = 0;
while (waited < 75000 && !(await ev(p, "!!document.querySelector('mo-time-checkin')"))) { await sleep(1500); waited += 1500; }
s1 = await M(p);
check("prompt appears (Yes, block it case), video paused", s1.prompt === true && s1.v.paused === true, J(s1));
await ev(p, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=block]').click()");
await sleep(1500);
s1 = await M(p);
check("Yes, block it: video stays paused and is muted behind the paused screen", s1.blocked === true && s1.v.paused === true && s1.v.muted === true, J(s1));
await close(p);

// ---------- 5. Floater and prompt ----------
c = await showCheckin("https://www.reddit.com/r/all", "reddit.com");
const fl = await ev(c, "(() => { const f = document.querySelector('mo-time-float'); const w = f && f.shadowRoot && f.shadowRoot.querySelector('.w'); if (!w) return null; const r = w.getBoundingClientRect(); const card = document.querySelector('mo-time-checkin').shadowRoot.querySelector('.p').getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2); return { floater: { l: r.left, t: r.top, r: r.right, b: r.bottom }, card: { l: card.left, t: card.top, r: card.right, b: card.bottom }, top: top ? top.tagName : null, z: getComputedStyle(w).zIndex }; })()");
const ov = fl && fl.floater.l < fl.card.r && fl.floater.r > fl.card.l && fl.floater.t < fl.card.b && fl.floater.b > fl.card.t;
check("floater visible while prompt is showing", !!fl, J(fl));
check("floater does not overlap the centered card (default position)", fl && !ov, J(fl));
await close(c);
// floater moved to the center
await reset({ mode: "off" });
await store({ widgetPos: { left: 600, top: 360 } });
c = await open("https://www.reddit.com/r/all");
await ev(c, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'reddit.com', elapsed: " + (6 * 60000) + " }))");
await c.send("Page.reload", {});
await sleep(3000);
const fl2 = await ev(c, "(() => { const f = document.querySelector('mo-time-float'); const w = f && f.shadowRoot && f.shadowRoot.querySelector('.w'); if (!w) return null; const r = w.getBoundingClientRect(); const h = document.querySelector('mo-time-checkin'); if (!h) return { prompt: false }; const card = h.shadowRoot.querySelector('.p').getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width/2, r.top + r.height/2); return { prompt: true, floater: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }, card: { l: Math.round(card.left), t: Math.round(card.top), r: Math.round(card.right), b: Math.round(card.bottom) }, top: top ? top.tagName : null }; })()");
const ov2 = fl2 && fl2.prompt && fl2.floater.l < fl2.card.r && fl2.floater.r > fl2.card.l && fl2.floater.t < fl2.card.b && fl2.floater.b > fl2.card.t;
check("floater placed in the center: prompt shown and card moved clear of the floater", fl2 && fl2.prompt && !ov2, J(fl2));
await store({ widgetPos: null });
await close(c);

// hide while streaming
c = await showCheckin("https://www.reddit.com/r/all", "reddit.com", { hideWhileStreaming: true });
check("check-in not shown while hide-while-streaming is on", (await ev(c, "!!document.querySelector('mo-time-checkin')")) === false);
await close(c);
// creator page
await reset({ mode: "posting" });
c = await open("https://studio.youtube.com/");
await ev(c, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'youtube.com', elapsed: " + (6 * 60000) + " }))");
await c.send("Page.reload", {}); await sleep(2500);
check("check-in not shown on YouTube Studio", (await ev(c, "!!document.querySelector('mo-time-checkin')")) === false);
await close(c);

console.log(pass + " passed, " + fail + " failed");
process.exit(0);
