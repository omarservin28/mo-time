// v2.1.1 screenshots: cash tiles at several amounts, a full page, and the popup.
// PORT default 9361. Output: tests/output/211f-shots
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
import fs from "node:fs";
const PORT = Number(process.env.PORT || 9361), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
const browser = await CDP.connect(await browserWS(PORT));
async function open(url) { const { targetId } = await browser.send("Target.createTarget", { url }); await sleep(1800); const t = (await targets(PORT)).find((x) => x.id === targetId); const c = await CDP.connect(t.webSocketDebuggerUrl); c.targetId = targetId; return c; }
async function ev(c, e) { const r = await c.send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return "EXC " + (r.exceptionDetails.exception?.description || ""); return r.result.value; }
const out = new URL("./output/211f-shots", import.meta.url).pathname; fs.mkdirSync(out, { recursive: true });
const st = await open("chrome-extension://" + EXT + "/settings.html");
const today = await ev(st, "MoTimeRules.localDateKey(new Date())");
const s0 = (await ev(st, "chrome.storage.local.get('settings')")).settings;
const set = (v, extra = {}) => ev(st, "chrome.storage.local.set(" + JSON.stringify(Object.assign({ session: null, widgetPos: { anchor: "bottom-right" }, settings: Object.assign({}, s0, { theme: "vault", mode: "off", floaterEnabled: true, widgetDisplay: "number", appearance: "light", dailyCashGoal: 25 }, extra), cash: { migrated: true, hourlyValue: 25, legacyFocusMinutes: 0, days: { [today]: { focusMinutes: v / 25 * 60, blockedSecondsOutsideFocus: 0, blockedCount: 0 } } } })) + ")");
const page = await open("https://www.youtube.com/");
const RECT = "(() => { const w = document.querySelector('mo-time-float').shadowRoot.querySelector('.w').getBoundingClientRect(); return { x: w.left, y: w.top, w: w.width, h: w.height, vw: document.documentElement.clientWidth, vh: document.documentElement.clientHeight }; })()";
const tiles = [];
for (const v of [0, 0.5, 5, 12.5, 25, 60]) {
  await set(v); await sleep(900);
  const r = await ev(page, RECT);
  const x = Math.max(0, r.x - 10), y = Math.max(0, r.y - 10);
  const clip = { x, y, width: Math.min(r.w + 20, r.vw - x + 15), height: Math.min(r.h + 20, r.vh - y), scale: 2 };
  const f = out + "/cash-$" + v + ".png";
  fs.writeFileSync(f, Buffer.from((await page.send("Page.captureScreenshot", { format: "png", clip })).data, "base64"));
  tiles.push(f);
}
await set(5, { widgetDisplay: "both" }); await sleep(900);
fs.writeFileSync(out + "/full-light.png", Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
await set(5, { widgetDisplay: "both" }); await ev(st, "chrome.storage.local.set({ widgetPos: { anchor: 'bottom-left' } })"); await sleep(900);
fs.writeFileSync(out + "/full-bottom-left.png", Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
// Dark webpage, same object (appearance follows the page; no panel).
await ev(page, "document.documentElement.style.background='#0e0e10'; document.body.style.background='#0e0e10'; document.querySelectorAll('div,header,section,article').forEach(e => { e.style.background='#1f1f23'; e.style.color='#eee'; })");
await set(5, { widgetDisplay: "both", appearance: "dark" }); await sleep(900);
fs.writeFileSync(out + "/full-dark.png", Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
{ const r = await ev(page, RECT); const x = Math.max(0, r.x - 30), y = Math.max(0, r.y - 30); fs.writeFileSync(out + "/zoom-dark.png", Buffer.from((await page.send("Page.captureScreenshot", { format: "png", clip: { x, y, width: Math.min(r.w + 60, r.vw - x), height: Math.min(r.h + 60, r.vh - y), scale: 3 } })).data, "base64")); }
await ev(page, "location.reload()"); await sleep(1800);
await set(5, { widgetDisplay: "both" }); await sleep(900);
{ const r = await ev(page, RECT); const x = Math.max(0, r.x - 30), y = Math.max(0, r.y - 30); fs.writeFileSync(out + "/zoom-light.png", Buffer.from((await page.send("Page.captureScreenshot", { format: "png", clip: { x, y, width: Math.min(r.w + 60, r.vw - x), height: Math.min(r.h + 60, r.vh - y), scale: 3 } })).data, "base64")); }
// All eight objects on a light and a dark page (transparent, no card).
for (const mode of ["light", "dark"]) {
  const pg = await open("https://example.com/");
  if (mode === "dark") await ev(pg, "document.documentElement.style.background='#0e0e10'; document.body.style.background='#0e0e10'; document.body.style.color='#eee'");
  const shots = [];
  for (const th of ["vault", "plant", "pet", "city", "campfire", "rocket", "pixel", "character"]) {
    await set(th === "vault" ? 12.5 : 0, { theme: th, appearance: mode, widgetDisplay: th === "vault" ? "number" : "goal", dailyFocusGoal: 60 });
    await ev(st, "chrome.storage.local.set({ cash: " + JSON.stringify({ migrated: true, hourlyValue: 25, legacyFocusMinutes: 0, days: { [today]: { focusMinutes: 42, blockedSecondsOutsideFocus: 0, blockedCount: 0 } } }) + " })");
    await sleep(800);
    const r = await ev(pg, RECT); const x = Math.max(0, r.x - 12), y = Math.max(0, r.y - 12);
    const f = out + "/obj-" + mode + "-" + th + ".png";
    fs.writeFileSync(f, Buffer.from((await pg.send("Page.captureScreenshot", { format: "png", clip: { x, y, width: Math.min(r.w + 24, r.vw - x), height: Math.min(r.h + 24, r.vh - y), scale: 3 } })).data, "base64"));
  }
}
// Popup at its real width, full height.
const pop = await open("chrome-extension://" + EXT + "/popup.html");
await ev(pop, "document.getElementById('floatOpts').open = true");
const hgt = await ev(pop, "Math.ceil(document.documentElement.scrollHeight)");
await pop.send("Emulation.setDeviceMetricsOverride", { width: 392, height: hgt, deviceScaleFactor: 2, mobile: false }); await sleep(500);
fs.writeFileSync(out + "/popup-options.png", Buffer.from((await pop.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
// Blocked screens (opaque, static) and the explainer page.
await set(5, { mode: "posting" }); await sleep(500);
for (const [name, url] of [["blocked-twitch", "https://www.twitch.tv/"], ["blocked-ig", "https://www.instagram.com/create/select/"]]) {
  const b = await open(url); await sleep(800);
  fs.writeFileSync(out + "/" + name + ".png", Buffer.from((await b.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
}
await set(5, { mode: "off" });
{ const ob = await open("chrome-extension://" + EXT + "/onboarding.html"); fs.writeFileSync(out + "/onboarding.png", Buffer.from((await ob.send("Page.captureScreenshot", { format: "png" })).data, "base64")); }
console.log(JSON.stringify({ tiles, popupHeight: hgt }));
await set(5);
process.exit(0);
