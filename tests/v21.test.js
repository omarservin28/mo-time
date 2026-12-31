
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../extension/rules.js");
const A = require("../extension/art.js");

test("v2.1 defaults: number display, goals, fresh theme stays plant", () => {
  const s = R.normalizeSettings(null);
  assert.equal(s.widgetDisplay, "number");
  assert.equal(s.dailyCashGoal, 25);
  assert.equal(s.dailyFocusGoal, 60);
  assert.equal(s.theme, "plant");
});

test("v2.1 display and goal settings are validated and remembered", () => {
  assert.equal(R.normalizeSettings({ widgetDisplay: "goal" }).widgetDisplay, "goal");
  assert.equal(R.normalizeSettings({ widgetDisplay: "hidden" }).widgetDisplay, "hidden");
  assert.equal(R.normalizeSettings({ widgetDisplay: "bogus" }).widgetDisplay, "number");
  assert.equal(R.normalizeSettings({ dailyCashGoal: 12.5 }).dailyCashGoal, 12.5);
  assert.equal(R.normalizeSettings({ dailyCashGoal: -3 }).dailyCashGoal, 25);
  assert.equal(R.normalizeSettings({ dailyFocusGoal: 45 }).dailyFocusGoal, 45);
  assert.equal(R.normalizeSettings({ theme: "rocket" }).theme, "rocket");
});

test("v2.1 placement: 4 corners and 4 edges, always on screen", () => {
  const vw = 1280, vh = 800, w = 50, h = 59;
  const at = (a) => R.widgetPlacement({ anchor: a }, vw, vh, w, h);
  assert.deepEqual(at("top-left"), { left: 10, top: 10 });
  assert.deepEqual(at("top-right"), { left: vw - w - 10, top: 10 });
  assert.deepEqual(at("bottom-left"), { left: 10, top: vh - h - 10 });
  assert.deepEqual(at("bottom-right"), { left: vw - w - 10, top: vh - h - 10 });
  assert.deepEqual(at("top"), { left: (vw - w) / 2, top: 10 });
  assert.deepEqual(at("bottom"), { left: (vw - w) / 2, top: vh - h - 10 });
  assert.deepEqual(at("left"), { left: 10, top: Math.round((vh - h) / 2) });
  assert.deepEqual(at("right"), { left: vw - w - 10, top: Math.round((vh - h) / 2) });
  // small window keeps it on screen
  for (const a of R.WIDGET_ANCHORS) {
    const p = R.widgetPlacement({ anchor: a }, 40, 40, w, h);
    assert.ok(p.left >= 0 && p.top >= 0, a);
  }
  // dragged position clamped after resize
  assert.deepEqual(R.widgetPlacement({ left: 1200, top: 780 }, 600, 400, w, h), { left: 550, top: 341 });
  // legacy right/bottom positions still work
  assert.deepEqual(R.widgetPlacement({ right: 20, bottom: 20 }, vw, vh, w, h), { left: vw - w - 20, top: vh - h - 20 });
  assert.deepEqual(R.normalizeWidgetPos({ anchor: "left" }), { anchor: "left" });
  assert.equal(R.normalizeWidgetPos({ anchor: "middle" }), null);
});

test("v2.1 label: number, percent of daily goal, hidden", () => {
  const cash = { todayValue: 0.18, todayFocusMinutes: 30 };
  assert.equal(R.widgetLabel({ widgetDisplay: "number" }, cash, "vault"), "$0.18");
  assert.equal(R.widgetLabel({ widgetDisplay: "goal", dailyCashGoal: 18 }, cash, "vault"), "1%");
  assert.equal(R.widgetLabel({ widgetDisplay: "goal", dailyCashGoal: 0.36 }, cash, "vault"), "50%");
  assert.equal(R.widgetLabel({ widgetDisplay: "hidden" }, cash, "vault"), "");
  assert.equal(R.widgetLabel({ widgetDisplay: "number" }, cash, "plant"), "30m");
  assert.equal(R.widgetLabel({ widgetDisplay: "goal", dailyFocusGoal: 60 }, cash, "plant"), "50%");
  assert.equal(R.widgetLabel({ widgetDisplay: "hidden" }, cash, "rocket"), "");
});

test("v2.1 cash summary exposes today's finished focus minutes without changing values", () => {
  let c = R.normalizeCash({ migrated: true, legacyFocusMinutes: 0, hourlyValue: 25, days: {} }, null);
  c = R.addFocusMinutes(c, "2026-12-27", 30);
  const s = R.cashSummary(c, null, "2026-12-27");
  assert.equal(s.todayFocusMinutes, 30);
  assert.equal(s.todayValue, 12.5);
});

test("v2.0.1 taller cash: $0.18 draws 6 bills, zero stays empty, growth is monotonic", () => {
  const polys = (v) => (A.companionSVG("vault", 0, { value: v }).match(/<polygon/g) || []).length;
  assert.equal(polys(0), 1);
  assert.ok(polys(0.18) >= 18, "six bills");
  let prev = 0;
  for (const v of [0.01, 0.18, 1, 5, 25, 50, 100, 250, 1000, 10000, 1e6]) {
    const n = polys(v);
    assert.ok(n >= prev, "monotonic at " + v);
    prev = n;
  }
});
