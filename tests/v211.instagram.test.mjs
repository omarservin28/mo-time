// v2.1.1 Instagram Posting-mode checks (mock pages). PORT default 9361.
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9361), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
let pass = 0, fail = 0;
const check = (n, c, d = "") => { c ? pass++ : fail++; console.log((c ? "PASS " : "FAIL ") + n + (d ? "  -- " + d : "")); };
const browser = await CDP.connect(await browserWS(PORT));
async function open(url) { const { targetId } = await browser.send("Target.createTarget", { url }); await sleep(1800); const t = (await targets(PORT)).find((x) => x.id === targetId); const c = await CDP.connect(t.webSocketDebuggerUrl); c.targetId = targetId; return c; }
async function ev(c, e) { const r = await c.send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return "EXC " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const close = async (c) => { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} };
const st = await open("chrome-extension://" + EXT + "/settings.html");
const s0 = (await ev(st, "chrome.storage.local.get('settings')")).settings || {};
const setMode = async (m) => { await ev(st, "chrome.storage.local.set(" + JSON.stringify({ session: null, settings: Object.assign({}, s0, { mode: m, schedule: Object.assign({}, s0.schedule || {}, { enabled: false }) }) }) + ")"); await sleep(500); };
await setMode("posting");
const BLK = "(() => { const h = document.querySelector('mo-time-block'); if (!h) return { blocked: false }; const r = h.shadowRoot; return { blocked: true, text: r.textContent, links: [...r.querySelectorAll('a')].map(a => a.href), anim: [...r.querySelectorAll('*')].some(e => getComputedStyle(e).animationName !== 'none') }; })()";
for (const u of ["https://www.instagram.com/", "https://www.instagram.com/create/select/", "https://www.instagram.com/create/", "https://www.instagram.com/reels/", "https://www.instagram.com/explore/", "https://www.instagram.com/someone/"]) {
  const p = await open(u); const b = await ev(p, BLK);
  check("Posting mode blocks " + new URL(u).pathname, b.blocked === true, JSON.stringify(b).slice(0, 120));
  if (b.blocked) {
    check("  says post from the Instagram phone app", /Instagram app on your phone/.test(b.text));
    check("  no link to instagram.com/create (or any link)", b.links.length === 0, JSON.stringify(b.links));
    check("  static (no animation)", b.anim === false);
  }
  await close(p);
}
const lg = await open("https://www.instagram.com/accounts/login/");
check("Posting mode keeps Instagram login open", (await ev(lg, BLK)).blocked === false);
await close(lg);
await setMode("off");
const off = await open("https://www.instagram.com/");
check("Off mode leaves Instagram open", (await ev(off, BLK)).blocked === false);
await close(off); await close(st);
console.log("RESULT " + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
