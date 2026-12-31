// Mo Time v2.1.2 browser checks: Facebook rules, options, migration, check-in.
// PORT (default 9371). Facebook hosts mapped to the local mock server.
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9371), EXT = process.env.EXT_ID || "epnpnkpekdmmpoajmmibcgmeoilicfjl";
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
let st = await open("chrome-extension://" + EXT + "/settings.html");
const msg = (m) => ev(st, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
const store = (o) => ev(st, "chrome.storage.local.set(" + JSON.stringify(o) + ")");
const get = (k) => ev(st, "chrome.storage.local.get(" + JSON.stringify(k) + ")");
const BLOCKED = "!!document.querySelector('mo-time-block')";
const COMPOSER_HTML = "document.body.insertAdjacentHTML('beforeend', '<div id=\"feedWrap\"><div role=\"feed\">FEED POSTS</div><div>Stories People You May Know</div></div><div id=\"dlgWrap\"><div role=\"dialog\" aria-label=\"Create post\"><h2>Create post</h2><div role=\"textbox\" contenteditable=\"true\" id=\"composerBox\">What is on your mind?</div><button>Post</button></div></div>')";

async function reset(patch) {
  await store({ session: null, checkinState: null });
  const s = (await msg({ type: "getState" })).state.settings;
  const next = Object.assign({}, s, { mode: "posting", sites: { youtube: true, twitch: true, tiktok: true, instagram: true, x: true, facebook: true }, facebook: { ads: true, marketplace: false, marketplaceScope: "selling", messenger: false }, checkin: { enabled: true, minutes: 5, alwaysAllow: [] }, hideWhileStreaming: false, distractions: Object.assign({}, s.distractions, { reddit: false }) }, patch || {});
  await store({ settings: next });
  await sleep(400);
}
async function isBlocked(url) {
  const c = await open(url);
  const b = await ev(c, BLOCKED);
  const href = await ev(c, "location.href");
  await close(c);
  return { b, href };
}

async function reenable() {
  const { targetId } = await browser.send("Target.createTarget", { url: "chrome://extensions" });
  await sleep(1500);
  const sx = await browser.send("Target.attachToTarget", { targetId, flatten: true });
  await browser.send("Runtime.evaluate", { expression: "new Promise(res => chrome.management.setEnabled('" + EXT + "', true, () => res(1)))", awaitPromise: true, returnByValue: true }, sx.sessionId);
  await browser.send("Target.closeTarget", { targetId });
  await sleep(1500);
}
// ---- migration from 2.1.1 -------------------------------------------------
await store({ settings: { mode: "business", sites: { youtube: false, twitch: true, tiktok: true, instagram: true, x: true }, distractions: { facebook: true, reddit: true }, theme: "vault" }, stats: { coins: 7, completedSessions: 3, completedDates: [], totalFocusMinutes: 75 }, facebookSiteMigrated: false, checkinState: null, session: null });
await ev(st, "chrome.runtime.reload()").catch(() => {});
await sleep(2500);
await close(st);
await reenable();
st = await open("chrome-extension://" + EXT + "/settings.html");
let mig = await get(["settings", "stats", "facebookSiteMigrated"]);
check("upgrade keeps mode, other site switches, other distractions, theme", mig.settings.mode === "business" && mig.settings.sites.youtube === false && mig.settings.distractions.reddit === true && mig.settings.theme === "vault", JSON.stringify(mig.settings));
check("upgrade keeps progress", mig.stats && mig.stats.coins === 7 && mig.stats.totalFocusMinutes === 75, JSON.stringify(mig.stats));
check("old Facebook distraction ON migrates to Facebook site ON with Ads/Marketplace/Messenger off", mig.settings.sites.facebook === true && mig.settings.facebook.ads === false && !mig.settings.facebook.marketplace && !mig.settings.facebook.messenger && !mig.settings.distractions.facebook, JSON.stringify(mig.settings.facebook));
check("migration flag stored", mig.facebookSiteMigrated === true);
let reg = await ev(st, "chrome.scripting.getRegisteredContentScripts().then(l => l.map(s => s.id))");
check("old Facebook distraction script not registered", Array.isArray(reg) && !reg.includes("mo-time-distraction-facebook"), JSON.stringify(reg));
let fb = await isBlocked("https://www.facebook.com/");
check("migrated (old distraction on): Facebook feed blocked in Business mode", fb.b === true, fb.href);
fb = await isBlocked("https://adsmanager.facebook.com/adsmanager/manage/campaigns");
check("migrated (old distraction on): Ads stay blocked as before", fb.b === true, fb.href);

await store({ settings: { mode: "posting", sites: { youtube: true, twitch: true, tiktok: true, instagram: true, x: true }, distractions: { facebook: false } }, facebookSiteMigrated: false });
await ev(st, "chrome.runtime.reload()").catch(() => {});
await sleep(2500);
await close(st);
await reenable();
st = await open("chrome-extension://" + EXT + "/settings.html");
mig = await get(["settings"]);
check("old Facebook distraction OFF migrates to Facebook site ON with default options (Ads on)", mig.settings.sites.facebook === true && mig.settings.facebook.ads === true, JSON.stringify(mig.settings.facebook));

// ---- settings and popup UI ------------------------------------------------
await reset();
await ev(st, "location.reload()"); await sleep(1200);
check("Settings lists 6 site switches including Facebook", (await ev(st, "document.querySelectorAll('#sites input[data-site]').length")) === 6 && (await ev(st, "!!document.querySelector('#sites input[data-site=facebook]')")));
check("Settings shows 8 other-distraction switches (Facebook moved out)", (await ev(st, "document.querySelectorAll('#distractions input').length")) === 8);
check("Settings has Meta Ads, Marketplace, Messenger, scope, check-in controls", await ev(st, "['fbAds','fbMarketplace','fbMessenger','fbScope','checkinEnabled','checkinMinutes'].every(id => !!document.getElementById(id))"));
check("Settings defaults: Ads on, Marketplace off, Messenger off, check-in on, 5 min", await ev(st, "document.getElementById('fbAds').checked && !document.getElementById('fbMarketplace').checked && !document.getElementById('fbMessenger').checked && document.getElementById('checkinEnabled').checked && document.querySelector('#checkinMinutes button[aria-pressed=true]').dataset.min === '5'"));
await ev(st, "document.getElementById('fbMarketplace').click()"); await sleep(600);
await ev(st, "document.querySelector('#fbScope button[data-scope=full]').click()"); await sleep(600);
let s1 = (await msg({ type: "getState" })).state.settings;
check("Settings: Marketplace on + Full Marketplace saved", s1.facebook.marketplace === true && s1.facebook.marketplaceScope === "full", JSON.stringify(s1.facebook));
await ev(st, "document.getElementById('fbMessenger').click()"); await sleep(600);
await ev(st, "document.querySelector('#checkinMinutes button[data-min=\"3\"]').click()"); await sleep(600);
s1 = (await msg({ type: "getState" })).state.settings;
check("Settings: Messenger on and check-in 3 min saved", s1.facebook.messenger === true && s1.checkin.minutes === 3, JSON.stringify({ f: s1.facebook, c: s1.checkin }));

const pop = await open("chrome-extension://" + EXT + "/popup.html");
await sleep(800);
check("Popup dropdown has six site switches incl. Facebook", (await ev(pop, "document.querySelectorAll('#siteSwitches input[data-site]').length")) === 6);
check("Popup dropdown has Facebook options and check-in controls", await ev(pop, "document.querySelectorAll('#fbOpts input[data-fb]').length === 3 && !!document.getElementById('fbScope') && !!document.getElementById('checkinEnabled') && document.querySelectorAll('#checkinMinutes button').length === 7"));
check("Popup labels are plain", await ev(pop, "/Marketplace .for resellers./.test(document.getElementById('fbOpts').textContent) && /Messenger .for business chats./.test(document.getElementById('fbOpts').textContent)"));
await ev(pop, "document.querySelector('#siteOpts').open = true; document.querySelector('#fbOpts input[data-fb=messenger]').click()"); await sleep(700);
s1 = (await msg({ type: "getState" })).state.settings;
check("Popup: Messenger toggle saves", s1.facebook.messenger === false);
await ev(pop, "document.querySelector('#siteSwitches input[data-site=facebook]').click()"); await sleep(700);
s1 = (await msg({ type: "getState" })).state.settings;
check("Popup: Facebook site switch turns Facebook off", s1.sites.facebook === false);
await close(pop);

// ---- Facebook pages by mode ------------------------------------------------
await reset();
const cases = [
  ["https://www.facebook.com/", true, "home feed blocked in Posting"],
  ["https://www.facebook.com/watch", true, "Watch blocked in Posting"],
  ["https://www.facebook.com/reel/123", true, "Reel blocked in Posting"],
  ["https://www.facebook.com/stories/", true, "Stories blocked in Posting"],
  ["https://www.facebook.com/gaming/", true, "Gaming blocked in Posting"],
  ["https://www.facebook.com/groups/feed/", true, "Groups feed blocked in Posting"],
  ["https://www.facebook.com/zuck", true, "other profile blocked in Posting"],
  ["https://www.facebook.com/marketplace/", true, "Marketplace blocked in Posting (option off)"],
  ["https://www.facebook.com/messages/", true, "Messenger blocked in Posting (option off)"],
  ["https://www.messenger.com/", true, "messenger.com blocked in Posting (option off)"],
  ["https://business.facebook.com/latest/composer", false, "Business Suite composer allowed in Posting"],
  ["https://business.facebook.com/latest/home", false, "Business Suite home allowed in Posting"],
  ["https://adsmanager.facebook.com/adsmanager/manage/campaigns", false, "Ads Manager allowed in Posting"],
  ["https://www.facebook.com/login/", false, "login allowed in Posting"],
];
for (const [u, want, name] of cases) { const r = await isBlocked(u); check(name, r.b === want, r.href + " blocked=" + r.b); }
{
  const c = await open("https://www.facebook.com/");
  const txt = await ev(c, "document.querySelector('mo-time-block').shadowRoot.textContent");
  check("Facebook blocked screen says feed is paused and mentions Business Suite", /Facebook feed is paused/.test(txt) && /Business Suite/.test(txt), txt.slice(0, 160));
  const anim = await ev(c, "getComputedStyle(document.querySelector('mo-time-block').shadowRoot.querySelector('.card')).animationName");
  check("Facebook blocked screen is static", anim === "none", String(anim));
  await close(c);
}

// composer opens after page load
{
  const c = await open("https://www.facebook.com/");
  check("composer test: feed blocked before composer opens", (await ev(c, BLOCKED)) === true);
  await ev(c, COMPOSER_HTML);
  await sleep(1500);
  const r = await ev(c, "({blocked: " + BLOCKED + ", feed: getComputedStyle(document.getElementById('feedWrap')).visibility, dlg: getComputedStyle(document.getElementById('dlgWrap')).visibility, shield: !!document.querySelector('mo-time-fb-shield')})");
  check("composer opened after load: blocked screen steps aside", r.blocked === false, JSON.stringify(r));
  check("composer opened after load: feed behind is hidden, composer visible", r.feed === "hidden" && r.dlg === "visible" && r.shield === true, JSON.stringify(r));
  await ev(c, "document.getElementById('dlgWrap').remove()");
  await sleep(1500);
  const r2 = await ev(c, "({blocked: " + BLOCKED + ", feed: getComputedStyle(document.getElementById('feedWrap')).visibility, shield: !!document.querySelector('mo-time-fb-shield')})");
  check("composer closed: feed blocked again and restored", r2.blocked === true && r2.feed !== "hidden" && r2.shield === false, JSON.stringify(r2));
  await close(c);
}
{
  const c = await open("https://www.facebook.com/watch");
  await ev(c, "document.body.insertAdjacentHTML('beforeend', '<div role=\"dialog\" aria-label=\"Create post\"><h2>Create post</h2><div role=\"textbox\" contenteditable=\"true\">x</div></div>')");
  await sleep(1400);
  check("Watch stays blocked even if a composer-like dialog exists", (await ev(c, BLOCKED)) === true);
  await close(c);
}

{
  const c = await open("https://www.facebook.com/");
  await ev(c, "document.body.insertAdjacentHTML('beforeend', '<div id=\"entryWrap\"><div role=\"button\" tabindex=\"0\">What is on your mind?</div></div><div role=\"feed\" id=\"feedOnly\">FEED</div><div aria-label=\"Stories\" id=\"storiesOnly\">STORIES</div>')");
  await ev(c, "document.querySelector('#entryWrap [role=button]').textContent = \"What's on your mind?\"");
  await sleep(1500);
  const r = await ev(c, "({blocked: " + BLOCKED + ", feed: getComputedStyle(document.getElementById('feedOnly')).visibility, stories: getComputedStyle(document.getElementById('storiesOnly')).visibility, entry: getComputedStyle(document.getElementById('entryWrap')).visibility})");
  check("composer entry on the feed: page usable, feed and Stories hidden", r.blocked === false && r.feed === "hidden" && r.stories === "hidden" && r.entry !== "hidden", JSON.stringify(r));
  await close(c);
  const c2 = await open("https://www.facebook.com/");
  check("no composer entry on the feed: blocked screen stays", (await ev(c2, BLOCKED)) === true);
  await close(c2);
}

await reset({ facebook: { marketplace: true, marketplaceScope: "selling", messenger: true } });
for (const [u, want, name] of [
  ["https://www.facebook.com/marketplace/selling/", false, "Selling only: your listings open"],
  ["https://www.facebook.com/marketplace/create/item", false, "Selling only: create listing open"],
  ["https://www.facebook.com/marketplace/", true, "Selling only: Marketplace browsing blocked"],
  ["https://www.facebook.com/marketplace/item/123", true, "Selling only: item page blocked"],
  ["https://www.facebook.com/messages/t/55", false, "Messenger on: facebook.com/messages open"],
  ["https://www.messenger.com/t/55", false, "Messenger on: messenger.com open"],
  ["https://www.facebook.com/", true, "Messenger on: home feed still blocked"],
]) { const r = await isBlocked(u); check(name, r.b === want, r.href + " blocked=" + r.b); }
await reset({ facebook: { marketplace: true, marketplaceScope: "full", messenger: false } });
{ const r = await isBlocked("https://www.facebook.com/marketplace/item/123"); check("Full Marketplace: item page open", r.b === false, r.href); }

await reset({ mode: "business" });
for (const [u, want, name] of [
  ["https://www.facebook.com/", true, "Business: home feed blocked"],
  ["https://business.facebook.com/latest/composer", true, "Business: Business Suite blocked"],
  ["https://www.facebook.com/login/", true, "Business: login blocked"],
  ["https://adsmanager.facebook.com/adsmanager/manage/campaigns", false, "Business: Ads Manager open (Ads on by default)"],
  ["https://www.facebook.com/marketplace/selling/", true, "Business: Marketplace blocked (option off)"],
  ["https://www.messenger.com/", true, "Business: Messenger blocked (option off)"],
]) { const r = await isBlocked(u); check(name, r.b === want, r.href + " blocked=" + r.b); }
await reset({ mode: "business", facebook: { ads: true, marketplace: true, marketplaceScope: "selling", messenger: true } });
for (const [u, want, name] of [
  ["https://www.facebook.com/marketplace/selling/", false, "Business: Selling only open when Marketplace on"],
  ["https://www.messenger.com/", false, "Business: Messenger open when on"],
  ["https://www.facebook.com/", true, "Business: feed still blocked with options on"],
]) { const r = await isBlocked(u); check(name, r.b === want, r.href + " blocked=" + r.b); }
await reset({ mode: "off" });
for (const u of ["https://www.facebook.com/", "https://www.facebook.com/watch", "https://www.messenger.com/"]) { const r = await isBlocked(u); check("Off: " + u + " not blocked", r.b === false, r.href); }
await reset({ sites: { facebook: false } });
{ const r = await isBlocked("https://www.facebook.com/"); check("Facebook switch off: feed not blocked in Posting", r.b === false, r.href); }

// ---- check-in --------------------------------------------------------------
const PROMPT = "!!document.querySelector('mo-time-checkin')";
async function aged(url, ms) {
  const c = await open(url);
  await ev(c, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: location.hostname.replace(/^(www|m|web)\\./, ''), elapsed: " + ms + " }))");
  await c.send("Page.reload", {}); await sleep(2600);
  return c;
}
const setTimer = (c, site, ms) => ev(c, "sessionStorage.setItem('moTimeCheckinTimer', JSON.stringify({ site: '" + site + "', elapsed: " + ms + " }))");
await reset({ mode: "off" });
{
  const c = await open("https://www.reddit.com/");
  check("check-in: not shown on page load", (await ev(c, PROMPT)) === false);
  await close(c);
  const a = await aged("https://www.reddit.com/", 4 * 60000);
  check("check-in: not shown before 5 minutes on Reddit", (await ev(a, PROMPT)) === false);
  await close(a);
  const b = await aged("https://www.reddit.com/", 5 * 60000 + 5000);
  const shown = await ev(b, PROMPT);
  const txt = shown ? await ev(b, "document.querySelector('mo-time-checkin').shadowRoot.textContent") : "";
  check("check-in: shown after 5 minutes on Reddit (category off, not blocked)", shown === true, txt.slice(0, 120));
  check("check-in: has the three buttons and Always allow", /Getting distracted\?/.test(txt) && /Yes, block it/.test(txt) && /No, it's work/.test(txt) && /Remind me later/.test(txt) && /Always allow Reddit/.test(txt));
  await ev(b, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=later]').click()"); await sleep(900);
  let cs = (await get("checkinState")).checkinState;
  check("Remind me later: prompt closes and snoozes Reddit about 5 minutes", (await ev(b, PROMPT)) === false && cs && cs.snooze["dist:reddit"] > Date.now() + 4 * 60000, JSON.stringify(cs));
  await setTimer(b, "reddit.com", 600000);
  await b.send("Page.reload", {}); await sleep(2600);
  check("Remind me later: no prompt during the snooze even after more time", (await ev(b, PROMPT)) === false);
  await store({ checkinState: { blocks: {}, snooze: { "dist:reddit": Date.now() - 1000 }, workToday: {} } }); await sleep(1500);
  check("Remind me later: asks again after the interval", (await ev(b, PROMPT)) === true);
  await ev(b, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=work]').click()"); await sleep(900);
  cs = (await get("checkinState")).checkinState;
  const today = await ev(st, "MoTimeRules.localDateKey(new Date())");
  check("No, it's work: remembered for today", cs && cs.workToday["dist:reddit"] === today, JSON.stringify(cs));
  await setTimer(b, "reddit.com", 900000);
  await b.send("Page.reload", {}); await sleep(2600);
  check("No, it's work: no prompt again today", (await ev(b, PROMPT)) === false);
  await close(b);
}
await reset({ mode: "off" });
{
  const b = await aged("https://www.reddit.com/", 6 * 60000);
  await ev(b, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=always]').click()"); await sleep(900);
  s1 = (await msg({ type: "getState" })).state.settings;
  check("Always allow: saved in settings", s1.checkin.alwaysAllow.includes("dist:reddit"), JSON.stringify(s1.checkin));
  await setTimer(b, "reddit.com", 900000);
  await b.send("Page.reload", {}); await sleep(2600);
  check("Always allow: no prompt after reload", (await ev(b, PROMPT)) === false);
  await close(b);
}
await reset({ mode: "off" });
{
  const b = await aged("https://www.reddit.com/", 6 * 60000);
  check("Yes, block it: prompt visible first", (await ev(b, PROMPT)) === true);
  const cashBefore = JSON.stringify((await get("cash")).cash || {});
  await ev(b, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=block]').click()"); await sleep(1500);
  const cs = (await get("checkinState")).checkinState;
  check("Yes, block it: 30-minute block stored (no session)", cs && cs.blocks["dist:reddit"] && cs.blocks["dist:reddit"].until > Date.now() + 28 * 60000, JSON.stringify(cs));
  check("Yes, block it: Reddit shows the paused screen", (await ev(b, "!!document.querySelector('mo-time-block[data-mo-time=checkin-block]')")) === true);
  check("Yes, block it: prompt gone", (await ev(b, PROMPT)) === false);
  await sleep(6500);
  const cashAfter = (await get("cash")).cash;
  const secs = Object.values((cashAfter && cashAfter.days) || {}).reduce((n, d) => n + (d.blockedSecondsOutsideFocus || 0), 0);
  const secsBefore = Object.values(JSON.parse(cashBefore).days || {}).reduce((n, d) => n + (d.blockedSecondsOutsideFocus || 0), 0);
  check("Yes, block it: blocked time counted toward the cash stack", secs > secsBefore, secsBefore + " -> " + secs);
  await close(b);
}
await reset({ mode: "off" });
await msg({ type: "startSession", minutes: 25 }); await sleep(500);
{
  const b = await aged("https://www.youtube.com/", 6 * 60000);
  check("check-in: shown on YouTube in Off mode after 5 minutes", (await ev(b, PROMPT)) === true);
  await ev(b, "document.querySelector('mo-time-checkin').shadowRoot.querySelector('[data-answer=block]').click()"); await sleep(1500);
  const cs = (await get("checkinState")).checkinState;
  const sess = (await get("session")).session;
  check("Yes, block it during a session: tied to the session", cs && cs.blocks.youtube && cs.blocks.youtube.session === sess.startedAt, JSON.stringify(cs));
  check("Yes, block it during a session: YouTube blocked screen shown", (await ev(b, BLOCKED)) === true);
  await msg({ type: "endSessionEarly" }); await sleep(1500);
  check("block ends when the session ends", (await ev(b, BLOCKED)) === false);
  await close(b);
}
await reset({ mode: "posting" });
{
  const b = await aged("https://www.youtube.com/", 6 * 60000);
  check("check-in: not shown on blocked YouTube feed in Posting mode", (await ev(b, PROMPT)) === false && (await ev(b, BLOCKED)) === true);
  await close(b);
  const d = await aged("https://dashboard.twitch.tv/", 6 * 60000);
  check("check-in: not shown on Twitch dashboard (creator page)", (await ev(d, PROMPT)) === false);
  await close(d);
  const f = await aged("https://business.facebook.com/latest/composer", 6 * 60000);
  check("check-in: not shown on Facebook Business Suite composer", (await ev(f, PROMPT)) === false);
  await close(f);
  const ad = await aged("https://adsmanager.facebook.com/adsmanager/manage/campaigns", 6 * 60000);
  check("check-in: not shown on Meta Ads", (await ev(ad, PROMPT)) === false);
  await close(ad);
  const x = await aged("https://example.com/", 6 * 60000);
  check("check-in: not shown on a site Mo Time doesn't know as distracting", (await ev(x, PROMPT)) === false);
  await close(x);
}
await reset({ mode: "off", hideWhileStreaming: true });
{ const b = await aged("https://www.reddit.com/", 6 * 60000); check("check-in: not shown while hide-while-streaming is on", (await ev(b, PROMPT)) === false); await close(b); }
await reset({ mode: "off", checkin: { enabled: false, minutes: 5, alwaysAllow: [] } });
{ const b = await aged("https://www.reddit.com/", 6 * 60000); check("check-in: not shown when switched off", (await ev(b, PROMPT)) === false); await close(b); }
await reset({ mode: "off" });
{
  const b = await aged("https://www.reddit.com/", 6 * 60000);
  check("fullscreen test: prompt visible before fullscreen", (await ev(b, PROMPT)) === true);
  await b.send("Runtime.evaluate", { expression: "document.documentElement.requestFullscreen()", awaitPromise: true, userGesture: true }).catch(() => {});
  await sleep(1800);
  const fsNow = await ev(b, "!!document.fullscreenElement");
  check("check-in: hidden during fullscreen", fsNow === true && (await ev(b, PROMPT)) === false, "fullscreen=" + fsNow);
  await ev(b, "document.exitFullscreen()").catch(() => {});
  await sleep(1500);
  check("check-in: back after leaving fullscreen", (await ev(b, PROMPT)) === true);
  await close(b);
}
await reset({ mode: "off", checkin: { enabled: true, minutes: 1, alwaysAllow: [] } });
{
  const b = await aged("https://www.facebook.com/", 70000);
  check("check-in: interval setting 1 minute respected on Facebook feed in Off mode", (await ev(b, PROMPT)) === true);
  await close(b);
}

await reset();
console.log(pass + " passed, " + fail + " failed");
await close(st);
process.exit(fail ? 1 : 0);
