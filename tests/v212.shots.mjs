// v2.1.2 screenshots. PORT default 9371. Output: tests/output/212-shots/
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
import fs from "node:fs";
const PORT = Number(process.env.PORT || 9371), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
const OUT = new URL("./output/212-shots/", import.meta.url).pathname;
const browser = await CDP.connect(await browserWS(PORT));
async function open(url) {
  const { targetId } = await browser.send("Target.createTarget", { url });
  await sleep(2000);
  const t = (await targets(PORT)).find((x) => x.id === targetId);
  const c = await CDP.connect(t.webSocketDebuggerUrl); c.targetId = targetId;
  return c;
}
async function ev(c, e) { const r = await c.send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return "EXC " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const close = async (c) => { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} };
async function shot(c, name, clip) {
  const p = { format: "png" }; if (clip) p.clip = Object.assign({ scale: 1 }, clip);
  const r = await c.send("Page.captureScreenshot", p);
  fs.writeFileSync(OUT + name, Buffer.from(r.data, "base64"));
  console.log("saved", OUT + name);
}
const st = await open("chrome-extension://" + EXT + "/settings.html");
const store = (o) => ev(st, "chrome.storage.local.set(" + JSON.stringify(o) + ")");
const setSettings = async (patch) => {
  const s = (await ev(st, "chrome.storage.local.get('settings')")).settings || {};
  await store({ settings: Object.assign({}, s, { sites: { youtube: true, twitch: true, tiktok: true, instagram: true, x: true, facebook: true }, facebook: { ads: true, marketplace: false, marketplaceScope: "selling", messenger: false }, checkin: { enabled: true, minutes: 5, alwaysAllow: [] }, hideWhileStreaming: false }, patch) });
  await store({ session: null, checkinState: null });
  await sleep(500);
};

// 1. popup with Facebook options
await setSettings({ mode: "posting", appearance: "light" });
const pop = await open("chrome-extension://" + EXT + "/popup.html");
await ev(pop, "document.getElementById('siteOpts').open = true; document.getElementById('checkinOpts').open = true;");
await sleep(600);
const h = await ev(pop, "document.documentElement.scrollHeight");
await pop.send("Emulation.setDeviceMetricsOverride", { width: 380, height: Math.min(h, 2400), deviceScaleFactor: 2, mobile: false });
await sleep(500);
await shot(pop, "popup-facebook-options.png");
await ev(pop, "document.getElementById('siteOpts').scrollIntoView()");
await sleep(300);
await shot(pop, "popup-facebook-options-detail.png");
await close(pop);

// 2. blocked Facebook feed
const fb = await open("https://www.facebook.com/");
await fb.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await sleep(800);
console.log("feed blocked:", await ev(fb, "!!document.querySelector('mo-time-block')"));
await shot(fb, "facebook-feed-blocked.png");

// 3. composer allowed, feed hidden behind it
await ev(fb, "document.body.insertAdjacentHTML('beforeend', '<div id=\"feedWrap\" style=\"font-family:sans-serif;padding:40px\"><h2>Facebook feed</h2><div role=\"feed\"><p>Feed post 1</p><p>Feed post 2</p></div><p>Stories · Reels · People You May Know</p></div><div id=\"dlgWrap\" style=\"position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:10\"><div role=\"dialog\" aria-label=\"Create post\" style=\"width:500px;background:#fff;border-radius:12px;box-shadow:0 12px 40px rgba(0,0,0,.3);font-family:sans-serif;padding:16px\"><h2 style=\"text-align:center;margin:0 0 12px;font-size:20px\">Create post</h2><div role=\"textbox\" contenteditable=\"true\" style=\"min-height:110px;border:1px solid #ddd;border-radius:8px;padding:10px;color:#65676b\">What is on your mind?</div><div style=\"margin-top:12px;background:#1877f2;color:#fff;text-align:center;border-radius:6px;padding:8px;font-weight:600\">Post</div></div></div>')");
await sleep(1800);
console.log("composer state:", JSON.stringify(await ev(fb, "({blocked: !!document.querySelector('mo-time-block'), feed: getComputedStyle(document.getElementById('feedWrap')).visibility, dialog: getComputedStyle(document.getElementById('dlgWrap')).visibility})")));
await shot(fb, "facebook-composer-allowed.png");
await close(fb);

// 4. settings Facebook options
await ev(st, "location.reload()"); await sleep(1200);
await st.send("Emulation.setDeviceMetricsOverride", { width: 1100, height: 900, deviceScaleFactor: 1, mobile: false });
await ev(st, "document.getElementById('fbOptions').scrollIntoView({ block: 'start' })"); await sleep(400);
await shot(st, "settings-facebook-options.png");
await ev(st, "document.getElementById('h-checkin').scrollIntoView({ block: 'start' })"); await sleep(400);
await shot(st, "settings-checkin.png");

// 5. check-in prompt
await setSettings({ mode: "off" });
const rd = await open("https://www.reddit.com/");
await rd.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await ev(rd, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'reddit.com', elapsed: 360000 }))");
await rd.send("Page.reload", {}); await sleep(3000);
console.log("prompt shown:", await ev(rd, "!!document.querySelector('mo-time-checkin')"));
await shot(rd, "checkin-prompt.png");
await close(rd);

// 6. check-in block screen
await setSettings({ mode: "off" });
const rd2 = await open("https://www.reddit.com/");
await rd2.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
await ev(rd2, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: 'reddit.com', elapsed: 360000 }))");
await rd2.send("Page.reload", {}); await sleep(3000);
await ev(rd2, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=block]').click()"); await sleep(1500);
console.log("checkin block shown:", await ev(rd2, "!!document.querySelector('mo-time-block')"));
await shot(rd2, "checkin-blocked.png");
await close(rd2);

await setSettings({ mode: "posting" });
await close(st);
process.exit(0);
