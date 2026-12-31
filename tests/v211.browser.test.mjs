// Mo Time v2.1.1 browser checks: always-on floating object on all websites.
// PORT (default 9351), EXT_ID. Social hosts mapped to local mock server.
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9351), EXT = process.env.EXT_ID || "epnpnkpekdmmpoajmmibcgmeoilicfjl";
let pass = 0, fail = 0;
const check = (n, c, d = "") => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (d ? "  -- " + d : "")); };
const browser = await CDP.connect(await browserWS(PORT));
async function open(url) {
  const { targetId } = await browser.send("Target.createTarget", { url });
  await sleep(1800);
  const t = (await targets(PORT)).find((x) => x.id === targetId);
  const c = await CDP.connect(t.webSocketDebuggerUrl); c.targetId = targetId;
  return c;
}
async function ev(c, e) { const r = await c.send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return "EXC " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const close = async (c) => { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} };
const reload = async (c) => { await c.send("Page.reload", {}); await sleep(1800); };

const st = await open("chrome-extension://" + EXT + "/settings.html");
const msg = (m) => ev(st, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
const store = (o) => ev(st, "chrome.storage.local.set(" + JSON.stringify(o) + ")");
const get = (k) => ev(st, "chrome.storage.local.get(" + JSON.stringify(k) + ")");
const patch = async (p) => { const s = (await get("settings")).settings || {}; await store({ settings: Object.assign({}, s, p) }); await sleep(500); };
const today = await ev(st, "MoTimeRules.localDateKey(new Date())");
const cashFor = (v) => ({ migrated: true, hourlyValue: 25, legacyFocusMinutes: 300, days: { [today]: { focusMinutes: v / 25 * 60, blockedSecondsOutsideFocus: 0, blockedCount: 0 } } });

const INFO = "(() => { const hs = document.querySelectorAll('mo-time-float'); const old = document.querySelectorAll('mo-time-widget'); const h = hs[0]; if (!h) return { float: false, count: 0, oldWidgets: old.length }; const w = h.shadowRoot.querySelector('.w'); const r = w.getBoundingClientRect(); const lbl = w.querySelector('.lbl'); const cs = getComputedStyle(w); const top = document.elementFromPoint(r.left + r.width/2, r.top + 8); return { float: true, count: hs.length, oldWidgets: old.length, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), label: lbl.textContent, labelHidden: lbl.hidden, theme: w.dataset.theme, anchor: w.dataset.anchor, today: w.dataset.today, opacity: cs.opacity, bg: cs.backgroundColor, pos: cs.position, z: cs.zIndex, bills: w.querySelectorAll('polygon').length, vw: innerWidth, vh: innerHeight, scrollY: Math.round(scrollY), overlay: !!document.querySelector('[data-mo-time=overlay], mo-time-overlay') }; })()";

await store({ session: null, widgetPos: null, cash: cashFor(5) });
await patch({ theme: "vault", mode: "off", floaterEnabled: true, hideWhileStreaming: false, hideInFullscreen: false, widgetDisplay: "number" });

// 1. Other website, Off mode, no session
let p = await open("https://example.com/");
let i = await ev(p, INFO);
check("other website (example.com), Off mode, no session: floating object visible", i.float && i.count === 1, JSON.stringify(i));
check("object small (60-90px wide), fully visible, transparent background (no card)", i.w >= 60 && i.w <= 90 && i.opacity === "1" && i.pos === "fixed" && i.bg === "rgba(0, 0, 0, 0)", "w=" + i.w + " opacity=" + i.opacity + " bg=" + i.bg);
check("no card border or shadow; text has a readable halo", (await ev(p, "(() => { const w = document.querySelector('mo-time-float').shadowRoot.querySelector('.w'); const cs = getComputedStyle(w); const l = getComputedStyle(w.querySelector('.lbl')); return cs.boxShadow === 'none' && parseFloat(cs.borderTopWidth) === 0 && l.textShadow !== 'none'; })()")) === true);
check("cash stack is the object and label shows today's cash $5.00", i.theme === "vault" && i.label === "$5.00", i.theme + " " + i.label);
const bills5 = i.bills;

// 2. five supported sites: exactly one object
for (const u of ["https://www.youtube.com/", "https://www.twitch.tv/", "https://www.tiktok.com/", "https://www.instagram.com/", "https://x.com/home"]) {
  const c = await open(u);
  const j = await ev(c, INFO);
  check("one floating object, no duplicate, on " + u + (j.overlay ? " (blocked page)" : ""), j.count === 1 && j.oldWidgets === 0, JSON.stringify({ count: j.count, old: j.oldWidgets, overlay: j.overlay }));
  if (u.includes("youtube")) {
    check("YouTube in Off mode shows the floating object", j.float, JSON.stringify({ float: j.float }));
  }
  await close(c);
}

await patch({ mode: "posting" });
{
  const c = await open("https://www.youtube.com/");
  const j = await ev(c, INFO);
  const ov = await ev(c, "Array.from(document.querySelectorAll('*')).filter(e => e.tagName.toLowerCase().startsWith('mo-time')).map(e => e.tagName.toLowerCase()).join(',')");
  check("blocked YouTube page (Posting mode) shows the floating object once", j.count === 1 && j.oldWidgets === 0 && /mo-time-block/.test(ov), JSON.stringify({ count: j.count, els: ov }));
  await close(c);
}
await patch({ mode: "off" });

// 3. growth with today's cash
await store({ cash: cashFor(0.5) }); await sleep(700);
const b05 = (await ev(p, INFO));
await store({ cash: cashFor(5) }); await sleep(700);
const b5 = (await ev(p, INFO));
await store({ cash: cashFor(20) }); await sleep(700);
const b20 = (await ev(p, INFO));
check("cash grows visibly with today's cash: $0.50 < $5 < $20 bill layers", b05.bills < b5.bills && b5.bills < b20.bills, [b05.bills, b5.bills, b20.bills].join(" < "));
check("growth follows today's cash, not all-time (all-time includes 300 legacy minutes)", b20.label === "$20.00" && b20.today === "20", b20.label + " today=" + b20.today);

// 4. live growth during a running session, same in two tabs
const now = Date.now();
await store({ cash: cashFor(5), session: { active: true, startedAt: now - 12 * 60000, endsAt: now + 13 * 60000, minutes: 25, mode: "posting", locked: false, theme: "vault" } });
await sleep(900);
const p2 = await open("https://example.org/");
const s1 = await ev(p, INFO), s2 = await ev(p2, INFO);
check("running session adds elapsed minutes to today's cash on screen ($5 + 12 min = $10)", /^\$10\.0\d$/.test(s1.label), s1.label);
check("two tabs show the same value (no double counting across tabs)", Math.abs(parseFloat(s1.label.slice(1)) - parseFloat(s2.label.slice(1))) <= 0.02 && s1.bills === s2.bills, s1.label + " / " + s2.label);
await store({ session: null }); await sleep(700);
check("session ended early: preview drops back to stored today $5.00", (await ev(p, INFO)).label === "$5.00");
await close(p2);

// 5. display modes
await patch({ widgetDisplay: "goal" }); await sleep(400);
let d = await ev(p, INFO);
check("display % of daily goal (5/25 = 20%)", d.float && d.label === "20%", d.label);
await patch({ widgetDisplay: "hidden" }); await sleep(400);
d = await ev(p, INFO);
check("hide text keeps the object visible", d.float && d.labelHidden === true, JSON.stringify({ float: d.float, hidden: d.labelHidden }));
await patch({ widgetDisplay: "number" }); await sleep(300);

// 6. drag snaps to nearest corner/edge and persists
async function drag(c, tx, ty) {
  await ev(c, "(() => { const w = document.querySelector('mo-time-float').shadowRoot.querySelector('.w'); const r = w.getBoundingClientRect(); const sx = r.left + r.width/2, sy = r.top + r.height/2; const tx = " + tx + ", ty = " + ty + "; const mk = (t, x, y) => w.dispatchEvent(new PointerEvent(t, { bubbles: true, composed: true, pointerId: 1, isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x, clientY: y })); mk('pointerdown', sx, sy); for (let k = 1; k <= 8; k++) mk('pointermove', sx + (tx - sx) * k / 8, sy + (ty - sy) * k / 8); mk('pointerup', tx, ty); return 'ok'; })()");
  await sleep(600);
}
// Visible area without page scrollbars (the object must never sit under one).
const vp = await ev(p, "({ w: document.documentElement.clientWidth, h: document.documentElement.clientHeight })");
await drag(p, 30, 30);
let wp = (await get("widgetPos")).widgetPos;
let di = await ev(p, INFO);
check("drag to top left snaps to top-left corner and saves anchor", wp && wp.anchor === "top-left" && di.x <= 12 && di.y <= 12, JSON.stringify(wp) + " at " + di.x + "," + di.y);
await drag(p, vp.w - 20, Math.round(vp.h / 2));
wp = (await get("widgetPos")).widgetPos;
di = await ev(p, INFO);
check("drag to right edge snaps to right edge center", wp && wp.anchor === "right" && di.x + di.w >= vp.w - 12, JSON.stringify(wp) + " at " + di.x + "," + di.y);
await reload(p);
di = await ev(p, INFO);
check("position remembered after reload", di.anchor === "right" && di.x + di.w >= vp.w - 12, di.anchor);
const p3 = await open("https://example.org/");
check("position remembered on another website", (await ev(p3, INFO)).anchor === "right");
{
  // Whole object and its text fully visible at every corner/edge in every display mode.
  const VIS = "(() => { const w = document.querySelector('mo-time-float').shadowRoot.querySelector('.w'); const r = w.getBoundingClientRect(); const l = w.querySelector('.lbl'); const lr = l.getBoundingClientRect(); const de = document.documentElement; return { ok: r.left >= 0 && r.top >= 0 && r.right <= de.clientWidth && r.bottom <= de.clientHeight, textFits: l.hidden || l.scrollWidth <= l.clientWidth + 1, r: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), de.clientWidth, de.clientHeight] }; })()";
  const bad = [];
  for (const disp of ["number", "goal", "both", "time", "hidden"]) {
    await patch({ widgetDisplay: disp });
    for (const a of ["top-left", "top", "top-right", "left", "right", "bottom-left", "bottom", "bottom-right"]) {
      await store({ widgetPos: { anchor: a } }); await sleep(250);
      const v = await ev(p3, VIS);
      if (!v || !v.ok || !v.textFits) bad.push(disp + "/" + a + " " + JSON.stringify(v));
    }
  }
  check("object and text fully visible at all 8 anchors x 5 display modes (scrollbar page)", bad.length === 0, bad.slice(0, 3).join(" | "));
  await patch({ widgetDisplay: "number" }); await store({ widgetPos: { anchor: "right" } }); await sleep(300);
}
await close(p3);

// 7. scroll keeps it fixed
await ev(p, "document.body.style.height='4000px'; window.scrollTo(0, 1500); 'ok'"); await sleep(400);
di = await ev(p, INFO);
check("stays fixed in place after scrolling", di.float && di.scrollY > 1000 && di.y >= 0 && di.y + di.h <= di.vh, "scrollY=" + di.scrollY + " y=" + di.y);

// 8. toggle off/on
await patch({ floaterEnabled: false }); await sleep(500);
check("toggle off removes the object", !(await ev(p, INFO)).float);
await reload(p);
check("toggle off remembered after reload", !(await ev(p, INFO)).float);
await patch({ floaterEnabled: true }); await sleep(500);
check("toggle on brings it back", (await ev(p, INFO)).float);

// 9. picked item remembered
await patch({ theme: "plant" }); await sleep(500);
check("picked item plant shows", (await ev(p, INFO)).theme === "plant");
await patch({ theme: "vault" }); await sleep(500);
check("picked item cash restored", (await ev(p, INFO)).theme === "vault");

// 10. streaming hide and fullscreen option
await patch({ hideWhileStreaming: true }); await sleep(500);
check("hide while streaming hides the object", !(await ev(p, INFO)).float);
await patch({ hideWhileStreaming: false }); await sleep(500);
check("streaming hide off: object back", (await ev(p, INFO)).float);
await ev(p, "document.documentElement.requestFullscreen().then(()=>'ok', e=>'ERR '+e)"); await sleep(800);
const fs = await ev(p, "!!document.fullscreenElement");
check("fullscreen by default keeps the object (hideInFullscreen off)", fs !== true || (await ev(p, INFO)).float, "fullscreen=" + fs);
await ev(p, "document.fullscreenElement ? document.exitFullscreen() : 0"); await sleep(500);

// 11. popup toggle
const pop = await open("chrome-extension://" + EXT + "/popup.html");
const pc = await ev(pop, "(() => { const e = document.getElementById('floaterEnabled'); return e ? e.checked : null; })()");
check("popup has Floating object toggle, checked", pc === true, String(pc));
await ev(pop, "(() => { const e = document.getElementById('floaterEnabled'); e.checked = false; e.dispatchEvent(new Event('change')); })()"); await sleep(800);
check("popup toggle off hides object", !(await ev(p, INFO)).float && (await get("settings")).settings.floaterEnabled === false);
await ev(pop, "(() => { const e = document.getElementById('floaterEnabled'); e.checked = true; e.dispatchEvent(new Event('change')); })()"); await sleep(800);
check("popup toggle on shows object", (await ev(p, INFO)).float);
await close(pop);
const sc = await ev(st, "(() => ({ f: document.getElementById('floaterEnabled') ? true : false, fs: document.getElementById('hideFullscreen') ? true : false, old: !!document.getElementById('companionEverywhere') }))()");
check("settings has Floating object and fullscreen options; old other-websites switch removed", sc.f && sc.fs && !sc.old, JSON.stringify(sc));

// 12. SPA navigation
await ev(p, "history.pushState({}, '', '/next'); 'ok'"); await sleep(1200);
check("object stays after single-page navigation", (await ev(p, INFO)).count === 1);

await close(p);
console.log("RESULT " + pass + " passed, " + fail + " failed");
process.exit(0);
