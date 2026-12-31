// Mo Time v2.1.1 unit checks. Run: node --test tests/*.test.js
const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "extension");
require(path.join(ROOT, "rules.js"));
require(path.join(ROOT, "art.js"));
const R = globalThis.MoTimeRules, A = globalThis.MoTimeArt;
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));

test("manifest: all-sites access is part of the install (default on)", () => {
  assert.ok(manifest.host_permissions.includes("http://*/*"));
  assert.ok(manifest.host_permissions.includes("https://*/*"));
  assert.ok(!(manifest.optional_host_permissions || []).includes("https://*/*"));
});
test("manifest: floating object is a static content script on every http/https site", () => {
  const cs = manifest.content_scripts.find((c) => c.js.includes("floater.js"));
  assert.deepStrictEqual(cs.matches.slice().sort(), ["http://*/*", "https://*/*"]);
  assert.deepStrictEqual(cs.js, ["rules.js", "art.js", "media.js", "floater.js", "checkin.js"]);
});
test("manifest: blocking script still runs at document_start on the five sites", () => {
  const cs = manifest.content_scripts.find((c) => c.js.includes("content.js"));
  assert.strictEqual(cs.run_at, "document_start");
  assert.ok(cs.matches.includes("*://*.twitch.tv/*"));
});
test("cash: $0 vs $0.50 differ clearly (1 bill vs 6)", () => {
  assert.strictEqual(A.cashUnitsForToday(0, 25), 1);
  assert.strictEqual(A.cashUnitsForToday(0.5, 25), 6);
  assert.ok(A.cashUnitsForToday(0.01, 25) >= 6);
});
test("cash: growth never shrinks and caps at 28", () => {
  let prev = 0;
  for (let v = 0; v <= 200; v += 0.25) { const u = A.cashUnitsForToday(v, 25); assert.ok(u >= prev, "v=" + v); prev = u; }
  assert.strictEqual(A.cashUnitsForToday(1e6, 25), 28);
  assert.ok(A.cashUnitsForToday(5, 25) < A.cashUnitsForToday(12.5, 25));
  assert.ok(A.cashUnitsForToday(12.5, 25) < A.cashUnitsForToday(25, 25));
});
test("cash: drawn bill count grows ($0 < $0.50 < $5 < $25)", () => {
  const n = (v) => (A.companionSVG("vault", 0, { today: v, goal: 25 }).match(/<polygon/g) || []).length;
  assert.ok(n(0) < n(0.5) && n(0.5) < n(5) && n(5) < n(25));
});
test("placement: whole object stays inside the viewport at every anchor and size", () => {
  for (const [vw, vh] of [[1265, 800], [765, 489], [320, 240]]) {
    for (const [w, h] of [[72, 86], [72, 72], [120, 86]]) {
      for (const a of R.WIDGET_ANCHORS) {
        const p = R.widgetPlacement({ anchor: a }, vw, vh, w, h);
        assert.ok(p.left >= 0 && p.top >= 0 && p.left + w <= vw && p.top + h <= vh, a + " " + vw + "x" + vh);
      }
    }
  }
});
test("label: Both mode text", () => {
  assert.strictEqual(R.widgetLabel({ widgetDisplay: "both", dailyCashGoal: 25 }, { todayValue: 5 }, "vault"), "$5.00 \u00b7 20%");
  assert.strictEqual(R.widgetLabel({ widgetDisplay: "hidden" }, { todayValue: 5 }, "vault"), "");
});

test("instagram: /create, /create/select/, @create profile, feeds, and profiles are blocked in Posting mode", () => {
  for (const u of ["https://www.instagram.com/create/select/", "https://www.instagram.com/create/", "https://www.instagram.com/create", "https://www.instagram.com/create/details/",
    "https://www.instagram.com/reels/create/", "https://www.instagram.com/", "https://www.instagram.com/reels/", "https://www.instagram.com/explore/",
    "https://www.instagram.com/someone/", "https://www.instagram.com/p/abc/", "https://www.instagram.com/stories/someone/", "https://www.instagram.com/direct/inbox/"]) {
    const d = R.classify(u, "posting", null);
    assert.strictEqual(d.block, true, u);
    assert.ok(!d.creatorUrl, "no web posting link: " + u);
    assert.match(d.creatorNote, /Instagram app on your phone/);
  }
});
test("instagram: login and account pages still work in Posting mode", () => {
  for (const u of ["https://www.instagram.com/accounts/login/", "https://www.instagram.com/accounts/password/reset/", "https://www.instagram.com/challenge/abc/", "https://www.instagram.com/accounts/edit/"]) {
    assert.strictEqual(R.classify(u, "posting", null).block, false, u);
  }
});
test("instagram: Off mode never blocks, Business blocks login too", () => {
  assert.strictEqual(R.classify("https://www.instagram.com/", "off", null).block, false);
  assert.strictEqual(R.classify("https://www.instagram.com/accounts/login/", "business", null).block, true);
});
test("no Mo Time file links to instagram.com/create/select/", () => {
  for (const f of fs.readdirSync(ROOT)) {
    if (!/\.(js|html|css|json)$/.test(f)) continue;
    const s = fs.readFileSync(path.join(ROOT, f), "utf8");
    assert.ok(!/https?:\/\/(www\.)?instagram\.com\/create/.test(s), f);
  }
});
