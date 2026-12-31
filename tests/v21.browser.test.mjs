// SUPERSEDED in v2.1.1: this suite checks the old session-only widget
// (mo-time-widget) and the optional "companion on other websites" setting,
// both replaced by the always-on floating object. Their behavior is covered by
// v211.browser, v211.popup, v211.hover, and v211.onboarding. Set RUN_OLD=1 to
// run the old checks anyway (they are expected to fail on v2.1.1).
if (!process.env.RUN_OLD) { console.log("SUPERSEDED: see v211.* suites"); process.exit(0); }

// Mo Time v2.1 browser checks: small on-screen object, placement, drag, persistence,
// display modes, daily goals, remembered object choice, upgrade to cash stack.
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9336), EXT = process.env.EXT_ID || "epnpnkpekdmmpoajmmibcgmeoilicfjl";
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

const st = await open("chrome-extension://" + EXT + "/settings.html");
const msg = (m) => ev(st, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
const store = (o) => ev(st, "chrome.storage.local.set(" + JSON.stringify(o) + ")");
const get = (k) => ev(st, "chrome.storage.local.get(" + JSON.stringify(k) + ")");
const today = await ev(st, "MoTimeRules.localDateKey(new Date())");

const WINFO = "(() => { const h = document.querySelector('mo-time-widget'); if (!h) return { widget: false }; const w = h.shadowRoot.querySelector('.w'); const r = w.getBoundingClientRect(); const lbl = w.querySelector('.lbl'); const svg = w.querySelector('.art svg'); return { widget: true, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), label: lbl ? lbl.textContent : null, labelHidden: lbl ? lbl.hidden : null, theme: w.dataset.theme, anchor: w.dataset.anchor, display: w.dataset.display, art: svg ? svg.getAttribute('class') : null, polys: w.querySelectorAll('polygon').length, vw: innerWidth, vh: innerHeight }; })()";

async function session(theme = "vault") {
  const now = Date.now();
  await store({ session: { active: true, startedAt: now - 5 * 60000, endsAt: now + 20 * 60000, minutes: 25, mode: "posting", locked: false, theme } });
}
async function widgetOn(url, dark = false, size = [1280, 800]) {
  const p = await open(url);
  await p.send("Emulation.setDeviceMetricsOverride", { width: size[0], height: size[1], deviceScaleFactor: 1, mobile: false });
  await p.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  await sleep(1400);
  return p;
}

check("Manifest version is 2.1.1", (await ev(st, "chrome.runtime.getManifest().version")) === "2.1.1");

// Fresh profile default: plant (fresh install keeps choice open)
await ev(st, "chrome.storage.local.clear()");
await sleep(300);
let s = (await msg({ type: "getState" })).state;
check("Fresh install keeps the default object (plant), choice open", s.settings.theme === "plant", s.settings.theme);

// cash $0.18 today, cash stack chosen
await msg({ type: "updateSettings", patch: { theme: "vault", mode: "posting", appearance: "light", widgetDisplay: "number", hideWhileStreaming: false } });
await store({ cash: { migrated: true, legacyFocusMinutes: 0, hourlyValue: 25, days: { [today]: { focusMinutes: 0, blockedSecondsOutsideFocus: 26, blockedCount: 1 } } }, widgetPos: null });
await session("vault");
let pg = await widgetOn("https://studio.youtube.com/");
let w = await ev(pg, WINFO);
check("On-screen object is super small (40-56 px wide)", w.widget && w.w >= 40 && w.w <= 56, JSON.stringify(w));
check("On-screen object height stays small with the number (<= 64 px)", w.widget && w.h <= 64, String(w.h));
check("Cash stack at $0.18 shows several bills (6)", w.polys === 18, "polys=" + w.polys);
check("Number mode shows today's cash $0.18", w.label === "$0.18" && w.labelHidden === false, JSON.stringify(w.label));
check("Default position is bottom right and on screen", w.widget && w.x + w.w <= w.vw && w.y + w.h <= w.vh && w.x > w.vw / 2 && w.y > w.vh / 2, JSON.stringify(w));

// growth
await store({ cash: { migrated: true, legacyFocusMinutes: 150, hourlyValue: 25, days: { [today]: { focusMinutes: 0, blockedSecondsOutsideFocus: 26, blockedCount: 1 } } } });
await sleep(900);
const wBig = await ev(pg, WINFO);
check("Cash bills grow visibly as the cash grows", wBig.polys > w.polys, w.polys + " -> " + wBig.polys);
await store({ cash: { migrated: true, legacyFocusMinutes: 0, hourlyValue: 25, days: {} } });
await sleep(900);
const wZero = await ev(pg, WINFO);
check("Zero cash shows the empty outline (distinct from $0.18)", wZero.polys === 1 && wZero.label === "$0.00", JSON.stringify({ polys: wZero.polys, label: wZero.label }));
await store({ cash: { migrated: true, legacyFocusMinutes: 0, hourlyValue: 25, days: { [today]: { focusMinutes: 0, blockedSecondsOutsideFocus: 26, blockedCount: 1 } } } });
await sleep(700);

// anchors
const expect = {
  "top-left": (w) => w.x <= 12 && w.y <= 12,
  "top": (w) => Math.abs(w.x + w.w / 2 - w.vw / 2) <= 2 && w.y <= 12,
  "top-right": (w) => w.vw - (w.x + w.w) <= 12 && w.y <= 12,
  "left": (w) => w.x <= 12 && Math.abs(w.y + w.h / 2 - w.vh / 2) <= 2,
  "right": (w) => w.vw - (w.x + w.w) <= 12 && Math.abs(w.y + w.h / 2 - w.vh / 2) <= 2,
  "bottom-left": (w) => w.x <= 12 && w.vh - (w.y + w.h) <= 12,
  "bottom": (w) => Math.abs(w.x + w.w / 2 - w.vw / 2) <= 2 && w.vh - (w.y + w.h) <= 12,
  "bottom-right": (w) => w.vw - (w.x + w.w) <= 12 && w.vh - (w.y + w.h) <= 12,
};
for (const a of Object.keys(expect)) {
  await msg({ type: "setWidgetPos", pos: { anchor: a } });
  await sleep(700);
  w = await ev(pg, WINFO);
  check("Placement: " + a, w.widget && w.anchor === a && expect[a](w), JSON.stringify({ x: w.x, y: w.y, w: w.w, h: w.h, anchor: w.anchor }));
}
// settings picker sets anchor
await ev(st, "document.querySelector('#posGrid button[data-anchor=top-left]').click()");
await sleep(800);
w = await ev(pg, WINFO);
check("Settings position picker moves the object (top left)", w.anchor === "top-left" && w.x <= 12 && w.y <= 12, JSON.stringify({ x: w.x, y: w.y }));
check("Settings picker marks the chosen position", (await ev(st, "document.querySelector('#posGrid button[data-anchor=top-left]').getAttribute('aria-pressed')")) === "true");

// resize keeps anchored object on screen and in its corner
await pg.send("Emulation.setDeviceMetricsOverride", { width: 700, height: 420, deviceScaleFactor: 1, mobile: false });
await sleep(700);
w = await ev(pg, WINFO);
check("Anchored object stays in its corner after resize", w.x <= 12 && w.y <= 12 && w.vw === 700, JSON.stringify({ x: w.x, y: w.y, vw: w.vw }));

// drag
await pg.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(600);
w = await ev(pg, WINFO);
const sx = w.x + w.w / 2, sy = w.y + w.h / 2;
await pg.send("Input.dispatchMouseEvent", { type: "mousePressed", x: sx, y: sy, button: "left", clickCount: 1 });
for (let i = 1; i <= 6; i++) await pg.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: sx + i * 60, y: sy + i * 40, button: "left" });
await pg.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: sx + 360, y: sy + 240, button: "left", clickCount: 1 });
await sleep(700);
const dragged = await ev(pg, WINFO);
const savedDrag = (await get("widgetPos")).widgetPos;
check("Dragging moves the small object", dragged.x - w.x > 300 && dragged.y - w.y > 200, JSON.stringify({ from: [w.x, w.y], to: [dragged.x, dragged.y] }));
check("Dragged position is saved", savedDrag && Math.abs(savedDrag.left - dragged.x) <= 1 && Math.abs(savedDrag.top - dragged.y) <= 1, JSON.stringify(savedDrag));

// persistence across pages
await close(pg);
pg = await widgetOn("https://studio.youtube.com/video/abc/edit");
w = await ev(pg, WINFO);
check("Dragged position persists on another page", Math.abs(w.x - dragged.x) <= 1 && Math.abs(w.y - dragged.y) <= 1, JSON.stringify({ x: w.x, y: w.y }));

// resize keeps dragged object on screen
await pg.send("Emulation.setDeviceMetricsOverride", { width: 500, height: 360, deviceScaleFactor: 1, mobile: false });
await sleep(700);
w = await ev(pg, WINFO);
check("Dragged object stays fully on screen after shrinking the window", w.x >= 0 && w.y >= 0 && w.x + w.w <= w.vw && w.y + w.h <= w.vh, JSON.stringify(w));
await pg.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(500);

// persistence across sessions
await store({ session: null });
await sleep(500);
await session("vault");
await sleep(900);
w = await ev(pg, WINFO);
check("Position persists across focus sessions", w.widget && Math.abs(w.x - dragged.x) <= 1 && Math.abs(w.y - dragged.y) <= 1, JSON.stringify({ x: w.x, y: w.y }));

// display modes
await msg({ type: "updateSettings", patch: { widgetDisplay: "goal", dailyCashGoal: 0.36 } });
await sleep(800);
w = await ev(pg, WINFO);
check("% of daily cash goal: $0.18 of $0.36 shows 50%", w.label === "50%", JSON.stringify(w.label));
await ev(st, "(() => { const i = document.getElementById('dailyCashGoal'); i.value = '0.72'; i.dispatchEvent(new Event('change')); })()");
await sleep(900);
w = await ev(pg, WINFO);
check("Editing the daily cash goal updates the percentage (25%)", w.label === "25%", JSON.stringify(w.label));
await msg({ type: "updateSettings", patch: { widgetDisplay: "hidden" } });
await sleep(900);
w = await ev(pg, WINFO);
check("Hide removes the text and keeps the object", w.widget && w.labelHidden === true && w.h <= 52, JSON.stringify({ hidden: w.labelHidden, h: w.h }));
await msg({ type: "updateSettings", patch: { widgetDisplay: "number" } });
await sleep(800);

// other objects: focus minutes
await msg({ type: "updateSettings", patch: { theme: "plant", widgetDisplay: "number" } });
await store({ cash: { migrated: true, legacyFocusMinutes: 0, hourlyValue: 25, days: { [today]: { focusMinutes: 30, blockedSecondsOutsideFocus: 0, blockedCount: 0 } } } });
await sleep(900);
w = await ev(pg, WINFO);
check("Other object shows today's finished focus minutes (30m)", w.theme === "plant" && w.label === "30m", JSON.stringify({ theme: w.theme, label: w.label }));
await msg({ type: "updateSettings", patch: { widgetDisplay: "goal", dailyFocusGoal: 60 } });
await sleep(800);
w = await ev(pg, WINFO);
check("Other object % of daily focus goal: 30 of 60 shows 50%", w.label === "50%", JSON.stringify(w.label));

// remembered choice across sessions and reloads
await store({ session: null });
await msg({ type: "startSession", minutes: 25 });
await sleep(900);
w = await ev(pg, WINFO);
s = (await msg({ type: "getState" })).state;
check("Chosen object (plant) is remembered for a new session", s.settings.theme === "plant" && w.theme === "plant", JSON.stringify({ theme: s.settings.theme, shown: w.theme }));
await ev(st, "location.reload()");
await sleep(1200);
s = (await msg({ type: "getState" })).state;
check("Chosen object and display choice survive a settings reload", s.settings.theme === "plant" && s.settings.widgetDisplay === "goal", JSON.stringify({ theme: s.settings.theme, display: s.settings.widgetDisplay }));
check("Display choice is remembered in storage", (await get("settings")).settings.widgetDisplay === "goal");

// hide while streaming
await msg({ type: "updateSettings", patch: { hideWhileStreaming: true } });
await sleep(800);
w = await ev(pg, WINFO);
check("Hide while streaming still hides the on-screen object", !w.widget, JSON.stringify(w));
await msg({ type: "updateSettings", patch: { hideWhileStreaming: false } });
await close(pg);

await store({ session: null });
await close(st);
console.log(pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
