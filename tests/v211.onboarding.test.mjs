// v2.1.1 install/update checks on a FRESH profile (run first, right after
// Extensions.loadUnpacked). All-sites access is part of the install, the
// floating object is on by default, and the explainer opens once.
// "Update" is simulated with Extensions.loadUnpacked on the same folder,
// because chrome.runtime.reload() unloads a CDP-loaded extension in headless
// Chrome (that is what broke the earlier test run, not the extension).
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9361), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
const FOLDER = process.env.EXT_DIR || new URL("../extension", import.meta.url).pathname;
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
const countOnboarding = async () => (await targets(PORT)).filter((t) => t.url.includes("/onboarding.html")).length;
const FLOATS = "document.querySelectorAll('mo-time-float').length";

check("fresh install opened the explainer once", (await countOnboarding()) === 1, "tabs=" + (await countOnboarding()));
const ob = (await targets(PORT)).find((t) => t.url.includes("/onboarding.html"));
const oc = await CDP.connect(ob.webSocketDebuggerUrl);
const text = await ev(oc, "document.body.innerText");
check("explainer: access is for the hovering object over webpages", /for the hovering object over webpages/i.test(text));
check("explainer: local only, no tracking", /Local only/.test(text) && /does not track/i.test(text));
check("explainer: toggle off anytime, one click", /Toggle it off anytime/.test(text) && /One click/.test(text));
check("explainer: don't want it? all good, blocking keeps working", /Don't want it\? All good/.test(text) && /Blocking .* keeps working/.test(text));
check("explainer: update steps (replace, reload, accept permission, refresh; no reset)", /No reset or reinstall/.test(text) && /Replace the files/.test(text) && /reload Mo Time/.test(text) && /accept the browser permission/.test(text) && /refresh/.test(text));
check("explainer: no permission request button left", (await ev(oc, "!document.getElementById('enable')")) === true);
const fs = await import("node:fs");
fs.writeFileSync(new URL("./output/211f-onboarding.png", import.meta.url).pathname, Buffer.from((await oc.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

const st = await open("chrome-extension://" + EXT + "/settings.html");
check("all-sites access granted at install (no extra click)", (await ev(st, "chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] })")) === true);
const today = await ev(st, "MoTimeRules.localDateKey(new Date())");
const s0 = (await ev(st, "chrome.storage.local.get('settings')")).settings || {};
await ev(st, "chrome.storage.local.set(" + JSON.stringify({ settings: Object.assign({}, s0, { theme: "vault", mode: "posting" }), themeChoice: true, cash: { migrated: true, hourlyValue: 25, legacyFocusMinutes: 0, days: { [today]: { focusMinutes: 12, blockedSecondsOutsideFocus: 0, blockedCount: 0 } } } }) + ")");
const ex = await open("https://example.com/");
check("floating object shows on a normal website by default", (await ev(ex, FLOATS)) === 1);
const pop = await open("chrome-extension://" + EXT + "/popup.html");
check("popup: no leftover 'turn on for all websites' button", (await ev(pop, "!document.getElementById('enableAllSites')")) === true);
check("popup: on/off switch on by default", (await ev(pop, "document.getElementById('floaterEnabled').checked")) === true);
check("settings: no permission request button; hint explains access", (await ev(st, "!document.getElementById('enableAllSites') && /hovering object over webpages/.test(document.getElementById('allSitesHint').textContent)")) === true);

// one click off from the explainer, then back on
await ev(oc, "document.getElementById('turnOff').click()"); await sleep(900);
check("explainer 'Turn off' hides the object on open webpages", (await ev(ex, FLOATS)) === 0);
const yt = await open("https://www.youtube.com/");
check("with the object off, Posting mode blocking still works", (await ev(yt, "!!document.querySelector('mo-time-block')")) === true);
await ev(pop, "document.getElementById('floaterEnabled').click()"); await sleep(900);
check("popup switch turns it back on everywhere", (await ev(ex, FLOATS)) === 1 && (await ev(yt, FLOATS)) === 1);

// Update with the same version: no second explainer, data kept.
await close(oc);
await browser.send("Extensions.loadUnpacked", { path: FOLDER }); await sleep(2500);
check("reload/update with same version does not reopen the explainer", (await countOnboarding()) === 0, "tabs=" + (await countOnboarding()));
const st2 = await open("chrome-extension://" + EXT + "/settings.html");
const kept = await ev(st2, "chrome.storage.local.get(['cash','settings'])");
check("update keeps data (cash days and settings)", kept.cash && kept.cash.days && kept.cash.days[today] && kept.cash.days[today].focusMinutes === 12 && kept.settings.theme === "vault");
// Update from an older version: explainer opens once.
await ev(st2, "chrome.storage.local.set({ floaterExplainerVersion: '2.1.0' })");
await browser.send("Extensions.loadUnpacked", { path: FOLDER }); await sleep(2500);
check("update from an older version opens the explainer once", (await countOnboarding()) === 1, "tabs=" + (await countOnboarding()));
const st3 = await open("chrome-extension://" + EXT + "/settings.html");
check("extension alive after update and all-sites still granted", (await ev(st3, "chrome.permissions.contains({ origins: ['https://*/*'] })")) === true);
const ex2 = await open("https://example.org/");
check("object shows on a new tab after update", (await ev(ex2, FLOATS)) === 1);
for (const t of (await targets(PORT)).filter((t) => t.url.includes("/onboarding.html"))) { try { await browser.send("Target.closeTarget", { targetId: t.id }); } catch (e) {} }
for (const c of [st, ex, pop, yt, st2, st3, ex2]) await close(c);
console.log("RESULT " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
