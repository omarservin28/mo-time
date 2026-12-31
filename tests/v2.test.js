const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../extension/rules.js");

const posting = (u) => R.classify(u, "posting", null).block;

test("posting allowlist: creator surfaces allowed", () => {
  const allowed = [
    "https://studio.youtube.com/", "https://studio.youtube.com/channel/UC1/analytics/tab-overview",
    "https://studio.youtube.com/channel/UC1/comments", "https://www.youtube.com/upload",
    "https://dashboard.twitch.tv/u/me/stream-manager", "https://dashboard.twitch.tv/u/me/content/clips", "https://dashboard.twitch.tv/u/me/analytics",
    "https://www.tiktok.com/tiktokstudio/upload", "https://www.tiktok.com/creator-center", "https://www.tiktok.com/analytics",
    "https://www.instagram.com/accounts/login/", "https://www.instagram.com/accounts/password/reset/",
    "https://x.com/compose/post", "https://x.com/i/account_analytics", "https://analytics.x.com/",
  ];
  for (const u of allowed) assert.equal(posting(u), false, u);
});

test("posting allowlist: distraction surfaces blocked", () => {
  const blocked = [
    "https://www.youtube.com/", "https://www.youtube.com/shorts/abc", "https://www.youtube.com/watch?v=abc",
    "https://www.youtube.com/results?search_query=x", "https://www.youtube.com/feed/notifications", "https://www.youtube.com/@someone/community",
    "https://www.twitch.tv/", "https://www.twitch.tv/directory", "https://clips.twitch.tv/abc",
    "https://www.tiktok.com/foryou", "https://www.tiktok.com/live",
    "https://www.instagram.com/", "https://www.instagram.com/reels/", "https://www.instagram.com/explore/",
    "https://www.instagram.com/create/", "https://www.instagram.com/create/select/", "https://www.instagram.com/create/style/", "https://www.instagram.com/reels/create/", "https://www.instagram.com/someone/",
    "https://x.com/home", "https://x.com/notifications", "https://x.com/explore",
  ];
  for (const u of blocked) assert.equal(posting(u), true, u);
});

test("optional distractions default off and block only when on", () => {
  const s = R.normalizeSettings(null);
  for (const id of R.DISTRACTION_IDS) assert.equal(s.distractions[id], false);
  assert.equal(s.dailyCap.enabled, false);
  assert.equal(s.audit.enabled, false);
  assert.equal(s.companionEverywhere, false);
  assert.equal(R.classifyDistraction("https://www.reddit.com/", "posting", s).block, false);
  const on = R.normalizeSettings({ distractions: { reddit: true } });
  assert.equal(R.classifyDistraction("https://www.reddit.com/r/all", "posting", on).block, true);
  assert.equal(R.classifyDistraction("https://www.reddit.com/", "off", on).block, false);
  assert.equal(R.classifyDistraction("https://example.com/", "posting", on).block, false);
});

test("upgrade preserves existing settings", () => {
  const s = R.normalizeSettings({ mode: "business", theme: "vault", hideWhileStreaming: true, sites: { youtube: false } });
  assert.equal(s.mode, "business");
  assert.equal(s.theme, "vault");
  assert.equal(s.hideWhileStreaming, true);
  assert.equal(s.sites.youtube, false);
});

test("cash migration keeps earlier focus minutes", () => {
  const c = R.normalizeCash(null, { totalFocusMinutes: 120 });
  assert.equal(c.legacyFocusMinutes, 120);
  assert.equal(c.hourlyValue, 25);
  const again = R.normalizeCash(c, { totalFocusMinutes: 999 });
  assert.equal(again.legacyFocusMinutes, 120);
  assert.equal(R.cashSummary(c, null, "2026-12-27").lifetimeValue, 50);
});

test("cash calculation and no double counting", () => {
  let c = R.normalizeCash({ migrated: true }, null);
  c = R.addFocusMinutes(c, "2026-12-27", 60);
  c = R.addBlockedTime(c, "2026-12-27", 30, false, true); // outside focus: counted
  c = R.addBlockedTime(c, "2026-12-27", 30, true, true); // during focus: not counted again
  const s = R.cashSummary(c, null, "2026-12-27");
  assert.equal(s.todayMinutes, 60.5);
  assert.equal(s.todayValue, 25.21);
  assert.equal(s.blockedCount, 2);
  c.hourlyValue = 60;
  assert.equal(R.cashSummary(c, null, "2026-12-27").todayValue, 60.5);
});

test("daily and weekly rollover, weeks start Monday", () => {
  let c = R.normalizeCash({ migrated: true }, null);
  c = R.addFocusMinutes(c, "2026-12-27", 30); // Sunday
  c = R.addFocusMinutes(c, "2026-12-28", 30); // Monday, new week
  c = R.addFocusMinutes(c, "2026-12-21", 60); // previous Monday
  assert.equal(R.weekStartKey("2026-12-27"), "2026-12-21");
  assert.equal(R.weekStartKey("2026-12-28"), "2026-12-28");
  const sun = R.cashSummary(c, null, "2026-12-27");
  assert.equal(sun.todayMinutes, 30);
  assert.equal(sun.weekMinutes, 90);
  const mon = R.cashSummary(c, null, "2026-12-28");
  assert.equal(mon.todayMinutes, 30);
  assert.equal(mon.weekMinutes, 30);
  assert.equal(mon.lifetimeMinutes, 120);
});

test("milestones", () => {
  let c = R.normalizeCash({ migrated: true, legacyFocusMinutes: 0 }, null);
  assert.equal(R.cashSummary(c, null, "2026-12-27").nextMilestone, 10);
  c.legacyFocusMinutes = 60; // $25 at $25/h
  let s = R.cashSummary(c, null, "2026-12-27");
  assert.equal(s.milestone, 25);
  assert.equal(s.nextMilestone, 50);
  c.legacyFocusMinutes = 60 * 40;
  s = R.cashSummary(c, null, "2026-12-27");
  assert.equal(s.milestone, 1000);
  assert.equal(s.nextMilestone, 2500);
});
