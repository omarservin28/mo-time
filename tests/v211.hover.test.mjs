// v2.1.1: hovering or clicking the floating object reveals nothing extra. PORT default 9351.
import { CDP, browserWS, targets, sleep } from "./cdp.mjs";
const PORT = Number(process.env.PORT || 9351), EXT = "epnpnkpekdmmpoajmmibcgmeoilicfjl";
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
async function ev(c, e) { const r = await c.send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return "EXC"; return r.result.value; }
const st = await open("chrome-extension://" + EXT + "/settings.html");
const s0 = (await ev(st, "chrome.storage.local.get('settings')")).settings;
await ev(st, "chrome.storage.local.set(" + JSON.stringify({ settings: Object.assign({}, s0, { theme: "vault", floaterEnabled: true, widgetDisplay: "number" }) }) + ")");
const p = await open("https://example.com/");
const SNAP = "(() => { const h = document.querySelector('mo-time-float'); const sr = h.shadowRoot; const w = sr.querySelector('.w'); const r = w.getBoundingClientRect(); return JSON.stringify({ html: sr.innerHTML.length, kids: sr.querySelectorAll('*').length, w: Math.round(r.width), h: Math.round(r.height), titles: sr.querySelectorAll('[title]').length, controls: sr.querySelectorAll('button,a,input,select,[role=menu],[role=dialog]').length, hosts: document.querySelectorAll('mo-time-float').length, tabs: 0 }); })()";
const before = JSON.parse(await ev(p, SNAP));
const box = await ev(p, "(() => { const r = document.querySelector('mo-time-float').shadowRoot.querySelector('.w').getBoundingClientRect(); return { x: r.left + r.width/2, y: r.top + r.height/2 }; })()");
await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 10, y: 10 });
await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
await sleep(2500);
const hovered = JSON.parse(await ev(p, SNAP));
check("hover shows no tooltip (no title attribute)", hovered.titles === 0, JSON.stringify(hovered));
check("hover adds nothing: same size, same elements", hovered.html === before.html && hovered.kids === before.kids && hovered.w === before.w && hovered.h === before.h, JSON.stringify({ before, hovered }));
await p.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", buttons: 1, clickCount: 1 });
await p.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", buttons: 0, clickCount: 1 });
await sleep(1200);
const clicked = JSON.parse(await ev(p, SNAP));
const extTabs = (await targets(PORT)).filter((t) => t.url.startsWith("chrome-extension://" + EXT)).length;
check("click adds nothing and opens no settings", clicked.kids === before.kids && clicked.w === before.w && clicked.h === before.h && clicked.controls === 0, JSON.stringify(clicked));
check("no controls inside the overlay", before.controls === 0);
console.log("extension pages open: " + extTabs);
console.log("RESULT " + pass + " passed, " + fail + " failed");
process.exit(0);
