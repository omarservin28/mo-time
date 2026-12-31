// Mo Time unit tests. Run: node --test tests/
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../extension/rules.js");
const A = require("../extension/art.js");

const allOn = { youtube: true, twitch: true, tiktok: true, instagram: true, x: true };

test("site detection by host", () => {
  assert.equal(R.siteForHost("www.youtube.com"), "youtube");
  assert.equal(R.siteForHost("studio.youtube.com"), "youtube");
  assert.equal(R.siteForHost("dashboard.twitch.tv"), "twitch");
  assert.equal(R.siteForHost("www.tiktok.com"), "tiktok");
  assert.equal(R.siteForHost("www.instagram.com"), "instagram");
  assert.equal(R.siteForHost("x.com"), "x");
  assert.equal(R.siteForHost("twitter.com"), "x");
  assert.equal(R.siteForHost("notyoutube.com"), null);
  assert.equal(R.siteForHost("example.com"), null);
});

test("posting mode blocks feeds, shorts, reels, watch pages", () => {
  const blocked = [
    "https://www.youtube.com/",
    "https://www.youtube.com/shorts/abc123",
    "https://www.youtube.com/watch?v=abc",
    "https://www.youtube.com/feed/subscriptions",
    "https://www.youtube.com/results?search_query=x",
    "https://m.youtube.com/",
    "https://www.twitch.tv/",
    "https://www.twitch.tv/directory",
    "https://www.twitch.tv/somestreamer",
    "https://www.tiktok.com/",
    "https://www.tiktok.com/foryou",
    "https://www.tiktok.com/@someone",
    "https://www.instagram.com/",
    "https://www.instagram.com/reels/",
    "https://www.instagram.com/explore/",
    "https://x.com/home",
    "https://x.com/explore",
    "https://twitter.com/home",
  ];
  for (const u of blocked) {
    const d = R.classify(u, "posting", allOn);
    assert.equal(d.block, true, u);
    assert.equal(d.kind, "feed", u);
  }
});

test("posting mode allows studio, dashboards, uploads, login", () => {
  const allowed = [
    "https://studio.youtube.com/",
    "https://studio.youtube.com/channel/UC123/videos",
    "https://www.youtube.com/upload",
    "https://www.youtube.com/signin",
    "https://accounts.youtube.com/",
    "https://dashboard.twitch.tv/u/someone/home",
    "https://www.twitch.tv/login",
    "https://www.tiktok.com/tiktokstudio/upload",
    "https://www.tiktok.com/upload",
    "https://www.tiktok.com/login",
    "https://www.instagram.com/accounts/login/",
    "https://x.com/compose/post",
    "https://x.com/i/flow/login",
  ];
  for (const u of allowed) {
    assert.equal(R.classify(u, "posting", allOn).block, false, u);
  }
});

test("business mode blocks whole sites including studio", () => {
  for (const u of ["https://studio.youtube.com/", "https://www.youtube.com/", "https://dashboard.twitch.tv/", "https://x.com/compose/post", "https://www.instagram.com/accounts/login/"]) {
    const d = R.classify(u, "business", allOn);
    assert.equal(d.block, true, u);
    assert.equal(d.kind, "site", u);
  }
});

test("off mode and disabled sites never block", () => {
  assert.equal(R.classify("https://www.youtube.com/", "off", allOn).block, false);
  const sites = Object.assign({}, allOn, { youtube: false });
  assert.equal(R.classify("https://www.youtube.com/", "business", sites).block, false);
  assert.equal(R.classify("https://www.tiktok.com/", "business", sites).block, true);
});

test("non-target and non-http URLs are ignored", () => {
  assert.equal(R.classify("https://example.com/", "business", allOn).block, false);
  assert.equal(R.classify("chrome-extension://abc/settings.html", "business", allOn).block, false);
  assert.equal(R.classify("not a url", "business", allOn).block, false);
});

test("creator links are allowed in posting mode (no redirect loop)", () => {
  for (const id of R.SITE_IDS) {
    const url = R.SITES[id].creatorUrl;
    assert.equal(R.classify(url, "posting", allOn).block, false, url);
  }
});

test("schedule windows, including overnight", () => {
  const sched = { enabled: true, days: [1, 2, 3, 4, 5], start: "09:00", end: "17:00", mode: "business" };
  assert.equal(R.scheduleActive(sched, new Date(2026, 11, 28, 10, 0)), true); // Monday
  assert.equal(R.scheduleActive(sched, new Date(2026, 11, 28, 8, 59)), false);
  assert.equal(R.scheduleActive(sched, new Date(2026, 11, 28, 17, 0)), false);
  assert.equal(R.scheduleActive(sched, new Date(2026, 11, 27, 10, 0)), false); // Sunday
  const night = { enabled: true, days: [5], start: "22:00", end: "02:00", mode: "posting" };
  assert.equal(R.scheduleActive(night, new Date(2027, 0, 1, 23, 0)), true); // Friday night
  assert.equal(R.scheduleActive(night, new Date(2027, 0, 2, 1, 0)), true); // Saturday early
  assert.equal(R.scheduleActive(night, new Date(2027, 0, 2, 3, 0)), false);
  assert.equal(R.scheduleActive(Object.assign({}, sched, { enabled: false }), new Date(2026, 11, 28, 10, 0)), false);
});

test("effective mode: schedule overrides manual; locked session holds mode", () => {
  const s = R.normalizeSettings({ mode: "off", schedule: { enabled: true, days: [0, 1, 2, 3, 4, 5, 6], start: "00:00", end: "23:59", mode: "business" } });
  assert.deepEqual(R.effectiveMode(s, null, new Date(2026, 11, 28, 12, 0)), { mode: "business", source: "schedule" });
  const manual = R.normalizeSettings({ mode: "off" });
  const now = Date.now();
  const locked = { active: true, startedAt: now - 1000, endsAt: now + 60000, minutes: 25, mode: "posting", locked: true, theme: "plant" };
  assert.deepEqual(R.effectiveMode(manual, locked, new Date(now)), { mode: "posting", source: "session" });
  const unlocked = Object.assign({}, locked, { locked: false });
  assert.equal(R.effectiveMode(manual, unlocked, new Date(now)).mode, "off");
});

test("sessions: start, progress, early end, lock", () => {
  const s = R.normalizeSettings({ lockSessions: false });
  const now = 1_000_000;
  const sess = R.startSession(s, 25, now, "posting");
  assert.equal(sess.endsAt - sess.startedAt, 25 * 60000);
  assert.equal(R.sessionProgress(sess, now), 0);
  assert.equal(R.sessionProgress(sess, now + 12.5 * 60000), 0.5);
  assert.equal(R.canEndEarly(sess, now + 1000), true);
  const lockedS = R.startSession(R.normalizeSettings({ lockSessions: true }), 25, now, "business");
  assert.equal(lockedS.locked, true);
  assert.equal(lockedS.mode, "business");
  assert.equal(R.canEndEarly(lockedS, now + 1000), false);
  // invalid duration falls back
  assert.equal(R.startSession(s, 7, now, "posting").minutes, 25);
  // starting from off still blocks feeds during the session? Session does not change mode; it records current mode or posting.
  assert.equal(R.startSession(R.normalizeSettings({ mode: "off" }), 25, now, "off").mode, "posting");
});

test("completion rewards once; early end gives nothing", () => {
  const now = new Date(2026, 11, 28, 10, 0).getTime();
  const sess = R.startSession(R.normalizeSettings({}), 25, now, "posting");
  const early = R.completeSession(sess, null, now + 60000);
  assert.equal(early.rewarded, false);
  const done = R.completeSession(sess, null, sess.endsAt);
  assert.equal(done.rewarded, true);
  assert.equal(done.session, null);
  assert.equal(done.stats.coins, 25);
  assert.equal(done.stats.completedSessions, 1);
  assert.deepEqual(done.stats.completedDates, ["2026-12-28"]);
  const again = R.completeSession(done.session, done.stats, sess.endsAt + 1000);
  assert.equal(again.rewarded, false);
  assert.equal(again.stats.coins, 25);
});

test("streak counts consecutive days ending today or yesterday", () => {
  assert.equal(R.streak([], "2026-12-28"), 0);
  assert.equal(R.streak(["2026-12-28"], "2026-12-28"), 1);
  assert.equal(R.streak(["2026-12-26", "2026-12-27"], "2026-12-28"), 2);
  assert.equal(R.streak(["2026-12-25", "2026-12-27", "2026-12-28"], "2026-12-28"), 2);
  assert.equal(R.streak(["2026-12-25"], "2026-12-28"), 0);
  assert.equal(R.streak(["2026-12-31", "2027-01-01"], "2027-01-01"), 2);
});

test("lock refuses weakening changes only", () => {
  const now = Date.now();
  const locked = { active: true, startedAt: now - 1000, endsAt: now + 60000, minutes: 25, mode: "posting", locked: true, theme: "plant" };
  const before = R.normalizeSettings({ mode: "posting" });
  assert.ok(R.refuseChange(locked, now, before, { mode: "off" }));
  assert.equal(R.refuseChange(locked, now, before, { mode: "business" }), null);
  assert.ok(R.refuseChange(locked, now, before, { sites: { youtube: false } }));
  assert.equal(R.refuseChange(locked, now, before, { theme: "pet" }), null);
  assert.ok(R.refuseChange(locked, now, before, { lockSessions: false }));
  const unlocked = Object.assign({}, locked, { locked: false });
  assert.equal(R.refuseChange(unlocked, now, before, { mode: "off" }), null);
  assert.equal(R.refuseChange(locked, now + 120000, before, { mode: "off" }), null);
});

test("vault tiers: piggy bank, safe, bank vault", () => {
  assert.equal(R.vaultTier(0), 0);
  assert.equal(R.vaultTier(3), 0);
  assert.equal(R.vaultTier(4), 1);
  assert.equal(R.vaultTier(12), 2);
});

test("settings normalization rejects bad values", () => {
  const s = R.normalizeSettings({ mode: "party", theme: "dragon", sessionMinutes: 3, schedule: { start: "25:00", days: [9, 2] }, appearance: "neon" });
  assert.equal(s.mode, "posting");
  assert.equal(s.theme, "plant");
  assert.equal(s.sessionMinutes, 25);
  assert.equal(s.schedule.start, "09:00");
  assert.deepEqual(s.schedule.days, [2]);
  assert.equal(s.appearance, "system");
});

test("all eight companions render at every stage", () => {
  assert.equal(R.THEMES.length, 8);
  for (const t of R.THEMES) {
    for (const p of [0, 0.2, 0.5, 0.8, 1]) {
      for (const tier of [0, 1, 2]) {
        const svg = A.companionSVG(t.id, p, { tier });
        assert.ok(svg.startsWith("<svg"), t.id);
        assert.ok(svg.endsWith("</svg>"), t.id);
        assert.ok(!/NaN|undefined/.test(svg), t.id + " " + p + " " + svg);
      }
    }
    assert.equal(typeof A.stageLabel(t.id, 0.5, 0), "string");
  }
});
