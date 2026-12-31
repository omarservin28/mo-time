// Mo Time browser tests. Requires Chrome with remote debugging on PORT (default 9336),
// Mo Time loaded, and the social hosts mapped to the local mock server on 127.0.0.1:8088.
// Run: node tests/browser.test.mjs
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";

const PORT = Number(process.env.PORT || 9336);
const EXT = process.env.EXT_ID || "epnpnkpekdmmpoajmmibcgmeoilicfjl";
const results = [];
function check(name, cond, detail = "") {
  results.push({ name, pass: !!cond, detail });
  console.log((cond ? "PASS " : "FAIL ") + name + (detail ? "  -- " + detail : ""));
}

const browser = await CDP.connect(await browserWS(PORT));

async function openPage(url) {
  const { targetId } = await browser.send("Target.createTarget", { url });
  let t;
  for (let i = 0; i < 20 && !t; i++) {
    await sleep(300);
    t = (await targets(PORT)).find((x) => x.id === targetId);
  }
  if (!t) throw new Error("target not found for " + url);
  await sleep(1500);
  const c = await CDP.connect(t.webSocketDebuggerUrl);
  c.targetId = targetId;
  for (let i = 0; i < 30; i++) {
    const href = await evalJs(c, "location.href + '|' + document.readyState");
    if (!href.startsWith("about:blank") && href.endsWith("|complete")) break;
    await sleep(300);
  }
  await sleep(600);
  return c;
}
async function evalJs(c, expr) {
  const r = await c.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}
async function closePage(c) { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} c.close(); }

const popup = await openPage("chrome-extension://" + EXT + "/popup.html");
const msg = (m) => evalJs(popup, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
const storage = (obj) => evalJs(popup, "chrome.storage.local.set(" + JSON.stringify(obj) + ")");
const getStorage = () => evalJs(popup, "chrome.storage.local.get(null)");

async function reset() {
  await evalJs(popup, "chrome.storage.local.clear()");
  await sleep(300);
  await msg({ type: "getState" });
  await msg({ type: "updateSettings", patch: { mode: "posting" } });
}

const overlayInfo = "(() => {\n  const h = document.querySelector('mo-time-block');\n  if (!h) return { blocked: false };\n  const r = h.shadowRoot;\n  const a = r.querySelector('a.primary');\n  return { blocked: true, title: (r.querySelector('h1')||{}).textContent, eyebrow: (r.querySelector('.eyebrow')||{}).textContent, link: a ? a.getAttribute('href') : null, linkText: a ? a.textContent : null, foot: (r.querySelector('.foot')||{}).textContent };\n})()";
const widgetInfo = "(() => {\n  const h = document.querySelector('mo-time-float'); // v2.1.1: the always-on floating object replaced the session widget\n  if (!h) return { widget: false };\n  const w = h.shadowRoot.querySelector('.w');\n  const rc = w.getBoundingClientRect();\n  const svg = h.shadowRoot.querySelector('.art svg');\n  return { widget: true, time: h.shadowRoot.querySelector('.lbl') ? h.shadowRoot.querySelector('.lbl').textContent : null, stage: null, left: w.style.left, top: w.style.top, art: svg ? svg.getAttribute('class') : null, right: w.style.right, bottom: w.style.bottom, rect: { x: rc.x, y: rc.y, w: rc.width, h: rc.height } };\n})()";

async function pageState(url) {
  let c = await openPage(url);
  for (let tries = 0; tries < 3; tries++) {
    const href = await evalJs(c, "location.href");
    if (!href.startsWith("chrome-error://")) break;
    await closePage(c);
    await sleep(800);
    c = await openPage(url);
  }
  const o = await evalJs(c, overlayInfo);
  const w = await evalJs(c, widgetInfo);
  const href = await evalJs(c, "location.href");
  const errtext = await evalJs(c, "document.body ? document.body.innerText.slice(0, 200) : ''");
  await closePage(c);
  return { ...o, ...w, href, errtext };
}

await reset();

let st = await pageState("https://www.youtube.com/");
check("Posting mode blocks YouTube home", st.blocked && /YouTube feed is paused/.test(st.title), JSON.stringify(st));
st = await pageState("https://www.youtube.com/shorts/abc");
check("Posting mode blocks YouTube Shorts", st.blocked);
st = await pageState("https://www.youtube.com/watch?v=abc");
check("Posting mode blocks YouTube watch page", st.blocked);
st = await pageState("https://studio.youtube.com/");
check("Posting mode allows YouTube Studio", !st.blocked, JSON.stringify(st));
st = await pageState("https://www.youtube.com/upload");
check("Posting mode allows YouTube upload", !st.blocked);
st = await pageState("https://dashboard.twitch.tv/");
check("Posting mode allows Twitch dashboard", !st.blocked);
st = await pageState("https://www.twitch.tv/");
check("Posting mode blocks Twitch home", st.blocked && st.link === "https://dashboard.twitch.tv/", JSON.stringify(st) + " ERRTEXT " + (st.errtext || ""));
st = await pageState("https://www.tiktok.com/foryou");
check("Posting mode blocks TikTok For You", st.blocked && st.link === "https://www.tiktok.com/tiktokstudio/upload");
st = await pageState("https://www.tiktok.com/tiktokstudio/upload");
check("Posting mode allows TikTok Studio upload", !st.blocked);
st = await pageState("https://www.instagram.com/reels/");
check("Posting mode blocks Instagram Reels, no web posting link", st.blocked && !st.link);
st = await pageState("https://www.instagram.com/accounts/login/");
check("Posting mode allows Instagram login", !st.blocked);
st = await pageState("https://x.com/home");
check("Posting mode blocks X home", st.blocked && st.link === "https://x.com/compose/post");
st = await pageState("https://x.com/compose/post");
check("Posting mode allows X compose", !st.blocked);
st = await pageState("https://twitter.com/home");
check("Posting mode blocks twitter.com", st.blocked);

// SPA navigation
{
  const y = await openPage("https://www.youtube.com/upload");
  check("SPA: upload page starts unblocked", !(await evalJs(y, overlayInfo)).blocked);
  await evalJs(y, "history.pushState({}, '', '/shorts/spa-test')");
  await sleep(900);
  check("SPA: pushState to Shorts shows blocked screen", (await evalJs(y, overlayInfo)).blocked);
  await evalJs(y, "history.pushState({}, '', '/upload')");
  await sleep(900);
  check("SPA: pushState back to upload removes blocked screen", !(await evalJs(y, overlayInfo)).blocked);
  await evalJs(y, "history.pushState({}, '', '/shorts/again'); history.back()");
  await sleep(1300);
  const after = await evalJs(y, "location.pathname");
  check("SPA: back navigation re-evaluates", (await evalJs(y, overlayInfo)).blocked === (after !== "/upload"), "path=" + after);
  await closePage(y);
}

// Business mode
await msg({ type: "updateSettings", patch: { mode: "business" } });
st = await pageState("https://studio.youtube.com/");
check("Business mode blocks YouTube Studio", st.blocked && /paused$/.test(st.title) && st.link === null, JSON.stringify(st));
st = await pageState("https://dashboard.twitch.tv/");
check("Business mode blocks Twitch dashboard", st.blocked);

// Off mode
await msg({ type: "updateSettings", patch: { mode: "off" } });
st = await pageState("https://www.youtube.com/");
check("Off mode blocks nothing", !st.blocked);

// Per-site switch
await msg({ type: "updateSettings", patch: { mode: "posting", sites: { youtube: false } } });
st = await pageState("https://www.youtube.com/");
check("Site switch off leaves YouTube unblocked", !st.blocked);
st = await pageState("https://www.tiktok.com/");
check("Other sites still blocked when YouTube is off", st.blocked);
await msg({ type: "updateSettings", patch: { sites: { youtube: true } } });

// Live update of open tab
{
  const c = await openPage("https://www.youtube.com/");
  check("Live tab blocked in posting mode", (await evalJs(c, overlayInfo)).blocked);
  await msg({ type: "updateSettings", patch: { mode: "off" } });
  await sleep(700);
  check("Live tab unblocks when mode set to Off", !(await evalJs(c, overlayInfo)).blocked);
  await msg({ type: "updateSettings", patch: { mode: "posting" } });
  await sleep(700);
  check("Live tab re-blocks when mode set to Posting", (await evalJs(c, overlayInfo)).blocked);
  await closePage(c);
}

// Schedule
{
  const d = new Date();
  const hh = (n) => String(n).padStart(2, "0");
  const start = hh(d.getHours()) + ":00";
  const endH = (d.getHours() + 1) % 24;
  let end = hh(endH) + ":00";
  if (end === start) end = hh((endH + 1) % 24) + ":00";
  await msg({ type: "updateSettings", patch: { mode: "off", schedule: { enabled: true, days: [0,1,2,3,4,5,6], start, end, mode: "business" } } });
  const s = await msg({ type: "getState" });
  check("Schedule active now makes effective mode business", s.state.effective.mode === "business" && s.state.effective.source === "schedule", JSON.stringify(s.state.effective) + " window " + start + "-" + end);
  st = await pageState("https://studio.youtube.com/");
  check("Scheduled business mode blocks Studio", st.blocked && /schedule/i.test(st.foot || ""), st.foot);
  await msg({ type: "updateSettings", patch: { schedule: { enabled: false }, mode: "posting" } });
}

// Focus session widget
await reset();
{
  const c = await openPage("https://studio.youtube.com/");
  check("Floating object shows before a session (always on in v2.1.1)", (await evalJs(c, widgetInfo)).widget);
  const r = await msg({ type: "startSession", minutes: 25 });
  check("Start session ok", r.ok);
  await sleep(900);
  let w = await evalJs(c, widgetInfo);
  check("Floating object shows during session (small: 60-140 px wide)", w.widget && w.rect.w <= 140 && w.rect.w >= 60, JSON.stringify(w));
  check("Widget uses selected theme art", w.art === "mt-art mt-art-plant", w.art);

  if (w.widget) {
    const before = w;
    const sx = before.rect.x + before.rect.w / 2, sy = before.rect.y + before.rect.h / 2;
    await c.send("Input.dispatchMouseEvent", { type: "mousePressed", x: sx, y: sy, button: "left", clickCount: 1 });
    for (let i = 1; i <= 5; i++) await c.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: sx - i * 20, y: sy - i * 10, button: "left" });
    await c.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: sx - 100, y: sy - 50, button: "left", clickCount: 1 });
    await sleep(500);
    w = await evalJs(c, widgetInfo);
    const saved = (await getStorage()).widgetPos;
    check("Floating object is draggable; it snaps to a corner/edge and the anchor is saved", w.widget && saved && typeof saved.anchor === "string", JSON.stringify({ before: before.rect.x, after: w.rect.x, saved }));
  }

  await msg({ type: "updateSettings", patch: { hideWhileStreaming: true } });
  await sleep(700);
  check("Hide while streaming removes widget", !(await evalJs(c, widgetInfo)).widget);
  await msg({ type: "updateSettings", patch: { hideWhileStreaming: false } });
  await sleep(700);
  check("Widget returns when hide is off", (await evalJs(c, widgetInfo)).widget);

  await msg({ type: "updateSettings", patch: { theme: "vault" } });
  await sleep(400);
  w = await evalJs(c, widgetInfo);
  check("Changing the chosen object updates the on-screen object", w.art === "mt-art mt-art-vault", w.art);
  await msg({ type: "updateSettings", patch: { theme: "plant" } });

  const e = await msg({ type: "endSessionEarly" });
  await sleep(700);
  const store = await getStorage();
  check("End early stops session", e.ok && !store.session);
  check("End early gives no reward", !store.stats || (store.stats.coins === 0 && store.stats.completedSessions === 0), JSON.stringify(store.stats));
  check("Floating object stays after early end (always on)", (await evalJs(c, widgetInfo)).widget);

  const now = Date.now();
  await storage({ session: { active: true, startedAt: now - 26 * 60000, endsAt: now - 60000, minutes: 25, mode: "posting", locked: false, theme: "vault" } });
  const g = await msg({ type: "getState" });
  check("Finished session is rewarded once", g.state.session === null && g.state.stats.coins === 25 && g.state.stats.completedSessions === 1, JSON.stringify(g.state.stats));
  const g2 = await msg({ type: "getState" });
  check("Reward is not duplicated on later reads", g2.state.stats.coins === 25);
  check("Streak becomes 1 after first completed session", g2.state.streak === 1, "streak=" + g2.state.streak);
  await sleep(700);
  check("Floating object stays after completion (always on)", (await evalJs(c, widgetInfo)).widget);
  await closePage(c);

  const badge = await evalJs(popup, "chrome.action.getBadgeText({})");
  check("Extension icon badge shows streak", badge === "1", "badge=" + badge);
}

// Lock
await reset();
{
  await msg({ type: "updateSettings", patch: { lockSessions: true, mode: "posting" } });
  await msg({ type: "startSession", minutes: 15 });
  const e = await msg({ type: "endSessionEarly" });
  check("Locked session cannot be ended early", !e.ok, e.error);
  const m = await msg({ type: "updateSettings", patch: { mode: "off" } });
  check("Locked session refuses switching to Off", !m.ok, m.error);
  const site = await msg({ type: "updateSettings", patch: { sites: { tiktok: false } } });
  check("Locked session refuses turning a site off", !site.ok, site.error);
  const stronger = await msg({ type: "updateSettings", patch: { mode: "business" } });
  check("Locked session allows switching to stronger Business mode", stronger.ok);

  let stopped = false;
  try {
    const swTarget = (await targets(PORT)).find((t) => t.type === "service_worker" && t.url.includes(EXT));
    if (swTarget) {
      await browser.send("Target.closeTarget", { targetId: swTarget.id });
      stopped = true;
    }
  } catch (err) { console.log("SW stop error", err.message); }
  await sleep(1200);
  const swAfter = (await targets(PORT)).find((t) => t.type === "service_worker" && t.url.includes(EXT));
  console.log("service worker stop requested:", stopped, "| worker target present after stop:", !!swAfter);

  const g = await msg({ type: "getState" });
  check("Locked session persists across service worker restart", g.state.session && g.state.session.locked === true && g.state.settings.mode === "business", JSON.stringify({ session: g.state.session, mode: g.state.settings.mode }));
  const e2 = await msg({ type: "endSessionEarly" });
  check("Lock still enforced after restart", !e2.ok);
  const sess = (await getStorage()).session;
  await storage({ session: Object.assign({}, sess, { endsAt: Date.now() - 1000 }) });
  const g3 = await msg({ type: "getState" });
  check("Locked session completes at end and unlocks", g3.state.session === null);
  const off = await msg({ type: "updateSettings", patch: { mode: "off" } });
  check("Mode can be changed after locked session ends", off.ok);
}

// Network
{
  const reqs = [];
  popup.listeners.push((m) => { if (m.method === "Network.requestWillBeSent") reqs.push(m.params.request.url); });
  await popup.send("Network.enable");
  await popup.send("Page.reload");
  await sleep(1500);
  const external = reqs.filter((u) => !u.startsWith("chrome-extension://"));
  check("Popup makes no external network requests", external.length === 0, JSON.stringify(reqs));
}

await reset();
const failed = results.filter((r) => !r.pass);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " browser checks passed");
process.exit(failed.length ? 1 : 0);
