
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9336), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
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
const st = await open("chrome-extension://" + EXT + "/settings.html");
const msg = (m) => ev(st, "new Promise(r => chrome.runtime.sendMessage(" + JSON.stringify(m) + ", r))");
await msg({ type: "updateSettings", patch: { mode: "posting" } });

const x = await open("https://x.com/compose/post");
check("X compose stays unblocked in Posting mode", !(await ev(x, "!!document.querySelector('mo-time-block')")), await ev(x, "location.href"));
await ev(x, "document.body.insertAdjacentHTML('beforeend', '<div data-testid=\"primaryColumn\">feed</div><div data-testid=\"sidebarColumn\">side</div><div role=\"dialog\" aria-modal=\"true\"><textarea id=\"composer\"></textarea></div>')");
await ev(st, "chrome.runtime.sendMessage({ type: 'updateSettings', patch: { appearance: 'light' } })");
await sleep(1200);
let vis = await ev(x, "({p: getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).visibility, s: getComputedStyle(document.querySelector('[data-testid=sidebarColumn]')).visibility, d: getComputedStyle(document.querySelector('[role=dialog]')).visibility})");
check("X compose hides feed and sidebar behind the composer", vis.p === "hidden" && vis.s === "hidden", JSON.stringify(vis));
check("X composer stays visible", vis.d === "visible", JSON.stringify(vis));
await ev(x, "history.pushState({}, '', '/home')");
await sleep(1200);
vis = await ev(x, "getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).visibility");
check("Leaving compose restores the columns", vis !== "hidden", String(vis));
await close(x);

// composer inside the column is not hidden
const x2 = await open("https://x.com/compose/post");
await ev(x2, "document.body.insertAdjacentHTML('beforeend', '<div data-testid=\"primaryColumn\"><div role=\"dialog\">composer</div></div>')");
await ev(st, "chrome.runtime.sendMessage({ type: 'updateSettings', patch: { appearance: 'light' } })");
await sleep(1200);
vis = await ev(x2, "getComputedStyle(document.querySelector('[data-testid=primaryColumn]')).visibility");
check("Composer inside the main column is not hidden", vis !== "hidden", String(vis));
await close(x2);

const ig = await open("https://www.instagram.com/reels/create/");
check("Instagram /reels/create/ blocked in Posting mode (post from the phone app)", await ev(ig, "!!document.querySelector('mo-time-block')"));
await close(ig);
const ig2 = await open("https://www.instagram.com/reels/");
check("Instagram Reels scrolling blocked in Posting mode", await ev(ig2, "!!document.querySelector('mo-time-block')"));
await close(ig2);
console.log(pass + " passed, " + fail + " failed");
await close(st);
process.exit(fail ? 1 : 0);
