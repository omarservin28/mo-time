// Mo Time — background service worker.
// All state lives in chrome.storage.local so it survives service worker restarts.
importScripts("rules.js");
const R = self.MoTimeRules;

const ALARM_TICK = "mo-time-tick";

async function load() {
  const data = await chrome.storage.local.get(["settings", "session", "stats", "widgetPos", "lastCompleted", "cash", "usage", "themeChoice", "checkinState"]);
  return {
    settings: R.normalizeSettings(data.settings),
    session: data.session && data.session.active ? data.session : null,
    stats: R.normalizeStats(data.stats),
    widgetPos: R.normalizeWidgetPos(data.widgetPos),
    themeChoice: data.themeChoice === true,
    lastCompleted: data.lastCompleted || null,
    cash: R.normalizeCash(data.cash, data.stats),
    usage: data.usage || null,
    capReached: null,
    checkinState: R.normalizeCheckinState(data.checkinState),
  };
}

// v2.1: the chosen growing object is remembered in settings.theme. On the first
// run after upgrading an existing install, the object becomes the cash stack
// once (cash stack). After that the user's own choice is kept. Fresh installs
// keep the default and can pick any object.
async function applyThemeChoiceOnce() {
  const data = await chrome.storage.local.get(["settings", "stats", "cash", "themeChoice"]);
  if (data.themeChoice === true) return;
  const existing = !!(data.settings || data.stats || data.cash);
  if (existing && data.settings) {
    const s = R.normalizeSettings(data.settings);
    s.theme = "vault";
    await chrome.storage.local.set({ settings: s, themeChoice: true });
  } else if (existing) {
    const s = R.normalizeSettings(null);
    s.theme = "vault";
    await chrome.storage.local.set({ settings: s, themeChoice: true });
  } else {
    await chrome.storage.local.set({ themeChoice: true });
  }
}


// ---- v2.1.1 always-on floating object -------------------------------------
// v2.1.1 final: the floating object is a manifest content script on every
// http/https website (all-sites access is part of the install, as the default).
// The access is used only to draw the object; nothing is read or recorded.
// Older builds registered a dynamic copy; it is removed here so only the
// manifest copy runs. floater.js also ignores a second copy.
const FLOATER_FILES = ["rules.js", "art.js", "floater.js"];
const FLOATER_SCRIPT_ID = "mo-time-floater-all-sites";
const ALL_SITES = ["http://*/*", "https://*/*"];

async function hasAllSites() {
  try { return await chrome.permissions.contains({ origins: ALL_SITES }); } catch (e) { return false; }
}

async function injectFloaterIntoOpenTabs() {
  let tabs = [];
  try { tabs = await chrome.tabs.query({ url: ALL_SITES }); } catch (e) { return; }
  for (const tab of tabs) {
    if (!tab.id) continue;
    try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: FLOATER_FILES }); } catch (e) { /* restricted page */ }
  }
}

async function retireOldCompanionScript() {
  try {
    const list = await chrome.scripting.getRegisteredContentScripts({ ids: [COMPANION_SCRIPT_ID] });
    if (list.length) await chrome.scripting.unregisterContentScripts({ ids: [COMPANION_SCRIPT_ID] });
  } catch (e) {}
}

let floaterChain = Promise.resolve();
function syncFloaterScript() {
  floaterChain = floaterChain.then(syncFloaterNow, syncFloaterNow);
  return floaterChain;
}

async function syncFloaterNow() {
  const granted = await hasAllSites();
  try {
    const have = (await chrome.scripting.getRegisteredContentScripts({ ids: [FLOATER_SCRIPT_ID] })).length > 0;
    if (have) await chrome.scripting.unregisterContentScripts({ ids: [FLOATER_SCRIPT_ID] });
  } catch (e) {}
  return { granted, registered: granted };
}

// Turn the floating object on once for existing installs. After that the
// user's own on/off choice is kept.
async function applyFloaterOnOnce() {
  const data = await chrome.storage.local.get(["settings", "floaterOnMigrated"]);
  if (data.floaterOnMigrated === true) return;
  const patch = { floaterOnMigrated: true };
  if (data.settings) {
    const s = R.normalizeSettings(data.settings);
    s.floaterEnabled = true;
    patch.settings = s;
  }
  await chrome.storage.local.set(patch);
}

// Show the plain explanation once per install or version update (not on
// browser restart, Chrome updates, or service worker wake). Existing data is
// never touched by this.
async function openOnboardingOnce(reason) {
  if (reason && reason !== "install" && reason !== "update") return;
  const version = chrome.runtime.getManifest().version;
  const data = await chrome.storage.local.get(["floaterExplainerVersion"]);
  if (data.floaterExplainerVersion === version) return;
  await chrome.storage.local.set({ floaterExplainerVersion: version, floaterOnboarding: "granted" });
  try { await chrome.tabs.create({ url: chrome.runtime.getURL("onboarding.html") }); } catch (e) {}
}

// v2.1.2: move Facebook from the optional distractions to the supported sites,
// once. Other stored data is untouched.
async function migrateFacebookOnce() {
  const data = await chrome.storage.local.get(["settings", "facebookSiteMigrated"]);
  if (data.facebookSiteMigrated === true) return;
  const patch = { facebookSiteMigrated: true };
  if (data.settings) {
    const m = R.migrateFacebookSite(data.settings);
    if (m.changed) patch.settings = m.settings;
  }
  await chrome.storage.local.set(patch);
  try {
    const ids = (await chrome.scripting.getRegisteredContentScripts()).map((c) => c.id);
    if (ids.includes(DISTRACTION_SCRIPT_PREFIX + "facebook")) await chrome.scripting.unregisterContentScripts({ ids: [DISTRACTION_SCRIPT_PREFIX + "facebook"] });
  } catch (e) {}
}

async function ensureDefaults() {
  await applyThemeChoiceOnce();
  await applyFloaterOnOnce();
  await migrateFacebookOnce();
  const data = await chrome.storage.local.get(["settings", "stats", "cash"]);
  if (!data.cash || data.cash.migrated !== true) {
    await chrome.storage.local.set({ cash: R.normalizeCash(data.cash, data.stats) });
  }
  const patch = {};
  if (!data.settings) patch.settings = R.normalizeSettings(null);
  if (!data.stats) patch.stats = R.normalizeStats(null);
  if (Object.keys(patch).length) await chrome.storage.local.set(patch);
}

// Complete a finished session exactly once.
async function settle(now) {
  const st = await load();
  if (st.session && now >= st.session.endsAt) {
    const res = R.completeSession(st.session, st.stats, now);
    if (res.rewarded) {
      await chrome.storage.local.set({
        session: null,
        stats: res.stats,
        cash: R.addFocusMinutes(st.cash, R.localDateKey(new Date(st.session.endsAt)), st.session.minutes),
        lastCompleted: { at: st.session.endsAt, theme: st.session.theme, minutes: st.session.minutes, coins: R.coinsFor(st.session.minutes) },
      });
    }
  }
  return load();
}

async function updateBadge() {
  const st = await load();
  const today = R.localDateKey(new Date());
  const n = R.streak(st.stats.completedDates, today);
  await chrome.action.setBadgeText({ text: n > 0 ? String(n) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#1d1d1f" });
  if (chrome.action.setBadgeTextColor) {
    try { await chrome.action.setBadgeTextColor({ color: "#ffffff" }); } catch (e) { /* older versions */ }
  }
  const eff = R.effectiveMode(st.settings, st.session, new Date());
  const modeName = { off: "Off", posting: "Posting mode", business: "Business mode" }[eff.mode];
  await chrome.action.setTitle({ title: "Mo Time · " + modeName + (n > 0 ? " · " + n + "-day streak" : "") });
}

async function scheduleAlarms(st) {
  await chrome.alarms.clear(ALARM_TICK);
  // Periodic tick keeps schedules and session ends accurate even if the worker sleeps.
  chrome.alarms.create(ALARM_TICK, { periodInMinutes: 1 });
  if (st.session) {
    chrome.alarms.create("mo-time-session-end", { when: Math.max(Date.now() + 500, st.session.endsAt) });
  }
}

async function refresh() {
  await ensureDefaults();
  const st = await settle(Date.now());
  await updateBadge();
  await scheduleAlarms(st);
  return st;
}

function cashTier(st) {
    const v = R.cashSummary(st.cash, st.stats, R.localDateKey(new Date())).lifetimeValue;
    if (v >= 500) return 3;
    if (v >= 100) return 2;
    if (v >= 25) return 1;
    return 0;
  }

  function publicState(st) {
  const now = Date.now();
  const eff = R.effectiveMode(st.settings, st.session, new Date(now));
  return {
    settings: st.settings,
    session: st.session,
    stats: st.stats,
    widgetPos: st.widgetPos,
    lastCompleted: st.lastCompleted,
    usageSummary: st.settings.audit.enabled ? usageSummary(st.usage, R.localDateKey(new Date())) : null,
    effective: eff,
    streak: R.streak(st.stats.completedDates, R.localDateKey(new Date(now))),
    vaultTier: cashTier(st),
    cash: R.cashSummary(st.cash, st.stats, R.localDateKey(new Date(now))),
    capReached: st.capReached || {},
    checkinState: st.checkinState || R.normalizeCheckinState(null),
    now,
  };
}

// ---- Companion on other websites (optional) ------------------------------
// Off by default. The optional http/https permission is requested by the
// settings page from a user click. The registered script only draws the
// companion; it never blocks and never reads page content.
const COMPANION_SCRIPT_ID = "mo-time-companion-everywhere";
const COMPANION_ORIGINS = ["http://*/*", "https://*/*"];
const COMPANION_FILES = ["rules.js", "art.js", "companion.js"];

async function hasCompanionPermission() {
  try { return await chrome.permissions.contains({ origins: COMPANION_ORIGINS }); } catch (e) { return false; }
}

async function registeredCompanion() {
  try {
    const list = await chrome.scripting.getRegisteredContentScripts({ ids: [COMPANION_SCRIPT_ID] });
    return list.length > 0;
  } catch (e) { return false; }
}

function isSupportedUrl(url) {
  try { return !!R.siteForHost(new URL(url).hostname); } catch (e) { return false; }
}

// Put the companion on tabs that are already open, so the user does not need to reload.
async function injectCompanionIntoOpenTabs() {
  let tabs = [];
  try { tabs = await chrome.tabs.query({ url: COMPANION_ORIGINS }); } catch (e) { return; }
  for (const tab of tabs) {
    if (!tab.id || !tab.url || isSupportedUrl(tab.url)) continue;
    try { await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: COMPANION_FILES }); } catch (e) { /* restricted page */ }
  }
}

let syncChain = Promise.resolve();
function syncCompanionScript() {
  syncChain = syncChain.then(syncCompanionScriptNow, syncCompanionScriptNow);
  return syncChain;
}

async function syncCompanionScriptNow() {
  const data = await chrome.storage.local.get(["settings"]);
  const settings = R.normalizeSettings(data.settings);
  const granted = await hasCompanionPermission();
  // If the permission was removed from Chrome's extension settings, turn the option off too.
  if (settings.companionEverywhere && !granted) {
    settings.companionEverywhere = false;
    await chrome.storage.local.set({ settings });
  }
  const want = settings.companionEverywhere && granted;
  const have = await registeredCompanion();
  try {
    if (want && !have) {
      await chrome.scripting.registerContentScripts([{
        id: COMPANION_SCRIPT_ID,
        matches: COMPANION_ORIGINS,
        js: COMPANION_FILES,
        runAt: "document_idle",
        allFrames: false,
        persistAcrossSessions: true,
      }]);
      await injectCompanionIntoOpenTabs();
    } else if (!want && have) {
      await chrome.scripting.unregisterContentScripts({ ids: [COMPANION_SCRIPT_ID] });
    }
  } catch (e) { /* registration can fail if the permission changed mid-way */ }
  return { enabled: want, granted };
}

chrome.permissions.onRemoved.addListener(() => { syncCompanionScript(); syncDistractionScripts(); syncFloaterScript(); });
chrome.permissions.onAdded.addListener(() => { syncCompanionScript(); syncDistractionScripts(); syncFloaterScript(); });
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.settings) { syncCompanionScript(); syncDistractionScripts(); }
});

// ---- Optional distraction sites, usage summary, daily caps ----------------
// All off by default. Each distraction category uses its own optional host
// permission, requested from a click in settings. Usage data is aggregate
// seconds per category per day and per hour, stored locally only.
const DISTRACTION_SCRIPT_PREFIX = "mo-time-distraction-";

function normalizeUsage(raw) {
  const u = { days: {} };
  if (raw && typeof raw === "object" && raw.days && typeof raw.days === "object") {
    for (const [k, v] of Object.entries(raw.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k) || !v) continue;
      const cats = {};
      if (v.categories && typeof v.categories === "object") {
        for (const [c, s] of Object.entries(v.categories)) if (Number.isFinite(s) && s > 0) cats[c] = s;
      }
      const hours = Array.isArray(v.hours) ? v.hours.slice(0, 24).map((h) => (Number.isFinite(h) && h > 0 ? h : 0)) : [];
      while (hours.length < 24) hours.push(0);
      const day = { categories: cats, hours };
      if (Array.isArray(v.distractionHours)) {
        const dh = v.distractionHours.slice(0, 24).map((h) => (Number.isFinite(h) && h > 0 ? h : 0));
        while (dh.length < 24) dh.push(0);
        day.distractionHours = dh;
      }
      u.days[k] = day;
    }
  }
  return u;
}

async function grantedOrigins() {
  try { return (await chrome.permissions.getAll()).origins || []; } catch (e) { return []; }
}

function originGranted(granted, origins) {
  if (granted.includes("<all_urls>")) return true;
  if (granted.includes("http://*/*") && granted.includes("https://*/*")) return true;
  return origins.every((o) => granted.includes(o));
}

let distractionChain = Promise.resolve();
function syncDistractionScripts() {
  distractionChain = distractionChain.then(syncDistractionNow, syncDistractionNow);
  return distractionChain;
}

async function syncDistractionNow() {
  const data = await chrome.storage.local.get(["settings"]);
  const settings = R.normalizeSettings(data.settings);
  const granted = await grantedOrigins();
  let registered = [];
  try { registered = await chrome.scripting.getRegisteredContentScripts(); } catch (e) { registered = []; }
  const have = new Set(registered.map((s) => s.id));
  // v2.1.3: scripts registered by 2.1.2 list only rules.js and distraction.js.
  // Re-register them once so media.js loads with them.
  for (const s of registered) {
    if (s.id.startsWith(DISTRACTION_SCRIPT_PREFIX) && Array.isArray(s.js) && !s.js.includes("media.js")) {
      try { await chrome.scripting.unregisterContentScripts({ ids: [s.id] }); have.delete(s.id); } catch (e) {}
    }
  }
  const wantsCounting = settings.audit.enabled || settings.dailyCap.enabled;
  let changed = false;
  for (const id of R.DISTRACTION_IDS) {
    const origins = R.distractionOrigins(id);
    const allowed = originGranted(granted, origins);
    const want = allowed && (settings.distractions[id] || wantsCounting);
    const sid = DISTRACTION_SCRIPT_PREFIX + id;
    try {
      if (want && !have.has(sid)) {
        await chrome.scripting.registerContentScripts([{ id: sid, matches: origins, js: ["rules.js", "media.js", "distraction.js"], runAt: "document_idle", allFrames: false, persistAcrossSessions: true }]);
        const tabs = await chrome.tabs.query({ url: origins }).catch(() => []);
        for (const tab of tabs) {
          if (tab.id) chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["rules.js", "media.js", "distraction.js"] }).catch(() => {});
        }
      } else if (!want && have.has(sid)) {
        await chrome.scripting.unregisterContentScripts({ ids: [sid] });
      }
    } catch (e) { /* permission changed mid-way */ }
    if (settings.distractions[id] && !allowed) { settings.distractions[id] = false; changed = true; }
  }
  if (changed) await chrome.storage.local.set({ settings });
}

async function capStatus() {
  const data = await chrome.storage.local.get(["settings", "usage"]);
  const settings = R.normalizeSettings(data.settings);
  const usage = normalizeUsage(data.usage);
  const today = usage.days[R.localDateKey(new Date())];
  const reached = {};
  if (settings.dailyCap.enabled && today) {
    for (const id of R.DISTRACTION_IDS) {
      if ((today.categories[id] || 0) >= settings.dailyCap.minutes * 60) reached[id] = true;
    }
  }
  return reached;
}

function usageSummary(usageRaw, todayKey) {
  const usage = normalizeUsage(usageRaw);
  const start = R.weekStartKey(todayKey);
  const totals = {};
  const hours = new Array(24).fill(0);
  const distractionHours = new Array(24).fill(0);
  let split = false; // true once any day has separate distraction-hour totals
  let daysCounted = 0;
  for (let i = 0; i < 7; i++) {
    const d = usage.days[R.addDays(start, i)];
    if (!d) continue;
    daysCounted++;
    for (const [c, s] of Object.entries(d.categories)) totals[c] = (totals[c] || 0) + s;
    d.hours.forEach((h, idx) => { hours[idx] += h; });
    if (Array.isArray(d.distractionHours)) { split = true; d.distractionHours.forEach((h, idx) => { distractionHours[idx] += h; }); }
  }
  const top = Object.entries(totals).map(([id, seconds]) => ({ id, seconds: Math.round(seconds) })).sort((a, b) => b.seconds - a.seconds);
  // Peak distraction hour ignores time on creator pages (Studio, dashboards, uploads).
  const peakSource = split ? distractionHours : hours;
  let peak = null;
  peakSource.forEach((h, idx) => { if (h > 0 && (peak === null || h > peakSource[peak])) peak = idx; });
  return { top, peakHour: peak, peakIsDistractionOnly: split, daysCounted, hours: hours.map((h) => Math.round(h)), distractionHours: distractionHours.map((h) => Math.round(h)) };
}

chrome.runtime.onInstalled.addListener((details) => { refresh(); retireOldCompanionScript().then(syncCompanionScript); syncFloaterScript().then(() => injectFloaterIntoOpenTabs()); openOnboardingOnce(details && details.reason); });
chrome.runtime.onStartup.addListener(() => { refresh(); retireOldCompanionScript().then(syncCompanionScript); syncFloaterScript(); });
chrome.alarms.onAlarm.addListener(() => { refresh(); });

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && (changes.settings || changes.session || changes.stats)) updateBadge();
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (!msg || typeof msg.type !== "string") return { ok: false, error: "bad message" };
    let st = await settle(Date.now());
    switch (msg.type) {
      case "getState":
        st.capReached = await capStatus();
        return { ok: true, state: publicState(st) };

      case "updateSettings": {
        const patch = msg.patch && typeof msg.patch === "object" ? msg.patch : {};
        const reason = R.refuseChange(st.session, Date.now(), st.settings, patch);
        if (reason) return { ok: false, error: reason, state: publicState(st) };
        const merged = Object.assign({}, st.settings, patch);
        if (patch.sites) merged.sites = Object.assign({}, st.settings.sites, patch.sites);
        if (patch.schedule) merged.schedule = Object.assign({}, st.settings.schedule, patch.schedule);
        if (patch.facebook) merged.facebook = Object.assign({}, st.settings.facebook, patch.facebook);
        if (patch.checkin) merged.checkin = Object.assign({}, st.settings.checkin, patch.checkin);
        if (patch.distractions) merged.distractions = Object.assign({}, st.settings.distractions, patch.distractions);
        const next = R.normalizeSettings(merged);
        await chrome.storage.local.set({ settings: next, themeChoice: true });
        st = await refresh();
        return { ok: true, state: publicState(st) };
      }

      case "startSession": {
        if (R.sessionRunning(st.session, Date.now())) return { ok: false, error: "A session is already running.", state: publicState(st) };
        const eff = R.effectiveMode(st.settings, null, new Date());
        const session = R.startSession(st.settings, Number(msg.minutes), Date.now(), eff.mode);
        await chrome.storage.local.set({ session, lastCompleted: null });
        st = await refresh();
        return { ok: true, state: publicState(st) };
      }

      case "endSessionEarly": {
        if (!st.session) return { ok: true, state: publicState(st) };
        if (!R.canEndEarly(st.session, Date.now())) return { ok: false, error: "This session is locked until it ends.", state: publicState(st) };
        await chrome.storage.local.set({ session: null });
        st = await refresh();
        return { ok: true, state: publicState(st) };
      }

      case "setWidgetPos": {
        const p = R.normalizeWidgetPos(msg.pos);
        if (p) await chrome.storage.local.set({ widgetPos: p });
        return { ok: true };
      }

      case "dismissCompleted":
        await chrome.storage.local.set({ lastCompleted: null });
        return { ok: true };

      case "floaterAccess": {
        const synced = await syncFloaterScript();
        if (synced.granted) await chrome.storage.local.set({ floaterOnboarding: "granted" });
        return { ok: true, granted: synced.granted };
      }

      case "companionStatus": {
        const synced = await syncCompanionScript();
        return { ok: true, enabled: synced.enabled, granted: synced.granted };
      }

      case "disableCompanionEverywhere": {
        // Turn off and give the optional permission back.
        const cur = R.normalizeSettings((await chrome.storage.local.get(["settings"])).settings);
        cur.companionEverywhere = false;
        await chrome.storage.local.set({ settings: cur });
        await syncCompanionScript();
        let removed = false;
        try { removed = await chrome.permissions.remove({ origins: COMPANION_ORIGINS }); } catch (e) { removed = false; }
        const granted = await hasCompanionPermission();
        st = await load();
        return { ok: !granted, removed, granted, state: publicState(st) };
      }

      case "setHourlyValue": {
        const v = Number(msg.value);
        if (!Number.isFinite(v) || v < 0 || v > 10000) return { ok: false, error: "Enter an hourly value from 0 to 10000.", state: publicState(st) };
        const cash = R.normalizeCash(st.cash, st.stats);
        cash.hourlyValue = Math.round(v * 100) / 100;
        await chrome.storage.local.set({ cash });
        st = await load();
        return { ok: true, state: publicState(st) };
      }

      case "blockedTick": {
        // Aggregate only: seconds a blocked screen was visible, and a count of blocked views.
        const cash = R.addBlockedTime(st.cash, R.localDateKey(new Date()), Number(msg.seconds) || 0, R.sessionRunning(st.session, Date.now()), !!msg.newBlock);
        await chrome.storage.local.set({ cash });
        return { ok: true };
      }

      case "usageTick": {
        const cat = String(msg.category || "");
        const known = R.DISTRACTION_IDS.includes(cat) || R.SITE_IDS.includes(cat);
        const secs = Number(msg.seconds);
        if (!known || !Number.isFinite(secs) || secs <= 0) return { ok: false };
        if (!st.settings.audit.enabled && !st.settings.dailyCap.enabled) return { ok: true };
        const usage = normalizeUsage(st.usage);
        const now = new Date();
        const key = R.localDateKey(now);
        if (!usage.days[key]) usage.days[key] = { categories: {}, hours: new Array(24).fill(0) };
        const day = usage.days[key];
        if (!Array.isArray(day.distractionHours)) day.distractionHours = new Array(24).fill(0);
        day.categories[cat] = (day.categories[cat] || 0) + Math.min(secs, 30);
        day.hours[now.getHours()] += Math.min(secs, 30);
        // Distraction time: optional distraction categories always; the five main sites
        // only on non-creator pages. Older senders without the flag count as distractions.
        const isDistraction = R.DISTRACTION_IDS.includes(cat) || msg.distraction !== false;
        if (isDistraction) day.distractionHours[now.getHours()] += Math.min(secs, 30);
        const keys = Object.keys(usage.days).sort();
        while (keys.length > 60) delete usage.days[keys.shift()];
        await chrome.storage.local.set({ usage });
        return { ok: true };
      }

      case "exportUsage": {
        const data = await chrome.storage.local.get(["usage", "cash"]);
        return { ok: true, data: { exportedAt: new Date().toISOString(), usage: normalizeUsage(data.usage), cash: R.normalizeCash(data.cash, st.stats) } };
      }

      case "deleteUsage":
        await chrome.storage.local.remove("usage");
        return { ok: true };

      case "disableDistraction": {
        const id = msg.id;
        if (!R.DISTRACTION_IDS.includes(id)) return { ok: false, error: "unknown category" };
        const cur = R.normalizeSettings((await chrome.storage.local.get(["settings"])).settings);
        cur.distractions[id] = false;
        await chrome.storage.local.set({ settings: cur });
        await syncDistractionScripts();
        if (!cur.audit.enabled && !cur.dailyCap.enabled) {
          try { await chrome.permissions.remove({ origins: R.distractionOrigins(id) }); } catch (e) {}
        }
        st = await load();
        return { ok: true, state: publicState(st) };
      }

      case "checkinAnswer": {
        // v2.1.2 check-in answers. Only the site key is stored, never an address.
        const key = String(msg.key || "");
        if (!/^[a-z0-9.:-]{1,140}$/.test(key)) return { ok: false, error: "bad key" };
        const cs = R.normalizeCheckinState((await chrome.storage.local.get(["checkinState"])).checkinState);
        const now = Date.now();
        const interval = st.settings.checkin.minutes * 60000;
        if (msg.answer === "block") {
          if (R.sessionRunning(st.session, now)) cs.blocks[key] = { session: st.session.startedAt };
          else cs.blocks[key] = { until: now + 30 * 60000 };
          delete cs.snooze[key];
        } else if (msg.answer === "work") {
          cs.workToday[key] = R.localDateKey(new Date(now));
        } else if (msg.answer === "always") {
          const cur = R.normalizeSettings(st.settings);
          if (!cur.checkin.alwaysAllow.includes(key)) cur.checkin.alwaysAllow.push(key);
          await chrome.storage.local.set({ settings: cur });
        } else if (msg.answer === "later") {
          cs.snooze[key] = now + interval;
        } else if (msg.answer === "unblock") {
          delete cs.blocks[key];
        } else {
          return { ok: false, error: "bad answer" };
        }
        const today = R.localDateKey(new Date(now));
        for (const [k, d] of Object.entries(cs.workToday)) if (d !== today) delete cs.workToday[k];
        for (const [k, u] of Object.entries(cs.snooze)) if (!(u > now)) delete cs.snooze[k];
        await chrome.storage.local.set({ checkinState: cs });
        st = await load();
        return { ok: true, state: publicState(st) };
      }

      case "resetStats":
        await chrome.storage.local.set({ stats: R.normalizeStats(null), lastCompleted: null, cash: R.normalizeCash({ migrated: true, legacyFocusMinutes: 0, days: {} }, null) });
        st = await refresh();
        return { ok: true, state: publicState(st) };

      default:
        return { ok: false, error: "unknown message" };
    }
  })().then(sendResponse, (err) => sendResponse({ ok: false, error: String(err && err.message || err) }));
  return true;
});

refresh();
retireOldCompanionScript().then(syncCompanionScript);
syncFloaterScript();
syncDistractionScripts();
