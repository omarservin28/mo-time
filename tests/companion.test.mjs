// SUPERSEDED in v2.1.1: this suite checks the old session-only widget
// (mo-time-widget) and the optional "companion on other websites" setting,
// both replaced by the always-on floating object. Their behavior is covered by
// v211.browser, v211.popup, v211.hover, and v211.onboarding. Set RUN_OLD=1 to
// run the old checks anyway (they are expected to fail on v2.1.1).
if (!process.env.RUN_OLD) { console.log("SUPERSEDED: see v211.* suites"); process.exit(0); }
// Mo Time v2 tests: optional companion on other websites.
// Same setup as browser.test.mjs (Chrome with remote debugging on PORT, default 9336,
// Mo Time loaded, social hosts and example.com / example.org mapped to the local mock server).
// The optional all-sites permission cannot be accepted through a prompt in headless Chrome,
// so the grant step uses chrome.permissions.request from the settings page only to confirm
// it stays pending, and the granted state is simulated by... see README. Run: node tests/companion.test.mjs
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";

const PORT = Number(process.env.PORT || 9336);
const EXT = process.env.EXT_ID || "epnpnkpekdmmpoajmmibcgmeoilicfjl";
const GRANTED = process.env.GRANTED === "1"; // set when the profile already has the optional permission
let pass = 0, fail = 0;
function check(name, cond, detail = "") {
  if (cond) pass++; else fail++;
  console.log((cond ? "PASS " : "FAIL ") + name + (detail ? "  -- " + detail : ""));
}
const browser = await CDP.connect(await browserWS(PORT));
async function openPage(url) {
  const { targetId } = await browser.send("Target.createTarget", { url });
  let t;
  for (let i = 0; i < 20 && !t; i++) { await sleep(300); t = (await targets(PORT)).find((x) => x.id === targetId); }
  await sleep(1500);
  const c = await CDP.connect(t.webSocketDebuggerUrl);
  c.targetId = targetId;
  await sleep(800);
  return c;
}
async function ev(c, expr) {
  const r = await c.send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception?.description || r.exceptionDetails.text));
  return r.result.value;
}
async function close(c) { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} c.close(); }

const widgetCount = "(() => { const hs = [...document.querySelectorAll('mo-time-widget')]; const h = hs[0]; return { n: hs.length, blocked: !!document.querySelector('mo-time-block'), time: h ? (h.shadowRoot.querySelector('.lbl')||{}).textContent : null, stage: h ? (h.shadowRoot.querySelector('.stage')||{}).textContent : null, href: location.href }; })()";

const settings = await openPage("chrome-extension://" + EXT + "/settings.html");
const msg = (m) => ev(settings, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
const perms = () => ev(settings, "chrome.permissions.getAll()");
const registered = () => ev(settings, "chrome.scripting.getRegisteredContentScripts().then(l => l.map(s => s.id))");

async function pageInfo(url, wait = 1500) {
  const c = await openPage(url);
  await sleep(wait);
  const info = await ev(c, widgetCount);
  await close(c);
  return info;
}

// Reset
await ev(settings, "chrome.storage.local.clear()");
await msg({ type: "getState" });
if (!GRANTED) await msg({ type: "disableCompanionEverywhere" });
else await msg({ type: "updateSettings", patch: { companionEverywhere: false } });
await sleep(500);

let st = (await msg({ type: "getState" })).state;
check("Setting defaults to off", st.settings.companionEverywhere === false, JSON.stringify(st.settings.companionEverywhere));
check("Settings switch is off by default", (await ev(settings, "document.getElementById('companionEverywhere').checked")) === false);
check("Settings explains the permission plainly", await ev(settings, "/only to draw the companion/.test(document.getElementById('companionPerm').textContent) && /does not read what is on them/.test(document.getElementById('companionPerm').textContent) && /remove the permission/.test(document.getElementById('companionPerm').textContent)"));
let p = await perms();
const allSites = (pp) => pp.origins.some((o) => /^(http|https|\*):\/\/\*\/\*$/.test(o) || o === "<all_urls>");
if (GRANTED) check("Granted profile: optional permission present, option still off", allSites(await perms()) && !(await registered()).includes("mo-time-companion-everywhere"), JSON.stringify((await perms()).origins));
if (!GRANTED) check("Optional all-sites permission is not granted by default", !allSites(p), JSON.stringify(p.origins));
check("No companion script registered by default", !(await registered()).includes("mo-time-companion-everywhere"), JSON.stringify(await registered()));

// Session running, option off: other site shows nothing.
await msg({ type: "startSession", minutes: 25 });
let info = await pageInfo("https://example.com/");
check("Option off: no companion on another website during a session", info.n === 0 && !info.blocked, JSON.stringify(info));
info = await pageInfo("https://studio.youtube.com/");
check("Option off: companion still shows on a supported site", info.n === 1, JSON.stringify(info));

if (!GRANTED) {
  // Turning the setting on without the permission must not enable anything.
  await msg({ type: "updateSettings", patch: { companionEverywhere: true } });
  await sleep(800);
  st = (await msg({ type: "getState" })).state;
  const status = await msg({ type: "companionStatus" });
  check("Setting on without permission is reverted", st.settings.companionEverywhere === false && status.granted === false, JSON.stringify({ s: st.settings.companionEverywhere, status }));
  check("Setting on without permission registers nothing", !(await registered()).includes("mo-time-companion-everywhere"));
  info = await pageInfo("https://example.com/");
  check("Setting on without permission: still no companion on another website", info.n === 0, JSON.stringify(info));

  // The switch asks Chrome for the permission (prompt). In headless it stays pending.
  await ev(settings, "document.getElementById('companionEverywhere').click()");
  await sleep(1500);
  st = (await msg({ type: "getState" })).state;
  check("Clicking the switch does not enable the option before the prompt is accepted", st.settings.companionEverywhere === false);
} else {
  // Permission is granted in this profile. Turn on through the real switch.
  if (!(await ev(settings, "document.getElementById('companionEverywhere').checked"))) await ev(settings, "document.getElementById('companionEverywhere').click()");
  await sleep(2000);
  st = (await msg({ type: "getState" })).state;
  check("Switch turns the option on when permission is granted", st.settings.companionEverywhere === true, JSON.stringify(st.settings.companionEverywhere));
  check("Companion script registered", (await registered()).includes("mo-time-companion-everywhere"), JSON.stringify(await registered()));

  info = await pageInfo("https://example.com/");
  check("Option on: companion shows on another website during a session", info.n === 1, JSON.stringify(info));
  check("Option on: other website is not blocked", info.blocked === false);
  info = await pageInfo("https://example.org/some/page");
  check("Option on: companion shows on a second other website", info.n === 1, JSON.stringify(info));
  info = await pageInfo("https://studio.youtube.com/");
  check("Option on: supported site shows exactly one companion", info.n === 1, JSON.stringify(info));
  info = await pageInfo("https://www.youtube.com/");
  check("Option on: blocked supported site still blocked, one companion", info.n === 1 && info.blocked === true, JSON.stringify(info));

  await msg({ type: "updateSettings", patch: { hideWhileStreaming: true } });
  info = await pageInfo("https://example.com/");
  check("Hide while streaming hides the companion on other websites", info.n === 0, JSON.stringify(info));
  await msg({ type: "updateSettings", patch: { hideWhileStreaming: false } });
  info = await pageInfo("https://example.com/");
  check("Companion returns on other websites when hide is off", info.n === 1, JSON.stringify(info));

  // Already-open tab gets the companion without reload.
  const open = await openPage("https://example.com/open-before");
  await msg({ type: "disableCompanionEverywhere" });
  await sleep(1200);
  let w = await ev(open, widgetCount);
  check("Turning off removes companion from an open tab", w.n === 0, JSON.stringify(w));
  p = await perms();
  check("Turning off removes the optional permission", !allSites(p), JSON.stringify(p.origins));
  check("Turning off unregisters the companion script", !(await registered()).includes("mo-time-companion-everywhere"));
  st = (await msg({ type: "getState" })).state;
  check("Turning off clears the setting", st.settings.companionEverywhere === false);
  await close(open);
  info = await pageInfo("https://example.com/");
  check("After turning off: no companion on other websites", info.n === 0, JSON.stringify(info));
  info = await pageInfo("https://studio.youtube.com/");
  check("After turning off: companion still shows on supported sites", info.n === 1, JSON.stringify(info));

  // No session: no companion on other websites even when the option is on.
  if (process.env.REGRANT === "1") {
    console.log("READY_FOR_REGRANT");
    for (let i = 0; i < 60 && !(await perms()).origins.includes("https://*/*"); i++) await sleep(1000);
    const granted = (await perms()).origins.includes("https://*/*");
    check("Permission granted again from the prompt", granted);
    if (granted) {
      await msg({ type: "updateSettings", patch: { companionEverywhere: true } });
      await sleep(800);
      info = await pageInfo("https://example.com/");
      check("No session: no companion on other websites even when option is on", info.n === 0, JSON.stringify(info));
      await msg({ type: "startSession", minutes: 25 });
      // Simulate removal from chrome://extensions site access controls.
      await ev(settings, "chrome.permissions.remove({origins:['http://*/*','https://*/*']})");
      await sleep(1500);
      st = (await msg({ type: "getState" })).state;
      check("Permission removed in Chrome turns the option off", st.settings.companionEverywhere === false, JSON.stringify(st.settings.companionEverywhere));
      check("Permission removed in Chrome unregisters the companion script", !(await registered()).includes("mo-time-companion-everywhere"));
      info = await pageInfo("https://example.com/");
      check("Permission removed in Chrome: no companion on other websites", info.n === 0, JSON.stringify(info));
      await msg({ type: "endSessionEarly" });
    }
  }
}

await msg({ type: "endSessionEarly" });
await close(settings);
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
