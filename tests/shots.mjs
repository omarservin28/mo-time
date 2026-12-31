// Screenshot helper for Mo Time. Usage: node tests/shots.mjs
import fs from "node:fs";
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";

const PORT = Number(process.env.PORT || 9336);
const EXT = process.env.EXT_ID || "epnpnkpekdmmpoajmmibcgmeoilicfjl";
const OUT = new URL("./output/focus-extension-preview", import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const browser = await CDP.connect(await browserWS(PORT));

async function openPage(url) {
  const { targetId } = await browser.send("Target.createTarget", { url });
  let t;
  for (let i = 0; i < 20 && !t; i++) { await sleep(300); t = (await targets(PORT)).find((x) => x.id === targetId); }
  await sleep(1200);
  const c = await CDP.connect(t.webSocketDebuggerUrl);
  c.targetId = targetId;
  for (let i = 0; i < 30; i++) {
    const href = (await c.send("Runtime.evaluate", { expression: "location.href + '|' + document.readyState", returnByValue: true })).result.value;
    if (!href.startsWith("about:blank") && href.endsWith("|complete")) break;
    await sleep(300);
  }
  await sleep(800);
  return c;
}
async function ev(c, expr) {
  const r = await c.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
async function shot(c, name, clip) {
  const params = { format: "png", captureBeyondViewport: true };
  if (clip) params.clip = { ...clip, scale: clip.scale || 2 };
  const r = await c.send("Page.captureScreenshot", params);
  fs.writeFileSync(OUT + "/" + name, Buffer.from(r.data, "base64"));
  console.log("saved", name);
}
async function close(c) { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} }
async function metrics(c, width, height, dark, scale = 2) {
  await c.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  await c.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
  await sleep(300);
}
async function contentSize(c) {
  const r = await c.send("Runtime.evaluate", { expression: "JSON.stringify({w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight})", returnByValue: true });
  return JSON.parse(r.result.value);
}

const popup = await openPage("chrome-extension://" + EXT + "/popup.html");
const msg = (m) => ev(popup, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
const setStore = (o) => ev(popup, "chrome.storage.local.set(" + JSON.stringify(o) + ")");

async function popupShot(name, dark) {
  await popup.send("Page.reload");
  await sleep(900);
  await metrics(popup, 360, 900, dark);
  await sleep(400);
  const size2 = await contentSize(popup);
  await metrics(popup, 360, size2.h, dark);
  await sleep(300);
  await shot(popup, name, { x: 0, y: 0, width: 360, height: size2.h });
}

const only = process.argv[2] || "all";

// Idle popup, light and dark
await ev(popup, "chrome.storage.local.clear()");
await msg({ type: "updateSettings", patch: { mode: "posting", appearance: "light" } });
await popupShot("popup-light.png", false);
await msg({ type: "updateSettings", patch: { appearance: "dark" } });
await popupShot("popup-dark.png", true);

// Running session with streak
{
  const now = Date.now();
  await msg({ type: "updateSettings", patch: { appearance: "light", theme: "plant" } });
  await setStore({
    stats: { coins: 150, completedSessions: 6, completedDates: ["2026-12-25", "2026-12-26", "2026-12-27"], totalFocusMinutes: 150 },
    session: { active: true, startedAt: now - 14 * 60000, endsAt: now + 11 * 60000, minutes: 25, mode: "posting", locked: false, theme: "plant" },
  });
  await popupShot("popup-session-light.png", false);
  await msg({ type: "updateSettings", patch: { appearance: "dark" } });
  await popupShot("popup-session-dark.png", true);
}

// Settings
for (const dark of [false, true]) {
  await msg({ type: "updateSettings", patch: { appearance: dark ? "dark" : "light", schedule: { enabled: true } } });
  await setStore({ session: null });
  const st = await openPage("chrome-extension://" + EXT + "/settings.html");
  await metrics(st, 1100, 900, dark, 1.5);
  await sleep(600);
  const size = await contentSize(st);
  await shot(st, dark ? "settings-dark.png" : "settings-light.png", { x: 0, y: 0, width: 1100, height: size.h, scale: 1.5 });
  await close(st);
}

// Blocked screens
await setStore({ session: null });
await msg({ type: "updateSettings", patch: { appearance: "system", mode: "posting", schedule: { enabled: false } } });
for (const [url, name, dark] of [
  ["https://www.youtube.com/", "blocked-youtube-posting-light.png", false],
  ["https://www.tiktok.com/foryou", "blocked-tiktok-posting-dark.png", true],
]) {
  const p = await openPage(url);
  await metrics(p, 1280, 800, dark, 1.5);
  await sleep(800);
  await shot(p, name, { x: 0, y: 0, width: 1280, height: 800, scale: 1.5 });
  await close(p);
}
await msg({ type: "updateSettings", patch: { mode: "business" } });
{
  const p = await openPage("https://studio.youtube.com/");
  await metrics(p, 1280, 800, false, 1.5);
  await sleep(800);
  await shot(p, "blocked-studio-business-light.png", { x: 0, y: 0, width: 1280, height: 800, scale: 1.5 });
  await close(p);
}

// Widgets: each theme mid-session on an allowed page
await msg({ type: "updateSettings", patch: { mode: "posting" } });
const themes = ["plant", "pet", "city", "vault", "campfire", "rocket", "pixel", "character"];
for (const theme of themes) {
  const now = Date.now();
  await msg({ type: "updateSettings", patch: { theme } });
  await setStore({ cash: { migrated: true, legacyFocusMinutes: 150, hourlyValue: 25, days: {} }, session: { active: true, startedAt: now - 15 * 60000, endsAt: now + 10 * 60000, minutes: 25, mode: "posting", locked: false, theme }, widgetPos: null });
  const p = await openPage("https://studio.youtube.com/");
  await metrics(p, 1280, 800, theme === "rocket" || theme === "character" ? true : false, 1);
  await sleep(1200);
  await shot(p, "widget-" + theme + ".png", { x: 1280 - 170, y: 800 - 210, width: 170, height: 210, scale: 3 });
  if (theme === "plant") await shot(p, "widget-on-page.png", { x: 0, y: 0, width: 1280, height: 800, scale: 1.25 });
  await close(p);
}
// vault tiers
for (const [tierSessions, name] of [[1, "widget-vault-piggy.png"], [6, "widget-vault-safe.png"], [14, "widget-vault-bank.png"]]) {
  await msg({ type: "updateSettings", patch: { theme: "vault" } });
  const now = Date.now();
  await setStore({ cash: { migrated: true, legacyFocusMinutes: 150, hourlyValue: 25, days: {} }, stats: { coins: 100, completedSessions: tierSessions, completedDates: [], totalFocusMinutes: 100 }, session: { active: true, startedAt: now - 17 * 60000, endsAt: now + 8 * 60000, minutes: 25, mode: "posting", locked: false, theme: "vault" } });
  const p = await openPage("https://studio.youtube.com/");
  await metrics(p, 1280, 800, false, 1);
  await sleep(1000);
  await shot(p, name, { x: 1280 - 170, y: 800 - 210, width: 170, height: 210, scale: 3 });
  await close(p);
}

await ev(popup, "chrome.storage.local.clear()");
await close(popup);
process.exit(0);
