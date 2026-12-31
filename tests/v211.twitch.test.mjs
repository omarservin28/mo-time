// v2.1.1 Twitch no-flash checks. PORT default 9351. Twitch mapped to local mock server.
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9351), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
let pass = 0, fail = 0;
const check = (n, c, d = "") => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (d ? "  -- " + d : "")); };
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
const st = await open("chrome-extension://" + EXT + "/settings.html");
const setMode = async (mode) => { const s = (await ev(st, "chrome.storage.local.get('settings')")).settings; await ev(st, "chrome.storage.local.set(" + JSON.stringify({ settings: Object.assign({}, s, { mode }), session: null }) + ")"); await sleep(600); };

// Is the page covered at the center point? Returns which mo-time element covers it.
const COVERED = "(() => { const el = document.elementFromPoint(innerWidth/2, innerHeight/2); let n = el; while (n) { const t = n.tagName && n.tagName.toLowerCase(); if (t === 'mo-time-block' || t === 'mo-time-cover') return t; n = n.parentNode || n.host; } return 'UNCOVERED:' + (el ? el.tagName : 'none'); })()";

await setMode("posting");
let tw = await open("https://www.twitch.tv/");
check("Twitch feed blocked in Posting mode", (await ev(tw, COVERED)) === "mo-time-block", await ev(tw, COVERED));

// Repeated DOM removal
let leaks = 0, samples = 0;
for (let i = 0; i < 25; i++) {
  await ev(tw, "document.querySelectorAll('mo-time-block').forEach(n => n.remove()); 'removed'");
  for (let k = 0; k < 3; k++) { const c = await ev(tw, COVERED); samples++; if (!/^mo-time/.test(c)) leaks++; }
  await sleep(20);
}
check("overlay restored immediately after 25 removals (no leak)", leaks === 0, "leaks=" + leaks + "/" + samples);
check("only one overlay after removals", (await ev(tw, "document.querySelectorAll('mo-time-block').length")) === 1);

// Twitch rerender replacing the whole body/html children
await ev(tw, "(() => { const b = document.body; const html = b.innerHTML; b.innerHTML = ''; b.innerHTML = html; document.documentElement.appendChild(document.body); return 1; })()");
await sleep(0);
check("overlay survives a full body rerender", /^mo-time/.test(await ev(tw, COVERED)), await ev(tw, COVERED));

// SPA navigation between blocked Twitch pages
for (const path of ["/directory", "/", "/directory/following", "/"]) {
  await ev(tw, "history.pushState({}, '', " + JSON.stringify(path) + "); 'nav'");
  let bad = 0;
  for (let k = 0; k < 6; k++) { if (!/^mo-time/.test(await ev(tw, COVERED))) bad++; await sleep(30); }
  check("SPA navigation to " + path + " stays covered", bad === 0, "uncovered samples=" + bad);
}
await ev(tw, "history.back()"); await sleep(500);
check("back navigation stays covered", /^mo-time/.test(await ev(tw, COVERED)), await ev(tw, COVERED));

// Reload: sample from document start using a script injected early
await tw.send("Page.enable"); await tw.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__leak = 0; window.__n = 0; const iv = setInterval(() => { if (!document.documentElement) return; window.__n++; const el = document.elementFromPoint(innerWidth/2, innerHeight/2); let n = el, ok = false; while (n) { const t = n.tagName && n.tagName.toLowerCase(); if (t === 'mo-time-block' || t === 'mo-time-cover') ok = true; n = n.parentNode || n.host; } if (!ok && document.body) window.__leak++; if (window.__n > 100000) clearInterval(iv); }, 5);" });
await tw.send("Page.reload"); await sleep(2500);
const leak = await ev(tw, "({ leak: window.__leak, n: window.__n })");
check("reload of previously blocked Twitch page: covered from the start", leak && leak.n > 20 && leak.leak === 0, JSON.stringify(leak));
check("after reload blocked screen shown", (await ev(tw, COVERED)) === "mo-time-block");
{
  // First visit in a brand-new tab (no cached decision): covered from the very start.
  const LEAKJS = "window.__leak = 0; window.__n = 0; const iv = setInterval(() => { if (!document.documentElement) return; window.__n++; const el = document.elementFromPoint(innerWidth/2, innerHeight/2); let n = el, ok = false; while (n) { const t = n.tagName && n.tagName.toLowerCase(); if (t === 'mo-time-block' || t === 'mo-time-cover') ok = true; n = n.parentNode || n.host; } if (!ok && document.body) window.__leak++; if (window.__n > 100000) clearInterval(iv); }, 5);";
  const fresh = await open("about:blank");
  await fresh.send("Page.enable"); await fresh.send("Page.addScriptToEvaluateOnNewDocument", { source: LEAKJS });
  await fresh.send("Page.navigate", { url: "https://www.twitch.tv/directory/first-visit-" + Date.now() }); await sleep(2500);
  const fl = await ev(fresh, "({ leak: window.__leak, n: window.__n })");
  check("first visit to a never-seen blocked Twitch address: covered from the start (no feed flash)", fl && fl.n > 20 && fl.leak === 0, JSON.stringify(fl));
  check("first visit ends on the blocked screen", (await ev(fresh, COVERED)) === "mo-time-block");
  await close(fresh);
}

// calm static
const anim = await ev(tw, "(() => { const sr = document.querySelector('mo-time-block').shadowRoot; return Array.from(sr.querySelectorAll('*')).map(e => getComputedStyle(e).animationName).filter(a => a && a !== 'none').length; })()");
check("blocked screen has no animation", anim === 0, "animated=" + anim);
await close(tw);

// Allowed creator page and Off mode
const dash = await open("https://dashboard.twitch.tv/");
check("Twitch dashboard stays open in Posting mode", !(await ev(dash, "!!document.querySelector('mo-time-block') || !!document.querySelector('mo-time-cover')")), await ev(dash, COVERED));
await close(dash);
await setMode("off");
const off = await open("https://www.twitch.tv/");
await sleep(800);
check("Off mode: Twitch not covered", !(await ev(off, "!!document.querySelector('mo-time-block') || !!document.querySelector('mo-time-cover')")), await ev(off, COVERED));
await close(off);
await setMode("posting");
console.log("RESULT " + pass + " passed, " + fail + " failed");
process.exit(0);
