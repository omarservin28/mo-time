// Mo Time — shared logic (no DOM, no network). Loaded by the service worker,
// content scripts, popup, settings, the standalone preview, and Node tests.
(function (root) {
  "use strict";

  const SITES = {
    youtube: {
      label: "YouTube",
      domains: ["youtube.com", "youtube-nocookie.com"],
      creatorUrl: "https://studio.youtube.com/",
      creatorLabel: "Open YouTube Studio",
    },
    twitch: {
      label: "Twitch",
      domains: ["twitch.tv"],
      creatorUrl: "https://dashboard.twitch.tv/",
      creatorLabel: "Open Twitch Dashboard",
    },
    tiktok: {
      label: "TikTok",
      domains: ["tiktok.com"],
      creatorUrl: "https://www.tiktok.com/tiktokstudio/upload",
      creatorLabel: "Open TikTok Studio",
    },
    instagram: {
      label: "Instagram",
      domains: ["instagram.com"],
      // v2.1.1: no web posting link. instagram.com/create/select/ redirects to
      // the @create profile, and web posting is limited, so Instagram posting
      // points to the phone app instead.
      creatorUrl: null,
      creatorLabel: null,
      creatorNote: "Post from the Instagram app on your phone. Instagram's web posting is limited, so the web feed, Reels, and profiles stay paused here.",
    },
    facebook: {
      label: "Facebook",
      // v2.1.2: Facebook is a supported site. messenger.com is treated as Facebook
      // Messenger. business., adsmanager., creatorstudio., web., and m. are
      // subdomains of facebook.com and match too.
      domains: ["facebook.com", "messenger.com"],
      creatorUrl: "https://business.facebook.com/latest/composer",
      creatorLabel: "Create a post in Meta Business Suite",
    },
    x: {
      label: "X",
      domains: ["x.com", "twitter.com"],
      creatorUrl: "https://x.com/compose/post",
      creatorLabel: "Write a post on X",
    },
  };
  const SITE_IDS = Object.keys(SITES);

  const THEMES = [
    { id: "plant", label: "Plant" },
    { id: "pet", label: "Pet" },
    { id: "city", label: "City" },
    { id: "vault", label: "Cash stack" },
    { id: "campfire", label: "Campfire" },
    { id: "rocket", label: "Rocket" },
    { id: "pixel", label: "Pixel art" },
    { id: "character", label: "Character" },
  ];

  const MODES = ["off", "posting", "business"];
  const DURATIONS = [15, 25, 45, 60, 90];

  const DEFAULT_SETTINGS = {
    mode: "posting",
    sites: { youtube: true, twitch: true, tiktok: true, instagram: true, x: true, facebook: true },
    // v2.1.2 Facebook options. Marketplace and Messenger are off by default:
    // most people use them for browsing and chatting, so they open only when
    // the user says they are work. Meta Ads is on by default because running
    // ads is work, like Studio and dashboards on the other sites.
    facebook: { ads: true, marketplace: false, marketplaceScope: "selling", messenger: false },
    // v2.1.2 distraction check-in ("Getting distracted?").
    checkin: { enabled: true, minutes: 5, alwaysAllow: [] },
    schedule: {
      enabled: false,
      days: [1, 2, 3, 4, 5],
      start: "09:00",
      end: "17:00",
      mode: "business",
    },
    lockSessions: false,
    theme: "plant",
    hideWhileStreaming: false,
    companionEverywhere: false,
    distractions: { reddit: false, discord: false, facebook: false, snapchat: false, news: false, sports: false, shopping: false, streaming: false, games: false },
    dailyCap: { enabled: false, minutes: 30 },
    audit: { enabled: false },
    appearance: "system",
    sessionMinutes: 25,
    // v2.1: on-screen object text. "number", "goal" (% of daily goal), or "hidden".
    widgetDisplay: "number",
    dailyCashGoal: 25,
    dailyFocusGoal: 60,
    // v2.1.1: always-on floating object. On by default. hideInFullscreen is optional.
    floaterEnabled: true,
    hideInFullscreen: false,
  };

  const DEFAULT_STATS = {
    coins: 0,
    completedSessions: 0,
    completedDates: [],
    totalFocusMinutes: 0,
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function normalizeSettings(raw) {
    const s = clone(DEFAULT_SETTINGS);
    if (!raw || typeof raw !== "object") return s;
    if (MODES.includes(raw.mode)) s.mode = raw.mode;
    if (raw.sites && typeof raw.sites === "object") {
      for (const id of SITE_IDS) if (typeof raw.sites[id] === "boolean") s.sites[id] = raw.sites[id];
    }
    if (raw.schedule && typeof raw.schedule === "object") {
      const r = raw.schedule;
      if (typeof r.enabled === "boolean") s.schedule.enabled = r.enabled;
      if (Array.isArray(r.days)) s.schedule.days = r.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
      if (isHHMM(r.start)) s.schedule.start = r.start;
      if (isHHMM(r.end)) s.schedule.end = r.end;
      if (r.mode === "posting" || r.mode === "business") s.schedule.mode = r.mode;
    }
    if (typeof raw.lockSessions === "boolean") s.lockSessions = raw.lockSessions;
    if (THEMES.some((t) => t.id === raw.theme)) s.theme = raw.theme;
    if (typeof raw.hideWhileStreaming === "boolean") s.hideWhileStreaming = raw.hideWhileStreaming;
    if (typeof raw.companionEverywhere === "boolean") s.companionEverywhere = raw.companionEverywhere;
    if (raw.distractions && typeof raw.distractions === "object") {
      for (const id of DISTRACTION_IDS) if (typeof raw.distractions[id] === "boolean") s.distractions[id] = raw.distractions[id];
    }
    if (raw.dailyCap && typeof raw.dailyCap === "object") {
      if (typeof raw.dailyCap.enabled === "boolean") s.dailyCap.enabled = raw.dailyCap.enabled;
      if (Number.isFinite(raw.dailyCap.minutes)) s.dailyCap.minutes = Math.max(5, Math.min(240, Math.round(raw.dailyCap.minutes)));
    }
    if (raw.audit && typeof raw.audit === "object" && typeof raw.audit.enabled === "boolean") s.audit.enabled = raw.audit.enabled;
    if (["system", "light", "dark"].includes(raw.appearance)) s.appearance = raw.appearance;
    if (DURATIONS.includes(raw.sessionMinutes)) s.sessionMinutes = raw.sessionMinutes;
    if (["number", "goal", "both", "time", "hidden"].includes(raw.widgetDisplay)) s.widgetDisplay = raw.widgetDisplay;
    if (typeof raw.floaterEnabled === "boolean") s.floaterEnabled = raw.floaterEnabled;
    if (typeof raw.hideInFullscreen === "boolean") s.hideInFullscreen = raw.hideInFullscreen;
    if (Number.isFinite(raw.dailyCashGoal) && raw.dailyCashGoal > 0) s.dailyCashGoal = Math.min(100000, Math.round(raw.dailyCashGoal * 100) / 100);
    if (Number.isFinite(raw.dailyFocusGoal) && raw.dailyFocusGoal > 0) s.dailyFocusGoal = Math.min(1440, Math.round(raw.dailyFocusGoal));
    if (raw.facebook && typeof raw.facebook === "object") {
      const f = raw.facebook;
      if (typeof f.ads === "boolean") s.facebook.ads = f.ads;
      if (typeof f.marketplace === "boolean") s.facebook.marketplace = f.marketplace;
      if (f.marketplaceScope === "selling" || f.marketplaceScope === "full") s.facebook.marketplaceScope = f.marketplaceScope;
      if (typeof f.messenger === "boolean") s.facebook.messenger = f.messenger;
    }
    if (raw.checkin && typeof raw.checkin === "object") {
      if (typeof raw.checkin.enabled === "boolean") s.checkin.enabled = raw.checkin.enabled;
      if (CHECKIN_INTERVALS.includes(raw.checkin.minutes)) s.checkin.minutes = raw.checkin.minutes;
      if (Array.isArray(raw.checkin.alwaysAllow)) s.checkin.alwaysAllow = raw.checkin.alwaysAllow.filter((k) => typeof k === "string" && /^[a-z0-9.:-]{1,120}$/.test(k)).slice(0, 200);
    }
    return s;
  }

  const CHECKIN_INTERVALS = [1, 2, 3, 5, 10, 15, 30];

  // v2.1.2 upgrade: Facebook was an optional distraction category (plain block,
  // off by default). Now it is a supported site.
  // - Old Facebook distraction off (or never set): Facebook switch on, the
  //   normal default for supported sites. Posting mode blocks its feeds.
  // - Old Facebook distraction on: Facebook switch on, and Marketplace,
  //   Messenger, and Meta Ads options off, so Facebook stays fully blocked in
  //   Posting and Business mode, as the user chose.
  // The old distractions.facebook flag is cleared so nothing blocks twice.
  // Returns { settings, changed, hadLegacyOn }.
  function migrateFacebookSite(raw) {
    const s = normalizeSettings(raw);
    let changed = false, hadLegacyOn = false;
    if (raw && typeof raw === "object") {
      const legacy = raw.distractions && typeof raw.distractions === "object" ? raw.distractions.facebook : undefined;
      const hasSite = raw.sites && typeof raw.sites === "object" && typeof raw.sites.facebook === "boolean";
      if (!hasSite) {
        s.sites.facebook = true;
        changed = true;
        if (legacy === true) {
          hadLegacyOn = true;
          s.facebook = { ads: false, marketplace: false, marketplaceScope: "selling", messenger: false };
        }
      }
      if (legacy !== undefined) changed = true;
    }
    return { settings: s, changed, hadLegacyOn };
  }

  function normalizeStats(raw) {
    const s = clone(DEFAULT_STATS);
    if (!raw || typeof raw !== "object") return s;
    if (Number.isFinite(raw.coins) && raw.coins >= 0) s.coins = Math.floor(raw.coins);
    if (Number.isFinite(raw.completedSessions) && raw.completedSessions >= 0) s.completedSessions = Math.floor(raw.completedSessions);
    if (Array.isArray(raw.completedDates)) s.completedDates = raw.completedDates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d));
    if (Number.isFinite(raw.totalFocusMinutes) && raw.totalFocusMinutes >= 0) s.totalFocusMinutes = Math.floor(raw.totalFocusMinutes);
    return s;
  }

  function isHHMM(v) { return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v); }
  function toMinutes(hhmm) { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; }

  // ---- Schedule -----------------------------------------------------------
  function scheduleActive(schedule, date) {
    if (!schedule || !schedule.enabled) return false;
    const day = date.getDay();
    const prev = (day + 6) % 7;
    const now = date.getHours() * 60 + date.getMinutes();
    const start = toMinutes(schedule.start);
    const end = toMinutes(schedule.end);
    if (start === end) return false;
    if (start < end) return schedule.days.includes(day) && now >= start && now < end;
    // Overnight window: starts on a selected day and ends the next morning.
    if (schedule.days.includes(day) && now >= start) return true;
    if (schedule.days.includes(prev) && now < end) return true;
    return false;
  }

  function sessionRunning(session, now) {
    return !!(session && session.active && now < session.endsAt);
  }

  // Returns { mode, source } where source is "manual", "schedule", or "session".
  function effectiveMode(settings, session, date) {
    const s = normalizeSettings(settings);
    const now = date.getTime();
    let mode = s.mode;
    let source = "manual";
    if (scheduleActive(s.schedule, date)) { mode = s.schedule.mode; source = "schedule"; }
    if (sessionRunning(session, now) && session.locked && session.mode && session.mode !== "off") {
      // A locked session keeps at least the mode it started with.
      if (mode === "off" || (session.mode === "business" && mode === "posting")) {
        mode = session.mode; source = "session";
      }
    }
    return { mode, source };
  }

  // ---- URL classification -------------------------------------------------
  function siteForHost(hostname) {
    const h = String(hostname || "").toLowerCase().replace(/\.$/, "");
    for (const id of SITE_IDS) {
      for (const d of SITES[id].domains) {
        if (h === d || h.endsWith("." + d)) return id;
      }
    }
    return null;
  }

  function startsWithAny(path, prefixes) {
    return prefixes.some((p) => path === p || path.startsWith(p.endsWith("/") ? p : p + "/") || path.startsWith(p + "?"));
  }

  // Precise creator-tool allowlist for Posting mode. Anything else on these
  // sites is treated as a distraction and blocked. No blanket domain allow.
  function seg(path) { return path.toLowerCase().split("/").filter(Boolean); }

  function isCreatorTool(site, host, path) {
    const p = path.toLowerCase();
    const parts = seg(p);
    switch (site) {
      case "youtube":
        // Studio covers analytics, comments, community, content, and uploads.
        if (host === "studio.youtube.com" || host === "accounts.youtube.com") return true;
        if (startsWithAny(p, ["/upload", "/signin", "/logout", "/servicelogin", "/accounts", "/create_channel", "/reauth"])) return true;
        // Channel community management lives in Studio; the public /community tab is browsing.
        return false;
      case "twitch":
        if (host === "dashboard.twitch.tv") return true; // stream manager, clips manager, analytics
        if (host === "id.twitch.tv" || host === "passport.twitch.tv") return true;
        return startsWithAny(p, ["/login", "/signup", "/logout", "/creatorcamp"]);
      case "tiktok":
        if (host === "tiktokstudio.tiktok.com" || host.startsWith("studio.")) return true;
        return startsWithAny(p, ["/tiktokstudio", "/upload", "/creator-center", "/analytics", "/login", "/signup", "/logout", "/passport"]);
      case "instagram":
        // v2.1.1: only login and account pages. Web posting is limited and
        // /create/ and /create/select/ land on the @create profile, so /create,
        // Reels, feeds, and every profile stay blocked. Posting happens in the
        // Instagram phone app.
        if (startsWithAny(p, ["/accounts", "/challenge", "/oauth"])) return true;
        return false;
      case "facebook": {
        const role = facebookRole(host, path);
        return role !== "feed";
      }
      case "x":
        if (host === "studio.x.com" || host === "analytics.x.com") return true;
        if (startsWithAny(p, ["/compose", "/i/flow/login", "/i/flow/signup", "/login", "/logout", "/i/flow/single_sign_on", "/account/access"])) return true;
        if (startsWithAny(p, ["/i/account_analytics"])) return true;
        return false;
      default:
        return false;
    }
  }

  // ---- Optional distraction sites -----------------------------------------
  // Off by default. Each category needs its own optional host permission.
  const DISTRACTIONS = {
    reddit: { label: "Reddit", domains: ["reddit.com"] },
    discord: { label: "Discord web", domains: ["discord.com"] },
    facebook: { label: "Facebook", domains: ["facebook.com"] },
    snapchat: { label: "Snapchat web", domains: ["snapchat.com"] },
    news: { label: "News", domains: ["cnn.com", "nytimes.com", "foxnews.com", "bbc.com", "bbc.co.uk", "news.google.com", "washingtonpost.com"] },
    sports: { label: "Sports", domains: ["espn.com", "sports.yahoo.com", "bleacherreport.com", "cbssports.com"] },
    shopping: { label: "Shopping", domains: ["amazon.com", "ebay.com", "walmart.com", "target.com", "etsy.com"] },
    streaming: { label: "Streaming and movies", domains: ["netflix.com", "hulu.com", "disneyplus.com", "primevideo.com", "max.com", "hbomax.com"] },
    games: { label: "Games", domains: ["roblox.com", "steampowered.com", "poki.com", "crazygames.com", "epicgames.com"] },
  };
  // v2.1.2: Facebook moved from the optional distractions to the supported
  // sites. The old key stays readable for migration only.
  const LEGACY_FACEBOOK_DISTRACTION = DISTRACTIONS.facebook;
  delete DISTRACTIONS.facebook;
  const DISTRACTION_IDS = Object.keys(DISTRACTIONS);

  function distractionOrigins(id) {
    const d = DISTRACTIONS[id];
    if (!d) return [];
    const out = [];
    for (const dom of d.domains) {
      out.push("*://" + dom + "/*", "*://*." + dom + "/*");
    }
    return out;
  }

  function distractionForHost(hostname) {
    const h = String(hostname || "").toLowerCase().replace(/\.$/, "");
    for (const id of DISTRACTION_IDS) {
      for (const d of DISTRACTIONS[id].domains) {
        if (h === d || h.endsWith("." + d)) return id;
      }
    }
    return null;
  }

  function classifyDistraction(urlString, mode, settings) {
    let u;
    try { u = new URL(urlString); } catch (e) { return { block: false }; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return { block: false };
    const id = distractionForHost(u.hostname);
    if (!id) return { block: false };
    const s = normalizeSettings(settings);
    const on = s.distractions[id] === true;
    const active = mode === "posting" || mode === "business";
    return { id, label: DISTRACTIONS[id].label, block: on && active, kind: "site" };
  }

  // ---- v2.1.2 Facebook -----------------------------------------------------
  // Path roles on Facebook, from logged-out checks of the live addresses on
  // Dec 28, 2026 (redirects only; not tested while logged in).
  function fbPath(pathname) {
    let p = String(pathname || "/").toLowerCase();
    if (p.length > 1) p = p.replace(/\/+$/, "");
    return p || "/";
  }
  function under(p, prefixes) {
    return prefixes.some((x) => p === x || p.startsWith(x + "/"));
  }
  const FB_LOGIN = ["/login", "/login.php", "/checkpoint", "/recover", "/recover/initiate", "/two_step_verification", "/business/loginpage", "/logout.php"];
  const FB_ADS = ["/adsmanager", "/ads/manager", "/ads", "/ad_center", "/billing_hub", "/billing"];
  const FB_SUITE = ["/latest", "/creatorstudio", "/professional_dashboard", "/pages/manage", "/home"];
  const FB_MARKET_SELLING = ["/marketplace/selling", "/marketplace/you/selling", "/marketplace/create", "/marketplace/you/insights", "/marketplace/you/offers"];

  // Returns the role of a Facebook URL:
  // "login", "ads", "suite" (Business Suite, Page management, composer page),
  // "messenger", "marketplace" (browsing), "marketplace-selling", or "feed".
  function facebookRole(host, pathname) {
    const h = String(host || "").toLowerCase();
    const p = fbPath(pathname);
    const isMessengerHost = h === "messenger.com" || h.endsWith(".messenger.com");
    if (under(p, FB_LOGIN)) return "login";
    if (isMessengerHost) return "messenger";
    if (h === "adsmanager.facebook.com") return "ads";
    if (h === "creatorstudio.facebook.com") return "suite";
    if (under(p, FB_ADS)) return "ads";
    if (h === "business.facebook.com") {
      if (p === "/") return "suite";
      return "suite";
    }
    if (under(p, FB_SUITE) || p === "/composer" || p === "/pages" || p === "/me") return "suite";
    if (under(p, ["/messages"])) return "messenger";
    if (under(p, ["/marketplace"])) return under(p, FB_MARKET_SELLING) ? "marketplace-selling" : "marketplace";
    return "feed";
  }

  // Facebook decision for Posting and Business mode.
  // Returns { block, kind, role, work } where work means an allowed work page
  // (posting tools, ads, marketplace, messenger) that the check-in skips.
  function classifyFacebook(host, pathname, mode, settings) {
    const s = normalizeSettings(settings);
    const f = s.facebook;
    const role = facebookRole(host, pathname);
    const marketOk = f.marketplace && (f.marketplaceScope === "full" || role === "marketplace-selling");
    if (mode === "posting") {
      if (role === "login" || role === "suite") return { block: false, role, work: true };
      if (role === "ads") return { block: !f.ads, role, work: f.ads };
      if (role === "messenger") return { block: !f.messenger, role, work: f.messenger };
      if (role === "marketplace" || role === "marketplace-selling") return { block: !marketOk, role, work: marketOk };
      return { block: true, role, work: false };
    }
    if (mode === "business") {
      // Business mode keeps Facebook closed, except the work tools the user
      // turned on. Login stays closed like on the other sites.
      if (role === "ads") return { block: !f.ads, role, work: f.ads };
      if (role === "messenger") return { block: !f.messenger, role, work: f.messenger };
      if (role === "marketplace" || role === "marketplace-selling") return { block: !marketOk, role, work: marketOk };
      return { block: true, role, work: false };
    }
    return { block: false, role, work: false };
  }

  // Decide what to do with a URL.
  // Returns { site, block: boolean, kind: "feed"|"site"|null, creatorUrl, creatorLabel }
  // sites may be the sites map (older callers) or the full settings object.
  function classify(urlString, mode, sites, settings) {
    let u;
    try { u = new URL(urlString); } catch (e) { return { site: null, block: false, kind: null }; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return { site: null, block: false, kind: null };
    const host = u.hostname.toLowerCase();
    const site = siteForHost(host);
    if (!site) return { site: null, block: false, kind: null };
    const info = { site, block: false, kind: null, creatorUrl: SITES[site].creatorUrl, creatorLabel: SITES[site].creatorLabel, creatorNote: SITES[site].creatorNote || "", label: SITES[site].label };
    const enabled = !sites || sites[site] !== false;
    if (!enabled || mode === "off" || !mode) return info;
    if (site === "facebook") {
      const full = settings || (sites && sites.facebook && typeof sites.facebook === "object" ? sites : null) || (sites && sites.sites ? sites : null);
      const fb = classifyFacebook(host, u.pathname, mode, full);
      info.role = fb.role;
      info.work = fb.work;
      if (fb.block) { info.block = true; info.kind = mode === "business" ? "site" : "feed"; }
      return info;
    }
    if (mode === "business") { info.block = true; info.kind = "site"; return info; }
    if (mode === "posting") {
      if (isCreatorTool(site, host, u.pathname)) return info;
      info.block = true; info.kind = "feed"; return info;
    }
    return info;
  }

  // ---- Sessions -----------------------------------------------------------
  function startSession(settings, minutes, now, currentMode) {
    const s = normalizeSettings(settings);
    const m = DURATIONS.includes(minutes) ? minutes : s.sessionMinutes;
    const mode = currentMode && currentMode !== "off" ? currentMode : (s.mode !== "off" ? s.mode : "posting");
    return {
      active: true,
      startedAt: now,
      endsAt: now + m * 60000,
      minutes: m,
      mode,
      locked: !!s.lockSessions,
      theme: s.theme,
    };
  }

  function sessionProgress(session, now) {
    if (!session || !session.active) return 0;
    const total = session.endsAt - session.startedAt;
    if (total <= 0) return 1;
    return Math.max(0, Math.min(1, (now - session.startedAt) / total));
  }

  function canEndEarly(session, now) {
    if (!sessionRunning(session, now)) return false;
    return !session.locked;
  }

  function coinsFor(minutes) { return Math.max(1, Math.round(minutes)); }

  function localDateKey(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + d;
  }

  function addDays(key, delta) {
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(y, m - 1, d + delta);
    return localDateKey(dt);
  }

  // Consecutive days with at least one completed session, ending today or yesterday.
  function streak(completedDates, today) {
    const set = new Set(completedDates || []);
    let cursor = today;
    if (!set.has(cursor)) {
      cursor = addDays(today, -1);
      if (!set.has(cursor)) return 0;
    }
    let n = 0;
    while (set.has(cursor)) { n++; cursor = addDays(cursor, -1); }
    return n;
  }

  // Apply completion exactly once. Returns { session, stats, rewarded }.
  function completeSession(session, stats, now) {
    const st = normalizeStats(stats);
    if (!session || !session.active || now < session.endsAt) return { session, stats: st, rewarded: false };
    const finishedAt = new Date(session.endsAt);
    const key = localDateKey(finishedAt);
    st.coins += coinsFor(session.minutes);
    st.completedSessions += 1;
    st.totalFocusMinutes += session.minutes;
    if (!st.completedDates.includes(key)) st.completedDates.push(key);
    if (st.completedDates.length > 400) st.completedDates = st.completedDates.slice(-400);
    return { session: null, stats: st, rewarded: true, completedTheme: session.theme };
  }

  // ---- Cash stack (estimate) ----------------------------------------------
  // Estimated value = counted minutes / 60 * hourly value.
  // Counted minutes = finished focus-session minutes + minutes a blocked screen
  // was shown outside a focus session. Blocked time during a focus session is
  // not added again. Blocked distractions are stored only as aggregate counters.
  const DEFAULT_HOURLY_VALUE = 25;
  const CASH_MILESTONES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

  function normalizeCash(raw, stats) {
    const c = { hourlyValue: DEFAULT_HOURLY_VALUE, legacyFocusMinutes: 0, migrated: false, days: {} };
    if (raw && typeof raw === "object") {
      if (Number.isFinite(raw.hourlyValue) && raw.hourlyValue >= 0) c.hourlyValue = Math.min(10000, Math.round(raw.hourlyValue * 100) / 100);
      if (Number.isFinite(raw.legacyFocusMinutes) && raw.legacyFocusMinutes >= 0) c.legacyFocusMinutes = raw.legacyFocusMinutes;
      c.migrated = raw.migrated === true;
      if (raw.days && typeof raw.days === "object") {
        for (const [k, v] of Object.entries(raw.days)) {
          if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v || typeof v !== "object") continue;
          c.days[k] = {
            focusMinutes: Number.isFinite(v.focusMinutes) && v.focusMinutes > 0 ? v.focusMinutes : 0,
            blockedSecondsOutsideFocus: Number.isFinite(v.blockedSecondsOutsideFocus) && v.blockedSecondsOutsideFocus > 0 ? v.blockedSecondsOutsideFocus : 0,
            blockedCount: Number.isFinite(v.blockedCount) && v.blockedCount > 0 ? Math.floor(v.blockedCount) : 0,
          };
        }
      }
    }
    if (!c.migrated) {
      // Upgrade from the vault: keep earlier finished focus minutes as the starting stack.
      const st = normalizeStats(stats);
      c.legacyFocusMinutes = st.totalFocusMinutes;
      c.migrated = true;
    }
    return c;
  }

  function dayEntry(cash, key) {
    if (!cash.days[key]) cash.days[key] = { focusMinutes: 0, blockedSecondsOutsideFocus: 0, blockedCount: 0 };
    return cash.days[key];
  }

  function addFocusMinutes(cash, key, minutes) {
    const c = normalizeCash(cash, null);
    if (Number.isFinite(minutes) && minutes > 0) dayEntry(c, key).focusMinutes += minutes;
    return c;
  }

  // seconds: time the blocked screen was visible. duringFocus: a focus session was running.
  function addBlockedTime(cash, key, seconds, duringFocus, newBlock) {
    const c = normalizeCash(cash, null);
    const d = dayEntry(c, key);
    if (newBlock) d.blockedCount += 1;
    if (!duringFocus && Number.isFinite(seconds) && seconds > 0) d.blockedSecondsOutsideFocus += Math.min(seconds, 60);
    return c;
  }

  function dayMinutes(cash, key) {
    const d = cash.days[key];
    if (!d) return 0;
    return d.focusMinutes + d.blockedSecondsOutsideFocus / 60;
  }

  function weekStartKey(key) {
    const [y, m, d] = key.split("-").map(Number);
    const dt = new Date(y, m - 1, d);
    const back = (dt.getDay() + 6) % 7; // Monday start
    return addDays(key, -back);
  }

  function weekMinutes(cash, key) {
    const start = weekStartKey(key);
    let sum = 0;
    for (let i = 0; i < 7; i++) sum += dayMinutes(cash, addDays(start, i));
    return sum;
  }

  function lifetimeMinutes(cash) {
    let sum = cash.legacyFocusMinutes || 0;
    for (const k of Object.keys(cash.days)) sum += dayMinutes(cash, k);
    return sum;
  }

  function valueOf(minutes, hourlyValue) {
    return Math.round((minutes / 60) * hourlyValue * 100) / 100;
  }

  function cashSummary(cashRaw, stats, todayKey) {
    const c = normalizeCash(cashRaw, stats);
    const life = lifetimeMinutes(c);
    const lifetimeValue = valueOf(life, c.hourlyValue);
    const reached = CASH_MILESTONES.filter((m) => lifetimeValue >= m);
    const next = CASH_MILESTONES.find((m) => lifetimeValue < m) || null;
    let blockedCount = 0;
    for (const k of Object.keys(c.days)) blockedCount += c.days[k].blockedCount;
    return {
      hourlyValue: c.hourlyValue,
      todayMinutes: Math.round(dayMinutes(c, todayKey) * 10) / 10,
      weekMinutes: Math.round(weekMinutes(c, todayKey) * 10) / 10,
      lifetimeMinutes: Math.round(life * 10) / 10,
      todayValue: valueOf(dayMinutes(c, todayKey), c.hourlyValue),
      todayFocusMinutes: Math.round(((c.days[todayKey] && c.days[todayKey].focusMinutes) || 0) * 10) / 10,
      weekValue: valueOf(weekMinutes(c, todayKey), c.hourlyValue),
      lifetimeValue,
      milestone: reached.length ? reached[reached.length - 1] : 0,
      nextMilestone: next,
      blockedCount,
      weekStart: weekStartKey(todayKey),
    };
  }

  // Vault tier from completed sessions: piggy bank -> safe -> bank vault.
  function vaultTier(completedSessions) {
    if (completedSessions >= 12) return 2;
    if (completedSessions >= 4) return 1;
    return 0;
  }

  // Lock rules for settings changes while a locked session runs.
  // Returns null if allowed, or a reason string if refused.
  function refuseChange(session, now, before, patch) {
    if (!sessionRunning(session, now) || !session.locked) return null;
    const b = normalizeSettings(before);
    if (patch.mode !== undefined && MODES.includes(patch.mode)) {
      const rank = { off: 0, posting: 1, business: 2 };
      if (rank[patch.mode] < rank[session.mode]) return "Locked until your focus session ends.";
    }
    if (patch.sites) {
      for (const id of SITE_IDS) {
        if (patch.sites[id] === false && b.sites[id] === true) return "Locked until your focus session ends.";
      }
    }
    if (patch.facebook && typeof patch.facebook === "object") {
      // Turning on a Facebook work option opens pages, which weakens blocking.
      for (const k of ["ads", "marketplace", "messenger"]) {
        if (patch.facebook[k] === true && b.facebook[k] !== true) return "Locked until your focus session ends.";
      }
      if (patch.facebook.marketplaceScope === "full" && b.facebook.marketplaceScope !== "full") return "Locked until your focus session ends.";
    }
    if (patch.schedule && b.schedule.enabled && patch.schedule.enabled === false) return "Locked until your focus session ends.";
    if (patch.lockSessions === false) return "Locked until your focus session ends.";
    return null;
  }

  // v2.1 on-screen object placement. Anchors: 4 corners and 4 edge centers.
  const WIDGET_ANCHORS = ["top-left", "top", "top-right", "left", "right", "bottom-left", "bottom", "bottom-right"];
  const WIDGET_MARGIN = 10;

  // Returns { left, top } in px, always fully on screen.
  function widgetPlacement(pos, vw, vh, w, h) {
    const m = WIDGET_MARGIN;
    const maxLeft = Math.max(0, vw - w);
    const maxTop = Math.max(0, vh - h);
    let left, top;
    const anchor = pos && WIDGET_ANCHORS.includes(pos.anchor) ? pos.anchor : null;
    if (anchor) {
      const col = anchor.endsWith("left") || anchor === "left" ? "left" : anchor.endsWith("right") || anchor === "right" ? "right" : "center";
      const row = anchor.startsWith("top") || anchor === "top" ? "top" : anchor.startsWith("bottom") || anchor === "bottom" ? "bottom" : "middle";
      left = col === "left" ? m : col === "right" ? vw - w - m : (vw - w) / 2;
      top = row === "top" ? m : row === "bottom" ? vh - h - m : (vh - h) / 2;
    } else if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) {
      left = pos.left; top = pos.top;
    } else if (pos && Number.isFinite(pos.right) && Number.isFinite(pos.bottom)) {
      // Positions saved by earlier versions.
      left = vw - w - pos.right; top = vh - h - pos.bottom;
    } else {
      left = vw - w - 20; top = vh - h - 20;
    }
    return { left: Math.round(Math.min(Math.max(0, left), maxLeft)), top: Math.round(Math.min(Math.max(0, top), maxTop)) };
  }

  function normalizeWidgetPos(pos) {
    if (!pos || typeof pos !== "object") return null;
    if (WIDGET_ANCHORS.includes(pos.anchor)) return { anchor: pos.anchor };
    if (Number.isFinite(pos.left) && Number.isFinite(pos.top)) return { left: Math.max(0, pos.left), top: Math.max(0, pos.top) };
    if (Number.isFinite(pos.right) && Number.isFinite(pos.bottom)) return { right: Math.max(0, pos.right), bottom: Math.max(0, pos.bottom) };
    return null;
  }

  // Text under the on-screen object. Cash stack: today's estimated cash.
  // Other objects: today's finished focus minutes.
  function widgetLabel(settings, cash, theme) {
    const mode = settings && settings.widgetDisplay;
    if (mode === "hidden") return "";
    const c = cash || {};
    const mins = Math.max(0, Number(c.todayFocusMinutes) || 0);
    const fmtMins = (m) => {
      const whole = Math.floor(m + 1e-9);
      return whole >= 60 ? Math.floor(whole / 60) + "h " + (whole % 60) + "m" : whole + "m";
    };
    if (mode === "time") return fmtMins(mins);
    if (theme === "vault") {
      const v = Math.max(0, Number(c.todayValue) || 0);
      const goal = Number(settings.dailyCashGoal) > 0 ? Number(settings.dailyCashGoal) : 25;
      const money = "$" + (v >= 100 ? Math.round(v).toLocaleString("en-US") : v.toFixed(2));
      const pct = Math.round((v / goal) * 100) + "%";
      if (mode === "goal") return pct;
      if (mode === "both") return money + " \u00b7 " + pct;
      return money;
    }
    const goal = Number(settings.dailyFocusGoal) > 0 ? Number(settings.dailyFocusGoal) : 60;
    const pct = Math.round((mins / goal) * 100) + "%";
    if (mode === "goal") return pct;
    if (mode === "both") return fmtMins(mins) + " \u00b7 " + pct;
    return Math.round(mins) + "m";
  }

  // v2.1.1: nearest corner or edge center to a dropped position.
  function nearestAnchor(left, top, vw, vh, w, h) {
    let best = "bottom-right", bestD = Infinity;
    for (const a of WIDGET_ANCHORS) {
      const at = widgetPlacement({ anchor: a }, vw, vh, w, h);
      const d = Math.hypot(at.left - left, at.top - top);
      if (d < bestD) { bestD = d; best = a; }
    }
    return best;
  }

  // v2.1.1: today's totals as the floating object shows them. Stored today's
  // values plus, while a focus session runs, the minutes elapsed in it so far
  // (capped at the session length). Display only; stored once when the session
  // finishes, dropped if ended early. Every tab uses the same stored state.
  function floaterToday(state, now) {
    const c = (state && state.cash) || {};
    let todayValue = Math.max(0, Number(c.todayValue) || 0);
    let todayFocusMinutes = Math.max(0, Number(c.todayFocusMinutes) || 0);
    let todayMinutes = Math.max(0, Number(c.todayMinutes) || 0);
    const s = state && state.session;
    if (s && s.active && Number.isFinite(s.startedAt)) {
      const end = Math.min(now, s.endsAt);
      const elapsed = Math.max(0, Math.min(Number(s.minutes) || 0, (end - s.startedAt) / 60000));
      const hourly = Number.isFinite(c.hourlyValue) ? c.hourlyValue : DEFAULT_HOURLY_VALUE;
      todayFocusMinutes += elapsed;
      todayMinutes += elapsed;
      todayValue += (elapsed / 60) * hourly;
    }
    return { todayValue, todayFocusMinutes, todayMinutes, hourlyValue: c.hourlyValue };
  }

  // ---- v2.1.2 distraction check-in ----------------------------------------
  // Temporary blocks from "Yes, block it" and the "No, it's work" memory.
  // Stored locally as { blocks: {key: {until, session}}, snooze: {key: until},
  // workToday: {key: "YYYY-MM-DD"} }. Keys are a site id, "dist:<category>",
  // or a domain. No page addresses or history are stored.
  function normalizeCheckinState(raw) {
    const out = { blocks: {}, snooze: {}, workToday: {} };
    if (!raw || typeof raw !== "object") return out;
    for (const k of ["blocks", "snooze", "workToday"]) {
      if (raw[k] && typeof raw[k] === "object") {
        for (const [key, v] of Object.entries(raw[k])) if (/^[a-z0-9.:-]{1,140}$/.test(key)) out[k][key] = v;
      }
    }
    return out;
  }

  function baseDomain(hostname) {
    const h = String(hostname || "").toLowerCase().replace(/\.$/, "").replace(/^(www|m|web|mobile)\./, "");
    return h;
  }

  // Key for a distracting page, or null if the page is not one Mo Time knows
  // as distracting. Also returns the label to show.
  function checkinTarget(urlString, mode, settings) {
    let u;
    try { u = new URL(urlString); } catch (e) { return null; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const s = normalizeSettings(settings);
    const host = u.hostname.toLowerCase();
    const site = siteForHost(host);
    if (site) {
      if (s.sites[site] === false || mode === "off") {
        // Off mode, or the site switch is off: the whole site is open. Skip creator pages.
        if (isWorkPage(site, host, u.pathname, s)) return null;
        return { key: site, label: SITES[site].label, kind: "site" };
      }
      const d = classify(urlString, mode, s.sites, s);
      if (d.block) return null; // blocked pages never ask
      if (site === "facebook") {
        // Allowed Facebook pages are work pages (composer, Business Suite, Ads,
        // Marketplace or Messenger when turned on) except the feed itself.
        if (d.work || d.role !== "feed") return null;
      } else if (isCreatorTool(site, host, u.pathname)) return null;
      // A feed page the current mode leaves open.
      return { key: site, label: SITES[site].label, kind: "site" };
    }
    const id = distractionForHost(host);
    if (id) {
      const active = mode === "posting" || mode === "business";
      if (s.distractions[id] === true && active) return null; // blocked by its category
      return { key: "dist:" + id, label: DISTRACTIONS[id].label, kind: "distraction" };
    }
    return null;
  }

  function isWorkPage(site, host, pathname, s) {
    if (site === "facebook") {
      const role = facebookRole(host, pathname);
      return role !== "feed";
    }
    return isCreatorTool(site, host, pathname);
  }

  function checkinBlockActive(cs, key, session, now) {
    const b = cs && cs.blocks && cs.blocks[key];
    if (!b) return false;
    if (b.session) return !!(session && session.active && session.startedAt === b.session && now < session.endsAt);
    return Number.isFinite(b.until) && now < b.until;
  }

  // Should the prompt show? elapsedMs is continuous visible time on this site
  // in this tab. ctx: { hidden, fullscreen, blocked }.
  function checkinDecision(urlString, mode, settings, csRaw, session, now, elapsedMs, ctx) {
    const s = normalizeSettings(settings);
    const c = ctx || {};
    if (!s.checkin.enabled) return { show: false, reason: "off" };
    if (s.hideWhileStreaming) return { show: false, reason: "streaming" };
    if (c.fullscreen) return { show: false, reason: "fullscreen" };
    if (c.hidden) return { show: false, reason: "hidden" };
    if (c.blocked) return { show: false, reason: "blocked" };
    const t = checkinTarget(urlString, mode, s);
    if (!t) return { show: false, reason: "not-distracting" };
    const cs = normalizeCheckinState(csRaw);
    if (checkinBlockActive(cs, t.key, session, now)) return { show: false, reason: "temp-blocked", target: t };
    if (s.checkin.alwaysAllow.includes(t.key)) return { show: false, reason: "always-allow", target: t };
    if (cs.workToday[t.key] === localDateKey(new Date(now))) return { show: false, reason: "work-today", target: t };
    if (Number.isFinite(cs.snooze[t.key]) && now < cs.snooze[t.key]) return { show: false, reason: "snoozed", target: t };
    if (!(elapsedMs >= s.checkin.minutes * 60000)) return { show: false, reason: "too-soon", target: t };
    return { show: true, reason: "ask", target: t };
  }

  const api = {
    SITES, SITE_IDS, THEMES, MODES, DURATIONS, DEFAULT_SETTINGS, DEFAULT_STATS,
    normalizeSettings, normalizeStats, scheduleActive, sessionRunning, effectiveMode,
    siteForHost, isCreatorTool, classify, facebookRole, classifyFacebook, migrateFacebookSite, CHECKIN_INTERVALS, normalizeCheckinState, checkinTarget, checkinDecision, checkinBlockActive, baseDomain, startSession, sessionProgress, canEndEarly,
    coinsFor, localDateKey, streak, completeSession, vaultTier, refuseChange, addDays,
    DISTRACTIONS, DISTRACTION_IDS, distractionOrigins, distractionForHost, classifyDistraction,
    WIDGET_ANCHORS, widgetPlacement, normalizeWidgetPos, widgetLabel, nearestAnchor, floaterToday,
    DEFAULT_HOURLY_VALUE, CASH_MILESTONES, normalizeCash, addFocusMinutes, addBlockedTime, cashSummary, weekStartKey,
  };
  root.MoTimeRules = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
