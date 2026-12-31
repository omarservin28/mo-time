
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9336), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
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
const msg = (m) => ev(st, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
const blocked = (c) => ev(c, "(() => { const h = document.querySelector('mo-time-block'); return h ? h.shadowRoot.querySelector('h1').textContent : null; })()");
const registered = () => ev(st, "chrome.scripting.getRegisteredContentScripts().then(l => l.map(s => s.id))");
await ev(st, "chrome.storage.local.clear()");
await sleep(300);
await msg({ type: "updateSettings", patch: { mode: "posting" } });
const granted = (await ev(st, "chrome.permissions.getAll()")).origins.some((o) => o.includes("reddit.com"));
console.log("reddit permission granted:", granted);
let r = await open("https://www.reddit.com/");
check("Reddit not blocked by default", (await blocked(r)) === null, String(await blocked(r)) + " " + (await ev(r, "location.href")));
await close(r);
if (granted) {
  await msg({ type: "updateSettings", patch: { distractions: { reddit: true } } });
  await sleep(800);
  check("Reddit script registered when on and permitted", (await registered()).includes("mo-time-distraction-reddit"), JSON.stringify(await registered()));
  r = await open("https://www.reddit.com/");
  check("Reddit paused in Posting mode when turned on", /Reddit is paused/.test((await blocked(r)) || ""), String(await blocked(r)));
  await close(r);
  await msg({ type: "updateSettings", patch: { mode: "off" } });
  r = await open("https://www.reddit.com/");
  check("Reddit not paused when mode is Off", (await blocked(r)) === null, String(await blocked(r)));
  await close(r);
  await msg({ type: "updateSettings", patch: { mode: "business" } });
  r = await open("https://www.reddit.com/");
  check("Reddit paused in Business mode when turned on", /Reddit is paused/.test((await blocked(r)) || ""), String(await blocked(r)));
  await close(r);
  await msg({ type: "updateSettings", patch: { mode: "posting" } });
  // daily cap
  const key = await ev(st, "(() => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0'); })()");
  await msg({ type: "disableDistraction", id: "reddit" });
  await sleep(500);
  const perms = (await ev(st, "chrome.permissions.getAll()")).origins.filter((o) => o.includes("reddit.com"));
  check("Turning Reddit off removes its permission", perms.length === 0, JSON.stringify(perms));
  r = await open("https://www.reddit.com/");
  check("Reddit unblocked after turning off", (await blocked(r)) === null, String(await blocked(r)));
  await close(r);
  if (process.env.CAP === "1") {
    await ev(st, "chrome.storage.local.set({ usage: { days: { ['" + key + "']: { categories: { discord: 31 * 60 }, hours: [] } } } })".replace("['" + key + "']", JSON.stringify(key)));
    await msg({ type: "updateSettings", patch: { dailyCap: { enabled: true, minutes: 30 } } });
    await sleep(800);
    const d = await open("https://discord.com/channels/@me");
    check("Daily cap pauses a category after the limit", /Discord web is paused/.test((await blocked(d)) || ""), String(await blocked(d)));
    await close(d);
    await msg({ type: "updateSettings", patch: { dailyCap: { enabled: false } } });
    await msg({ type: "deleteUsage" });
  }
}
console.log(pass + " passed, " + fail + " failed");
await close(st);
process.exit(fail ? 1 : 0);
