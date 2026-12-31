// v2.1.1 popup options checks. PORT default 9351.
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
async function ev(c, e) { const r = await c.send("Runtime.evaluate", { expression: e, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) return "EXC " + (r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; }
const close = async (c) => { try { await browser.send("Target.closeTarget", { targetId: c.targetId }); } catch (e) {} };
const st = await open("chrome-extension://" + EXT + "/settings.html");
const store = (o) => ev(st, "chrome.storage.local.set(" + JSON.stringify(o) + ")");
const get = (k) => ev(st, "chrome.storage.local.get(" + JSON.stringify(k) + ")");
const today = await ev(st, "MoTimeRules.localDateKey(new Date())");
const s0 = (await get("settings")).settings;
await store({ session: null, settings: Object.assign({}, s0, { theme: "vault", mode: "off", floaterEnabled: true, widgetDisplay: "number" }), cash: { migrated: true, hourlyValue: 25, legacyFocusMinutes: 0, days: { [today]: { focusMinutes: 12, blockedSecondsOutsideFocus: 0, blockedCount: 0 } } } });
const page = await open("https://example.com/");
const pop = await open("chrome-extension://" + EXT + "/popup.html");
await ev(pop, "document.getElementById('floatOpts').open = true");
const LBL = "(() => { const h = document.querySelector('mo-time-float'); if (!h) return null; const w = h.shadowRoot.querySelector('.w'); const l = w.querySelector('.lbl'); return { label: l.textContent, hidden: l.hidden, theme: w.dataset.theme, anchor: w.dataset.anchor, buttons: h.shadowRoot.querySelectorAll('button, a, input').length }; })()";

check("popup: on/off switch is at the top, right under the header", await ev(pop, "(() => { const h = document.querySelector('header.top'); const n = h.nextElementSibling; return !!n.querySelector('#floaterEnabled'); })()"));
check("popup: options section has 5 display choices", (await ev(pop, "document.querySelectorAll('#foDisplay button').length")) === 5);
check("popup: object picker lists all objects", (await ev(pop, "document.querySelectorAll('#foThemes .theme').length")) === 8);
check("popup: position grid has 8 corners/edges", (await ev(pop, "document.querySelectorAll('#foPos button').length")) === 8);

const click = async (sel) => { await ev(pop, "document.querySelector(" + JSON.stringify(sel) + ").click()"); await sleep(700); };
await click('#foDisplay button[data-display="goal"]');
let l = await ev(page, LBL);
check("popup Goal % applies immediately on open webpage (20%)", l && l.label === "20%", JSON.stringify(l));
await click('#foDisplay button[data-display="both"]');
l = await ev(page, LBL);
check("popup Both shows money and percentage", l && l.label === "$5.00 \u00b7 20%", JSON.stringify(l));
await click('#foDisplay button[data-display="time"]');
l = await ev(page, LBL);
check("popup Focus time shows today's focus minutes (12m)", l && l.label === "12m", JSON.stringify(l));
await click('#foDisplay button[data-display="hidden"]');
l = await ev(page, LBL);
check("popup Hide text hides text, keeps object", l && l.hidden === true, JSON.stringify(l));
await click('#foDisplay button[data-display="number"]');
l = await ev(page, LBL);
check("popup Money shows today's cash", l && l.label === "$5.00" && !l.hidden, JSON.stringify(l));
await st.send("Page.reload"); await sleep(1200);
check("settings page syncs with popup choice", (await ev(st, "document.querySelector('#widgetDisplaySeg button[data-display=number]').getAttribute('aria-pressed')")) === "true");
await ev(st, "document.querySelector('#widgetDisplaySeg button[data-display=both]').click()"); await sleep(800);
check("settings Both syncs back to popup and webpage", (await ev(pop, "document.querySelector('#foDisplay button[data-display=both]').getAttribute('aria-pressed')")) === "true" && (await ev(page, LBL)).label === "$5.00 \u00b7 20%");

await click('#foThemes .theme[data-theme="rocket"]');
l = await ev(page, LBL);
check("popup object pick changes object on webpage", l && l.theme === "rocket", JSON.stringify(l));
check("popup Money button relabels to Minutes for non-cash objects", (await ev(pop, "document.querySelector('#foDisplay button[data-display=number]').textContent")) === "Minutes");
await click('#foThemes .theme[data-theme="vault"]');
check("popup object pick back to cash", (await ev(page, LBL)).theme === "vault" && (await get("settings")).settings.theme === "vault");

await click('#foPos button[data-anchor="top-left"]');
l = await ev(page, LBL);
check("popup position top-left applies on webpage", l && l.anchor === "top-left" && (await get("widgetPos")).widgetPos.anchor === "top-left", JSON.stringify(l));
await click('#foPos button[data-anchor="bottom-right"]');
check("popup position bottom-right applies", (await ev(page, LBL)).anchor === "bottom-right");

l = await ev(page, LBL);
check("webpage overlay has no buttons or controls", l && l.buttons === 0, JSON.stringify(l));

await ev(pop, "document.getElementById('floaterEnabled').click()"); await sleep(800);
check("top switch off hides object", (await ev(page, LBL)) === null);
const posBefore = (await get("widgetPos")).widgetPos;
await ev(pop, "document.getElementById('floaterEnabled').click()"); await sleep(800);
l = await ev(page, LBL);
check("top switch on restores object with same position and display", l && l.anchor === "bottom-right" && l.label === "$5.00 \u00b7 20%", JSON.stringify(l));
check("position kept while off", posBefore.anchor === "bottom-right");
await ev(pop, "document.getElementById('floaterEnabled').click()"); await sleep(500);
await page.send("Page.reload"); await sleep(1800);
check("off choice remembered after webpage reload", (await ev(page, LBL)) === null && (await get("settings")).settings.floaterEnabled === false);
await ev(pop, "document.getElementById('floaterEnabled').click()"); await sleep(800);

await ev(pop, "document.getElementById('floatOpts').open = true");
const shot = await pop.send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
(await import("node:fs")).writeFileSync(new URL("./output/211-popup-options.png", import.meta.url).pathname, Buffer.from(shot.data, "base64"));
await store({ settings: Object.assign({}, (await get("settings")).settings, { widgetDisplay: "number" }) });
console.log("RESULT " + pass + " passed, " + fail + " failed");
process.exit(0);
