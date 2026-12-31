// Mo Time v2.1.2 unit tests: Facebook rules, migration, check-in decisions.
const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const R = require("../extension/rules.js");

const base = () => R.normalizeSettings(null);
const withFb = (fb, extra) => R.normalizeSettings(Object.assign({ facebook: fb }, extra || {}));
const blocked = (u, mode, s) => R.classify(u, mode, s.sites, s).block;

test("version is 2.1.3 and Facebook is the sixth supported site", () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "extension", "manifest.json"), "utf8"));
  assert.equal(m.version, "2.1.3");
  assert.deepEqual(R.SITE_IDS.slice().sort(), ["facebook", "instagram", "tiktok", "twitch", "x", "youtube"]);
  assert.equal(base().sites.facebook, true);
  assert.ok(!R.DISTRACTION_IDS.includes("facebook"));
  assert.equal(R.DISTRACTION_IDS.length, 8);
});

test("manifest covers facebook.com subdomains and messenger.com, floater script adds check-in", () => {
  const m = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "extension", "manifest.json"), "utf8"));
  const cs = m.content_scripts.find((c) => c.js.includes("content.js"));
  for (const p of ["*://*.facebook.com/*", "*://facebook.com/*", "*://*.messenger.com/*", "*://messenger.com/*"]) assert.ok(cs.matches.includes(p), p);
  assert.equal(cs.run_at, "document_start");
  const fl = m.content_scripts.find((c) => c.js.includes("floater.js"));
  assert.ok(fl.js.includes("checkin.js"));
  assert.ok(m.host_permissions.includes("https://*/*"));
  assert.ok(!(m.permissions || []).includes("history"));
});

test("siteForHost maps Facebook hosts", () => {
  for (const h of ["facebook.com", "www.facebook.com", "web.facebook.com", "m.facebook.com", "business.facebook.com", "adsmanager.facebook.com", "creatorstudio.facebook.com", "messenger.com", "www.messenger.com"]) assert.equal(R.siteForHost(h), "facebook", h);
  assert.equal(R.siteForHost("notfacebook.com"), null);
});

const POSTING_ALLOWED = [
  "https://www.facebook.com/login/", "https://www.facebook.com/login.php?next=x", "https://www.facebook.com/checkpoint/",
  "https://www.facebook.com/recover/initiate/", "https://business.facebook.com/business/loginpage/",
  "https://business.facebook.com/", "https://business.facebook.com/latest/home", "https://business.facebook.com/latest/composer",
  "https://business.facebook.com/latest/posts", "https://business.facebook.com/latest/inbox", "https://business.facebook.com/latest/content_calendar",
  "https://www.facebook.com/latest/home", "https://business.facebook.com/creatorstudio", "https://creatorstudio.facebook.com/",
  "https://www.facebook.com/professional_dashboard/", "https://www.facebook.com/composer", "https://www.facebook.com/pages", "https://www.facebook.com/me",
  "https://adsmanager.facebook.com/adsmanager/manage/campaigns", "https://www.facebook.com/adsmanager", "https://business.facebook.com/adsmanager",
  "https://business.facebook.com/latest/ads", "https://business.facebook.com/ads/manager", "https://business.facebook.com/billing_hub/accounts/",
  "https://www.facebook.com/ads/manager/billing", "https://www.facebook.com/ad_center/",
];
const POSTING_BLOCKED = [
  "https://www.facebook.com/", "https://web.facebook.com/", "https://m.facebook.com/", "https://www.facebook.com/home.php",
  "https://www.facebook.com/watch", "https://www.facebook.com/watch/?v=123", "https://www.facebook.com/reel/123", "https://www.facebook.com/reels/",
  "https://www.facebook.com/stories/", "https://www.facebook.com/stories/123/456", "https://www.facebook.com/gaming/", "https://www.facebook.com/gaming/play/1",
  "https://www.facebook.com/groups/", "https://www.facebook.com/groups/12345", "https://www.facebook.com/groups/feed/",
  "https://www.facebook.com/zuck", "https://www.facebook.com/profile.php?id=4", "https://www.facebook.com/people/Someone/123/",
  "https://www.facebook.com/friends/", "https://www.facebook.com/events/", "https://www.facebook.com/memories/", "https://www.facebook.com/photo/?fbid=1",
  "https://www.facebook.com/marketplace/", "https://www.facebook.com/marketplace/selling/", "https://www.facebook.com/messages/", "https://www.messenger.com/",
];

test("Posting mode: allowed Facebook posting, suite, login, and Ads pages", () => {
  const s = base();
  for (const u of POSTING_ALLOWED) assert.equal(blocked(u, "posting", s), false, u);
});
test("Posting mode: blocked Facebook feed, Watch, Reels, Stories, Gaming, Groups, other profiles; Marketplace and Messenger off by default", () => {
  const s = base();
  for (const u of POSTING_BLOCKED) assert.equal(blocked(u, "posting", s), true, u);
});

test("Marketplace option: Selling only vs Full Marketplace, Posting and Business", () => {
  const sell = withFb({ marketplace: true, marketplaceScope: "selling" });
  const full = withFb({ marketplace: true, marketplaceScope: "full" });
  const off = base();
  const sellingPages = ["https://www.facebook.com/marketplace/selling/", "https://www.facebook.com/marketplace/you/selling", "https://www.facebook.com/marketplace/create/item", "https://www.facebook.com/marketplace/you/insights"];
  const browsePages = ["https://www.facebook.com/marketplace/", "https://www.facebook.com/marketplace/category/electronics", "https://www.facebook.com/marketplace/item/123", "https://www.facebook.com/marketplace/search"];
  for (const mode of ["posting", "business"]) {
    for (const u of sellingPages) {
      assert.equal(blocked(u, mode, sell), false, mode + " selling " + u);
      assert.equal(blocked(u, mode, full), false, mode + " full " + u);
      assert.equal(blocked(u, mode, off), true, mode + " off " + u);
    }
    for (const u of browsePages) {
      assert.equal(blocked(u, mode, sell), true, mode + " selling " + u);
      assert.equal(blocked(u, mode, full), false, mode + " full " + u);
      assert.equal(blocked(u, mode, off), true, mode + " off " + u);
    }
  }
});

test("Messenger option: facebook.com/messages and messenger.com", () => {
  const on = withFb({ messenger: true });
  const off = base();
  for (const mode of ["posting", "business"]) {
    for (const u of ["https://www.facebook.com/messages/", "https://www.facebook.com/messages/t/123", "https://www.facebook.com/messages/e2ee/t/1", "https://www.messenger.com/", "https://www.messenger.com/t/123"]) {
      assert.equal(blocked(u, mode, on), false, mode + " on " + u);
      assert.equal(blocked(u, mode, off), true, mode + " off " + u);
    }
  }
});

test("Meta Ads option: on by default in Posting and Business; off blocks ads", () => {
  const on = base();
  assert.equal(on.facebook.ads, true);
  const off = withFb({ ads: false });
  for (const mode of ["posting", "business"]) {
    for (const u of ["https://adsmanager.facebook.com/adsmanager/manage/campaigns", "https://www.facebook.com/adsmanager", "https://business.facebook.com/billing_hub"]) {
      assert.equal(blocked(u, mode, on), false, mode + " " + u);
      assert.equal(blocked(u, mode, off), true, mode + " " + u);
    }
  }
});

test("Business mode: Facebook fully blocked except Ads, Marketplace, Messenger when on", () => {
  const s = base();
  for (const u of ["https://www.facebook.com/", "https://www.facebook.com/watch", "https://business.facebook.com/latest/home", "https://business.facebook.com/latest/composer", "https://www.facebook.com/login/", "https://www.facebook.com/marketplace/", "https://www.facebook.com/messages/", "https://www.messenger.com/"]) assert.equal(blocked(u, "business", s), true, u);
  assert.equal(blocked("https://adsmanager.facebook.com/", "business", s), false);
  const all = withFb({ marketplace: true, marketplaceScope: "full", messenger: true });
  assert.equal(blocked("https://www.facebook.com/marketplace/", "business", all), false);
  assert.equal(blocked("https://www.messenger.com/", "business", all), false);
  assert.equal(blocked("https://business.facebook.com/latest/home", "business", all), true);
  assert.equal(blocked("https://www.facebook.com/", "business", all), true);
});

test("Off mode blocks nothing on Facebook; site switch off leaves Facebook open", () => {
  const s = base();
  for (const u of POSTING_ALLOWED.concat(POSTING_BLOCKED)) assert.equal(blocked(u, "off", s), false, u);
  const off = R.normalizeSettings({ sites: { facebook: false } });
  assert.equal(blocked("https://www.facebook.com/", "posting", off), false);
  assert.equal(blocked("https://www.facebook.com/", "business", off), false);
});

test("other five sites unchanged", () => {
  const s = base();
  assert.equal(blocked("https://www.youtube.com/", "posting", s), true);
  assert.equal(blocked("https://studio.youtube.com/", "posting", s), false);
  assert.equal(blocked("https://x.com/compose/post", "posting", s), false);
  assert.equal(blocked("https://dashboard.twitch.tv/", "business", s), true);
});

test("migration: old Facebook distraction off -> supported site on with default options", () => {
  const m = R.migrateFacebookSite({ mode: "posting", sites: { youtube: false }, distractions: { facebook: false, reddit: true } });
  assert.equal(m.settings.sites.facebook, true);
  assert.equal(m.settings.sites.youtube, false);
  assert.equal(m.settings.distractions.reddit, true);
  assert.ok(!m.settings.distractions.facebook);
  assert.deepEqual(m.settings.facebook, { ads: true, marketplace: false, marketplaceScope: "selling", messenger: false });
});
test("migration: old Facebook distraction on -> Facebook stays fully blocked (work options off)", () => {
  const m = R.migrateFacebookSite({ sites: { x: true }, distractions: { facebook: true } });
  assert.equal(m.hadLegacyOn, true);
  assert.equal(m.settings.sites.facebook, true);
  assert.deepEqual(m.settings.facebook, { ads: false, marketplace: false, marketplaceScope: "selling", messenger: false });
  assert.equal(blocked("https://adsmanager.facebook.com/", "posting", m.settings), true);
  assert.equal(blocked("https://www.facebook.com/", "business", m.settings), true);
});
test("migration: already migrated settings keep the user's Facebook choices", () => {
  const m = R.migrateFacebookSite({ sites: { facebook: false }, facebook: { messenger: true } });
  assert.equal(m.settings.sites.facebook, false);
  assert.equal(m.settings.facebook.messenger, true);
  assert.equal(m.changed, false);
});

test("locked session refuses turning Facebook work options on", () => {
  const now = Date.now();
  const session = { active: true, startedAt: now - 1000, endsAt: now + 600000, locked: true, mode: "posting" };
  const before = base();
  assert.ok(R.refuseChange(session, now, before, { facebook: { marketplace: true } }));
  assert.ok(R.refuseChange(session, now, before, { facebook: { messenger: true } }));
  assert.equal(R.refuseChange(session, now, before, { facebook: { ads: false } }), null);
  assert.ok(R.refuseChange(session, now, before, { sites: { facebook: false } }));
});

// ---- check-in -------------------------------------------------------------
const MIN = 60000;
const NOW = new Date(2026, 11, 28, 14, 0, 0).getTime();
const dec = (u, mode, s, cs, elapsed, ctx, session) => R.checkinDecision(u, mode, s, cs || null, session || null, NOW, elapsed === undefined ? 6 * MIN : elapsed, ctx || {});

test("check-in defaults: on, 5 minutes", () => {
  const s = base();
  assert.equal(s.checkin.enabled, true);
  assert.equal(s.checkin.minutes, 5);
});
test("check-in appears after the interval on known distractions that are not blocked", () => {
  const s = base();
  assert.equal(dec("https://www.reddit.com/r/all", "posting", s).show, true);
  assert.equal(dec("https://www.reddit.com/r/all", "posting", s, null, 4 * MIN).show, false);
  assert.equal(dec("https://www.youtube.com/", "off", s).show, true);
  assert.equal(dec("https://www.facebook.com/", "off", s).show, true);
  const sw = R.normalizeSettings({ sites: { twitch: false } });
  assert.equal(dec("https://www.twitch.tv/directory", "posting", sw).show, true);
  const three = R.normalizeSettings({ checkin: { minutes: 3 } });
  assert.equal(dec("https://www.reddit.com/", "posting", three, null, 3 * MIN).show, true);
});
test("check-in never appears on blocked pages, creator pages, or work pages", () => {
  const s = base();
  assert.equal(dec("https://www.youtube.com/", "posting", s).show, false);
  assert.equal(dec("https://www.facebook.com/", "posting", s).show, false);
  assert.equal(dec("https://dashboard.twitch.tv/", "off", s).show, false);
  assert.equal(dec("https://studio.youtube.com/", "off", s).show, false);
  assert.equal(dec("https://business.facebook.com/latest/composer", "off", s).show, false);
  assert.equal(dec("https://adsmanager.facebook.com/", "posting", s).show, false);
  assert.equal(dec("https://www.facebook.com/messages/", "posting", withFb({ messenger: true })).show, false);
  const redditOn = R.normalizeSettings({ distractions: { reddit: true } });
  assert.equal(dec("https://www.reddit.com/", "posting", redditOn).show, false);
  assert.equal(dec("https://www.reddit.com/", "off", redditOn).show, true);
  assert.equal(dec("https://example.com/", "off", s).show, false);
});
test("check-in respects off switch, streaming hide, fullscreen, hidden tab", () => {
  assert.equal(dec("https://www.reddit.com/", "posting", R.normalizeSettings({ checkin: { enabled: false } })).show, false);
  assert.equal(dec("https://www.reddit.com/", "posting", R.normalizeSettings({ hideWhileStreaming: true })).show, false);
  assert.equal(dec("https://www.reddit.com/", "posting", base(), null, 6 * MIN, { fullscreen: true }).show, false);
  assert.equal(dec("https://www.reddit.com/", "posting", base(), null, 6 * MIN, { hidden: true }).show, false);
  assert.equal(dec("https://www.reddit.com/", "posting", base(), null, 6 * MIN, { blocked: true }).show, false);
});
test("check-in cooldowns: remind later, work today, always allow, temporary block", () => {
  const s = base();
  const today = R.localDateKey(new Date(NOW));
  assert.equal(dec("https://www.reddit.com/", "posting", s, { snooze: { "dist:reddit": NOW + 2 * MIN } }).reason, "snoozed");
  assert.equal(dec("https://www.reddit.com/", "posting", s, { snooze: { "dist:reddit": NOW - 1 } }).show, true);
  assert.equal(dec("https://www.reddit.com/", "posting", s, { workToday: { "dist:reddit": today } }).reason, "work-today");
  assert.equal(dec("https://www.reddit.com/", "posting", s, { workToday: { "dist:reddit": "2026-12-27" } }).show, true);
  assert.equal(dec("https://www.reddit.com/", "posting", R.normalizeSettings({ checkin: { alwaysAllow: ["dist:reddit"] } })).reason, "always-allow");
  assert.equal(dec("https://www.youtube.com/", "off", s, { blocks: { youtube: { until: NOW + 10 * MIN } } }).reason, "temp-blocked");
  assert.equal(dec("https://www.youtube.com/", "off", s, { blocks: { youtube: { until: NOW - 1 } } }).show, true);
});
test("temporary block lasts the rest of the focus session", () => {
  const session = { active: true, startedAt: 100, endsAt: NOW + 10 * MIN };
  assert.equal(R.checkinBlockActive({ blocks: { youtube: { session: 100 } } }, "youtube", session, NOW), true);
  assert.equal(R.checkinBlockActive({ blocks: { youtube: { session: 99 } } }, "youtube", session, NOW), false);
  assert.equal(R.checkinBlockActive({ blocks: { youtube: { session: 100 } } }, "youtube", null, NOW), false);
});
