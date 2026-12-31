// v2.1.3 screenshots. PORT default 9381. Output: tests/output/213-shots/
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
import fs from "node:fs";
const PORT = Number(process.env.PORT || 9381), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
const OUT = new URL("./output/213-shots/", import.meta.url).pathname;
fs.mkdirSync(OUT, { recursive: true });
const browser = await CDP.connect(await browserWS(PORT));
async function open(url) {
  const { targetId } = await browser.send("Target.createTarget", { url });
  await sleep(2000);
  const t = (await targets(PORT)).find((x) => x.id === targetId);
  const c = await CDP.connect(t.webSocketDebuggerUrl); c.targetId = targetId;
  await c.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  return c;
}
async function ev(c, e) { const r = await c.send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) return "EXC " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const close = async (c) => { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} };
async function shot(c, name) { const r = await c.send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(OUT + name, Buffer.from(r.data, "base64")); console.log("saved", OUT + name); }
const st = await open("chrome-extension://" + EXT + "/settings.html");
const store = (o) => ev(st, "chrome.storage.local.set(" + JSON.stringify(o) + ")");
const msg = (m) => ev(st, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
async function reset(patch) {
  await store({ session: null, checkinState: null, widgetPos: null });
  const s = (await msg({ type: "getState" })).state.settings;
  await store({ settings: Object.assign({}, s, { mode: "off", appearance: "system", sites: { youtube: true, twitch: true, tiktok: true, instagram: true, x: true, facebook: true }, checkin: { enabled: true, minutes: 5, alwaysAllow: [] }, hideWhileStreaming: false, distractions: Object.assign({}, s.distractions, { reddit: false }) }, patch || {}) });
  await sleep(400);
}
async function setMode(m) { const s = (await msg({ type: "getState" })).state.settings; await store({ settings: Object.assign({}, s, { mode: m }) }); await sleep(900); }
// Mock video player that looks like a watch page: colored moving picture with controls.
const PLAYER = `(() => {
  document.body.innerHTML = '<div style="font-family:-apple-system,Inter,sans-serif;background:#0f0f0f;color:#fff;min-height:100vh;padding:24px 80px;box-sizing:border-box"><div style="font-size:18px;margin-bottom:12px">youtube.com (mock watch page for Mo Time testing)</div><div id="pl" style="position:relative;width:960px;height:540px;background:#000;border-radius:12px;overflow:hidden"></div><div style="font-size:20px;font-weight:600;margin-top:14px">Sample video playing with sound</div></div>';
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; const x = cv.getContext('2d'); let n = 0;
  setInterval(() => { const g = x.createLinearGradient(0, 0, 640, 360); g.addColorStop(0, 'hsl(' + ((n += 3) % 360) + ',75%,55%)'); g.addColorStop(1, 'hsl(' + ((n + 80) % 360) + ',75%,40%)'); x.fillStyle = g; x.fillRect(0, 0, 640, 360); x.fillStyle = 'rgba(255,255,255,.9)'; x.beginPath(); x.moveTo(290, 140); x.lineTo(290, 220); x.lineTo(360, 180); x.fill(); }, 50);
  const v = document.createElement('video'); v.id = 'vid'; v.controls = true; v.loop = true; v.srcObject = cv.captureStream(20); v.style.cssText = 'width:100%;height:100%';
  document.getElementById('pl').appendChild(v);
  return v.play().then(() => ({ paused: v.paused, muted: v.muted }));
})()`;
const STATE = "(() => { const v = document.getElementById('vid'); return { blocked: !!document.querySelector('mo-time-block'), prompt: !!document.querySelector('mo-time-checkin'), paused: v && v.paused, muted: v && v.muted, t: v && +v.currentTime.toFixed(1) }; })()";

// 1. playing video before Mo Time turns on
await reset({ mode: "off" });
let c = await open("https://www.youtube.com/watch?v=mock");
console.log("playing:", JSON.stringify(await ev(c, PLAYER)));
await sleep(1500);
console.log("before:", JSON.stringify(await ev(c, STATE)));
await shot(c, "1-video-playing-before-block.png");
// 2. blocked after switching to Posting
await setMode("posting");
console.log("blocked:", JSON.stringify(await ev(c, STATE)));
await shot(c, "2-blocked-page-that-had-video.png");
// 3. unblocked: stays paused
await setMode("off");
console.log("unblocked:", JSON.stringify(await ev(c, STATE)));
await shot(c, "3-unblocked-video-stays-paused.png");
await close(c);

// 4. centered check-in
async function promptOn(patch, name, floaterCenter) {
  await reset(Object.assign({ mode: "off" }, patch || {}));
  if (floaterCenter) await store({ widgetPos: { left: 600, top: 360 } });
  const p = await open("https://www.reddit.com/");
  await ev(p, PLAYER.replace("youtube.com (mock watch page", "reddit.com (mock page"));
  await ev(p, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'reddit.com', elapsed: 365000 }))");
  await p.send("Page.reload", {});
  await sleep(2200);
  await ev(p, PLAYER.replace("youtube.com (mock watch page", "reddit.com (mock page"));
  await sleep(1800);
  console.log(name, JSON.stringify(await ev(p, STATE)));
  await shot(p, name);
  await close(p);
}
await promptOn({}, "4-centered-checkin.png");
await promptOn({ appearance: "light" }, "5-centered-checkin-light.png");
await promptOn({}, "6-centered-checkin-floater-in-center.png", true);
await store({ widgetPos: null });

// 5. check-in "Yes, block it" on Reddit
await reset({ mode: "off" });
const r = await open("https://www.reddit.com/");
await ev(r, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'reddit.com', elapsed: 365000 }))");
await r.send("Page.reload", {}); await sleep(2500);
await ev(r, PLAYER.replace("youtube.com (mock watch page", "reddit.com (mock page"));
await sleep(1500);
await ev(r, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=block]').click()");
await sleep(1500);
console.log("yes block:", JSON.stringify(await ev(r, STATE)));
await shot(r, "7-checkin-yes-block-it-video-paused.png");
await close(r);
process.exit(0);
