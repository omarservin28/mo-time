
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
await ev(st, "chrome.storage.local.clear()");
await sleep(400);
let s;
for (let k = 0; k < 10 && !s; k++) { const g = await msg({ type: "getState" }); s = g && g.state; if (!s) await sleep(400); }
check("v2 defaults: distractions, caps, audit, companion-everywhere all off", R_off(s), JSON.stringify({ d: s.settings.distractions, cap: s.settings.dailyCap, audit: s.settings.audit }));
function R_off(s) { return Object.values(s.settings.distractions).every((v) => v === false) && !s.settings.dailyCap.enabled && !s.settings.audit.enabled && !s.settings.companionEverywhere; }
check("Settings shows 8 distraction switches (v2.1.2: Facebook moved to the supported sites)", (await ev(st, "document.querySelectorAll('#distractions input').length")) === 8);
check("Cash milestone text present", /milestone/i.test(await ev(st, "document.getElementById('cashMilestone').textContent")), await ev(st, "document.getElementById('cashMilestone').textContent"));
check("Hourly value default shown", (await ev(st, "document.getElementById('hourlyValue').value")) === "25");

// Chat proposes but does not apply before confirm
await ev(st, "document.getElementById('chatInput').value = 'block reddit and schedule business mode 9am to 5pm on weekdays'");
await ev(st, "document.getElementById('chatSend').click()");
await sleep(300);
const prop = await ev(st, "document.getElementById('chatProposal').innerText");
check("Chat proposes changes", /Pause Reddit/.test(prop) && /Schedule Business mode 09:00 to 17:00/.test(prop), prop);
s = (await msg({ type: "getState" })).state;
check("Chat does not apply before Apply", s.settings.distractions.reddit === false && s.settings.schedule.enabled === false);
await ev(st, "document.getElementById('cancelProposal').click()");
s = (await msg({ type: "getState" })).state;
check("Chat cancel changes nothing", s.settings.schedule.enabled === false);

// Apply schedule suggestion (no permission needed)
await ev(st, "document.getElementById('chatInput').value = 'set business mode from 9 to 5 weekdays'");
await ev(st, "document.getElementById('chatSend').click()");
await sleep(300);
await ev(st, "document.getElementById('applyProposal').click()");
await sleep(800);
s = (await msg({ type: "getState" })).state;
check("Chat applies schedule only after Apply", s.settings.schedule.enabled === true && s.settings.schedule.start === "09:00" && s.settings.schedule.end === "17:00", JSON.stringify(s.settings.schedule));
await msg({ type: "updateSettings", patch: { schedule: { enabled: false } } });

// Hourly value editable
let hv = await msg({ type: "setHourlyValue", value: 40 });
check("Hourly value can be changed", hv.ok && hv.state.cash.hourlyValue === 40, JSON.stringify(hv.state && hv.state.cash.hourlyValue));
hv = await msg({ type: "setHourlyValue", value: -3 });
check("Invalid hourly value refused", !hv.ok);

// Cash: finished session adds focus minutes
await ev(st, "chrome.storage.local.set({ cash: { migrated: true, legacyFocusMinutes: 0, hourlyValue: 25, days: {} }, stats: { coins: 0, completedSessions: 0, completedDates: [], totalFocusMinutes: 0 } })");
const now = Date.now();
await ev(st, "chrome.storage.local.set({ session: { active: true, startedAt: " + (now - 26 * 60000) + ", endsAt: " + (now - 60000) + ", minutes: 25, mode: 'posting', locked: false, theme: 'vault' } })");
s = (await msg({ type: "getState" })).state;
check("Finished session adds its minutes to cash stack", s.cash.todayMinutes === 25 && s.cash.todayValue === 10.42, JSON.stringify(s.cash));

// Blocked screen time counted outside focus
const yt = await open("https://www.youtube.com/");
await sleep(6500);
await close(yt);
s = (await msg({ type: "getState" })).state;
check("Blocked visit counted in aggregate", s.cash.blockedCount >= 1, JSON.stringify(s.cash));
check("Blocked time outside focus adds to counted minutes", s.cash.todayMinutes > 25, JSON.stringify(s.cash.todayMinutes));

// v2.1.1: all-sites access is part of the install, so a distraction category
// turned on is kept (it no longer needs a separate permission). Turn it back off.
await msg({ type: "updateSettings", patch: { distractions: { reddit: true } } });
await sleep(600);
s = (await msg({ type: "getState" })).state;
check("Distraction turned on is kept (covered by all-sites access in v2.1.1)", s.settings.distractions.reddit === true);
await msg({ type: "updateSettings", patch: { distractions: { reddit: false } } }); await sleep(400);
s = (await msg({ type: "getState" })).state;

// Usage summary off by default: no usage stored
const usage = await ev(st, "chrome.storage.local.get('usage')");
check("No usage data stored while usage summary and caps are off", !usage.usage, JSON.stringify(usage));
await msg({ type: "updateSettings", patch: { audit: { enabled: true } } });
const ig = await open("https://studio.youtube.com/");
await sleep(11000);
await close(ig);
const usage2 = await ev(st, "chrome.storage.local.get('usage')");
check("Usage summary counts aggregate seconds when opted in", !!(usage2.usage && Object.keys(usage2.usage.days || {}).length), JSON.stringify(usage2));
s = (await msg({ type: "getState" })).state;
check("Usage summary reports top categories", !!(s.usageSummary && s.usageSummary.top.length), JSON.stringify(s.usageSummary));
const exp = await msg({ type: "exportUsage" });
check("Export returns local usage and cash data", exp.ok && exp.data.usage && exp.data.cash);
await msg({ type: "deleteUsage" });
const usage3 = await ev(st, "chrome.storage.local.get('usage')");
check("Delete removes usage data", !usage3.usage);
await msg({ type: "updateSettings", patch: { audit: { enabled: false } } });

// X compose shield
await msg({ type: "updateSettings", patch: { mode: "posting" } });
console.log(pass + " passed, " + fail + " failed");
await close(st);
process.exit(fail ? 1 : 0);
