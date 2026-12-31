// Mo Time settings page
(function () {
  "use strict";
  const R = globalThis.MoTimeRules;
  const A = globalThis.MoTimeArt;
  const $ = (id) => document.getElementById(id);
  let state = null;
  let noticeTimer = null;

  function send(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) return resolve({ ok: false, error: chrome.runtime.lastError.message });
        resolve(res || { ok: false, error: "No response" });
      });
    });
  }

  function notice(text, isError) {
    const n = $("notice");
    n.textContent = text || "";
    n.classList.toggle("error", !!isError);
    clearTimeout(noticeTimer);
    if (text) noticeTimer = setTimeout(() => { n.textContent = ""; }, 4000);
  }

  async function update(patch) {
    const res = await send({ type: "updateSettings", patch });
    if (res.state) state = res.state;
    if (!res.ok) notice(res.error, true);
    render();
    return res.ok;
  }

  const MODE_DESC = {
    off: "Nothing is blocked.",
    posting: "Feeds, Shorts, and Reels are blocked. Studio, dashboards, uploads, and login stay open. Instagram web feeds and profiles stay blocked; post from the Instagram phone app.",
    business: "YouTube, Twitch, TikTok, Instagram, X, and Facebook are fully blocked during work. Facebook: Meta Ads, and Marketplace or Messenger if turned on, stay open.",
  };
  const DAY_NAMES = ["S", "M", "T", "W", "T", "F", "S"];
  const DAY_FULL = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const SITE_COLORS = { youtube: "#e23b3b", twitch: "#8a5cf6", tiktok: "#1d1d1f", instagram: "#d6457f", x: "#1d1d1f", facebook: "#1877f2" };
  const SITE_GLYPH = { youtube: "\u25B6", twitch: "T", tiktok: "\u266A", instagram: "\u25CE", x: "X", facebook: "f" };

  function buildStatic() {
    const sites = $("sites");
    R.SITE_IDS.forEach((id) => {
      const row = document.createElement("div");
      row.className = "row";
      row.innerHTML = '<div class="label site-name"><span class="site-dot" style="background:' + SITE_COLORS[id] + '" aria-hidden="true">' + SITE_GLYPH[id] + '</span>' + R.SITES[id].label + '</div>' +
        '<label class="switch"><input type="checkbox" data-site="' + id + '" aria-label="Block ' + R.SITES[id].label + '"><span></span></label>';
      sites.appendChild(row);
    });
    sites.addEventListener("change", (e) => {
      const id = e.target && e.target.dataset.site;
      if (id) update({ sites: { [id]: e.target.checked } });
    });

    // v2.1.2 Facebook options and distraction check-in
    [["fbAds", "ads"], ["fbMarketplace", "marketplace"], ["fbMessenger", "messenger"]].forEach(([el, k]) => {
      $(el).addEventListener("change", (e) => update({ facebook: { [k]: e.target.checked } }));
    });
    document.querySelectorAll("#fbScope button").forEach((b) => b.addEventListener("click", () => update({ facebook: { marketplaceScope: b.dataset.scope } })));
    $("checkinEnabled").addEventListener("change", (e) => update({ checkin: { enabled: e.target.checked } }));
    const cm = $("checkinMinutes");
    R.CHECKIN_INTERVALS.forEach((m) => {
      const b = document.createElement("button");
      b.dataset.min = String(m);
      b.textContent = String(m);
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => update({ checkin: { minutes: m } }));
      cm.appendChild(b);
    });
    $("clearAlwaysAllow").addEventListener("click", () => update({ checkin: { alwaysAllow: [] } }));

    const days = $("days");
    DAY_NAMES.forEach((d, i) => {
      const b = document.createElement("button");
      b.className = "day";
      b.dataset.day = String(i);
      b.textContent = d;
      b.setAttribute("aria-label", DAY_FULL[i]);
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => {
        const cur = new Set(state.settings.schedule.days);
        if (cur.has(i)) cur.delete(i); else cur.add(i);
        update({ schedule: { days: Array.from(cur).sort() } });
      });
      days.appendChild(b);
    });

    const themes = $("themes");
    R.THEMES.forEach((th) => {
      const b = document.createElement("button");
      b.className = "theme";
      b.dataset.theme = th.id;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-checked", "false");
      b.setAttribute("aria-label", th.label);
      b.innerHTML = '<span class="t-art">' + A.companionSVG(th.id, 1, { tier: 2 }) + '</span><span class="t-name">' + th.label + "</span>";
      b.addEventListener("click", () => update({ theme: th.id }));
      themes.appendChild(b);
    });
  }

  function render() {
    if (!state) return;
    renderV2();
    const s = state.settings;
    const root = document.documentElement;
    if (s.appearance === "light" || s.appearance === "dark") root.setAttribute("data-appearance", s.appearance);
    else root.removeAttribute("data-appearance");

    const now = Date.now();
    const running = R.sessionRunning(state.session, now);
    const locked = running && state.session.locked;
    const rank = { off: 0, posting: 1, business: 2 };

    document.querySelectorAll("#modeSeg button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.mode === s.mode));
      b.disabled = locked && rank[b.dataset.mode] < rank[state.session.mode];
    });
    const eff = R.effectiveMode(s, state.session, new Date(now));
    $("modeDesc").textContent = MODE_DESC[s.mode] + (eff.source !== "manual" ? " Right now: " + eff.mode + " (" + (eff.source === "schedule" ? "schedule" : "locked session") + ")." : "");

    document.querySelectorAll("#sites input[data-site]").forEach((inp) => {
      const id = inp.dataset.site;
      inp.checked = s.sites[id] !== false;
      inp.disabled = locked && s.sites[id] !== false;
    });

    // v2.1.2
    const fbOff = s.sites.facebook === false;
    $("fbAds").checked = s.facebook.ads === true;
    $("fbMarketplace").checked = s.facebook.marketplace === true;
    $("fbMessenger").checked = s.facebook.messenger === true;
    ["fbAds", "fbMarketplace", "fbMessenger"].forEach((el) => { $(el).disabled = fbOff || (locked && !$(el).checked); });
    document.querySelectorAll("#fbScope button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.scope === s.facebook.marketplaceScope));
      b.disabled = fbOff || !s.facebook.marketplace || (locked && b.dataset.scope === "full" && s.facebook.marketplaceScope !== "full");
    });
    $("fbOptions").style.opacity = fbOff ? "0.55" : "1";
    $("checkinEnabled").checked = s.checkin.enabled !== false;
    document.querySelectorAll("#checkinMinutes button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.min) === s.checkin.minutes)));
    const aa = s.checkin.alwaysAllow || [];
    const keyName = (k) => k.startsWith("dist:") ? ((R.DISTRACTIONS[k.slice(5)] || {}).label || k.slice(5)) : ((R.SITES[k] || {}).label || k);
    $("alwaysAllowList").textContent = aa.length ? aa.map(keyName).join(", ") : "None.";
    $("clearAlwaysAllow").disabled = !aa.length;

    $("schedEnabled").checked = s.schedule.enabled;
    $("schedEnabled").disabled = locked && s.schedule.enabled;
    $("schedBody").style.opacity = s.schedule.enabled ? "1" : "0.55";
    document.querySelectorAll("#days .day").forEach((b) => b.setAttribute("aria-pressed", String(s.schedule.days.includes(Number(b.dataset.day)))));
    if (document.activeElement !== $("schedStart")) $("schedStart").value = s.schedule.start;
    if (document.activeElement !== $("schedEnd")) $("schedEnd").value = s.schedule.end;
    document.querySelectorAll("#schedMode button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.mode === s.schedule.mode)));
    $("schedNote").textContent = s.schedule.start > s.schedule.end ? "This window runs overnight into the next morning." : "";

    $("lockSessions").checked = s.lockSessions;
    $("lockSessions").disabled = locked;
    $("hideWidget").checked = s.hideWhileStreaming;
    $("floaterEnabled").checked = s.floaterEnabled !== false;
    $("hideFullscreen").checked = !!s.hideInFullscreen;
    document.querySelectorAll("#themes .theme").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.theme === s.theme)));
    const anchor = state.widgetPos && state.widgetPos.anchor;
    document.querySelectorAll("#posGrid button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.anchor === anchor)));
    $("posNote").textContent = anchor ? "" : state.widgetPos ? "Custom position from dragging. Pick a corner or edge to snap it there." : "Default: bottom right corner.";
    document.querySelectorAll("#widgetDisplaySeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.display === s.widgetDisplay)));
    if (document.activeElement !== $("dailyCashGoal")) $("dailyCashGoal").value = s.dailyCashGoal;
    if (document.activeElement !== $("dailyFocusGoal")) $("dailyFocusGoal").value = s.dailyFocusGoal;
    document.querySelectorAll("#appearanceSeg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.appearance === s.appearance)));

    const st = state.stats;
    $("stats").innerHTML =
      '<div class="stat"><b>' + state.streak + '</b><span>Day streak</span></div>' +
      '<div class="stat"><b>' + st.completedSessions + '</b><span>Sessions finished</span></div>' +
      '<div class="stat"><b>' + st.coins + '</b><span>Game coins</span></div>' +
      '<div class="stat"><b>' + st.totalFocusMinutes + '</b><span>Focus minutes</span></div>';
  }

  document.querySelectorAll("#modeSeg button").forEach((b) => b.addEventListener("click", () => update({ mode: b.dataset.mode })));
  document.querySelectorAll("#schedMode button").forEach((b) => b.addEventListener("click", () => update({ schedule: { mode: b.dataset.mode } })));
  document.querySelectorAll("#appearanceSeg button").forEach((b) => b.addEventListener("click", () => update({ appearance: b.dataset.appearance })));
  $("schedEnabled").addEventListener("change", (e) => update({ schedule: { enabled: e.target.checked } }));
  $("schedStart").addEventListener("change", (e) => { if (e.target.value) update({ schedule: { start: e.target.value } }); });
  $("schedEnd").addEventListener("change", (e) => { if (e.target.value) update({ schedule: { end: e.target.value } }); });
  $("lockSessions").addEventListener("change", (e) => update({ lockSessions: e.target.checked }));
  $("hideWidget").addEventListener("change", (e) => update({ hideWhileStreaming: e.target.checked }));
  document.querySelectorAll("#posGrid button").forEach((b) => b.addEventListener("click", async () => {
    const res = await send({ type: "setWidgetPos", pos: { anchor: b.dataset.anchor } });
    const g = await send({ type: "getState" });
    if (g && g.state) state = g.state;
    render();
  }));
  document.querySelectorAll("#widgetDisplaySeg button").forEach((b) => b.addEventListener("click", () => update({ widgetDisplay: b.dataset.display })));
  $("dailyCashGoal").addEventListener("change", (e) => update({ dailyCashGoal: Number(e.target.value) }));
  $("dailyFocusGoal").addEventListener("change", (e) => update({ dailyFocusGoal: Number(e.target.value) }));

  // ---- v2.1.1 floating object ---------------------------------------------

  $("floaterEnabled").addEventListener("change", (e) => update({ floaterEnabled: e.target.checked }));
  $("hideFullscreen").addEventListener("change", (e) => update({ hideInFullscreen: e.target.checked }));

  $("resetStats").addEventListener("click", async () => {
    if (!confirm("Reset streak, sessions, and game coins?")) return;
    const res = await send({ type: "resetStats" });
    if (res.state) state = res.state;
    render();
  });

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local") return;
    const res = await send({ type: "getState" });
    if (res.ok) { state = res.state; render(); }
  });

  (async function init() {
    buildStatic();
    buildV2();
    const res = await send({ type: "getState" });
    if (res.ok) state = res.state;
    render();
    setInterval(async () => {
      const r = await send({ type: "getState" });
      if (r.ok) { state = r.state; render(); }
    }, 15000);
  })();

  // ---- v2: distractions, cash stack, chat, usage summary -------------------
  function buildV2() {
    const box = $("distractions");
    R.DISTRACTION_IDS.forEach((id) => {
      const row = document.createElement("div");
      row.className = "row";
      row.innerHTML = '<div class="label">' + R.DISTRACTIONS[id].label + '</div>' +
        '<label class="switch"><input type="checkbox" data-dist="' + id + '" aria-label="Pause ' + R.DISTRACTIONS[id].label + '"><span></span></label>';
      box.appendChild(row);
    });
    box.addEventListener("change", (e) => {
      const id = e.target && e.target.dataset.dist;
      if (!id) return;
      if (e.target.checked) {
        // Permission request must run directly from the click.
        let req;
        try { req = chrome.permissions.request({ origins: R.distractionOrigins(id) }); } catch (err) { req = Promise.resolve(false); }
        Promise.resolve(req).then(async (granted) => {
          if (granted) await update({ distractions: { [id]: true } });
          else notice("Permission not granted. " + R.DISTRACTIONS[id].label + " stays unblocked.");
          render();
        }, () => { notice("Permission not granted."); render(); });
      } else {
        send({ type: "disableDistraction", id }).then((res) => { if (res.state) state = res.state; render(); });
      }
    });

    $("capEnabled").addEventListener("change", (e) => update({ dailyCap: { enabled: e.target.checked } }));
    $("capMinutes").addEventListener("change", (e) => update({ dailyCap: { minutes: Number(e.target.value) } }));
    $("hourlyValue").addEventListener("change", async (e) => {
      const res = await send({ type: "setHourlyValue", value: Number(e.target.value) });
      if (res.state) state = res.state;
      if (!res.ok) notice(res.error, true);
      render();
    });
    $("auditEnabled").addEventListener("change", (e) => update({ audit: { enabled: e.target.checked } }));
    $("deleteUsage").addEventListener("click", async () => {
      if (!confirm("Delete the local usage summary data?")) return;
      await send({ type: "deleteUsage" });
      const res = await send({ type: "getState" });
      if (res.ok) state = res.state;
      notice("Usage data deleted.");
      render();
    });
    $("exportUsage").addEventListener("click", async () => {
      const res = await send({ type: "exportUsage" });
      if (!res.ok) return notice("Could not export.", true);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "mo-time-data.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    });
    $("chatSend").addEventListener("click", proposeFromChat);
    $("chatInput").addEventListener("keydown", (e) => { if (e.key === "Enter") proposeFromChat(); });
  }

  function money(v) {
    const n = Math.round((Number(v) || 0) * 100) / 100;
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }

  // Consistent dollar scale: bill units depend only on the dollar amount.
  function cashUnits(value) {
    const v = Math.max(0, Number(value) || 0);
    return v <= 0 ? 0 : Math.min(48, 6 + Math.floor(Math.log(1 + v) / Math.log(1.35)));
  }

  function renderV2() {
    if (!state) return;
    const s = state.settings;
    document.querySelectorAll("#distractions input[data-dist]").forEach((inp) => { inp.checked = s.distractions[inp.dataset.dist] === true; });
    $("capEnabled").checked = s.dailyCap.enabled;
    if (document.activeElement !== $("capMinutes")) $("capMinutes").value = s.dailyCap.minutes;
    const cash = state.cash;
    if (cash) {
      if (document.activeElement !== $("hourlyValue")) $("hourlyValue").value = cash.hourlyValue;
      const stack = (value) => A.companionSVG("vault", 0, { value: Math.max(0, Number(value) || 0) });
      const card = (value, label) => '<div class="cash-card" data-units="' + cashUnits(value) + '"><div class="art">' + stack(value) + '</div><b>' + money(value) + '</b><span>' + label + ' · estimate</span></div>';
      $("cashStacks").innerHTML = card(cash.todayValue, "Today") + card(cash.weekValue, "This week") + card(cash.lifetimeValue, "All time");
      const life = Math.max(0, cash.lifetimeValue || 0);
      const prev = cash.milestone || 0;
      const next = cash.nextMilestone;
      const pct = next ? Math.max(0, Math.min(100, ((life - prev) / (next - prev)) * 100)) : 100;
      const head = next
        ? '<div class="ms-head"><span>' + (prev ? "Milestone reached: " + money(prev) : "No milestone yet") + '</span><span>Next: ' + money(next) + '</span></div>'
        : '<div class="ms-head"><span>Top milestone reached: ' + money(prev) + '</span></div>';
      $("cashMilestone").innerHTML = '<div class="milestone">' + head +
        '<div class="ms-bar" role="progressbar" aria-label="Progress to next milestone" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + Math.round(pct) + '"><i style="width:' + pct.toFixed(1) + '%"></i></div>' +
        '<div class="ms-foot">' + (next ? money(life) + " all time · " + money(Math.max(0, next - life)) + " to go · " + Math.round(pct) + "% of the way from " + money(prev) + " to " + money(next) : money(life) + " all time") +
        " · " + Math.round(cash.lifetimeMinutes) + " counted minutes, including " + cash.blockedCount + " blocked visits. Weeks start Monday.</div></div>";
    }
    $("auditEnabled").checked = s.audit.enabled;
    const body = $("auditBody");
    if (!s.audit.enabled) { body.innerHTML = '<p class="small muted">The usage summary is off, so it is not adding site or hourly totals. Blocked-screen time is still counted for the cash stack. If the daily time limit is on, it still counts distraction time for that limit.</p>'; return; }
    const u = state.usageSummary;
    if (!u || !u.top.length) { body.innerHTML = '<p class="small muted">No usage counted yet this week.</p>'; return; }
    const name = (id) => (R.DISTRACTIONS[id] && R.DISTRACTIONS[id].label) || (R.SITES[id] && R.SITES[id].label) || id;
    const chartHours = u.peakIsDistractionOnly && Array.isArray(u.distractionHours) ? u.distractionHours : u.hours;
    const max = Math.max(...chartHours, 1);
    let html = '<ul class="small">' + u.top.slice(0, 5).map((t) => '<li>' + name(t.id) + ': ' + Math.round(t.seconds / 60) + ' min this week</li>').join("") + '</ul>';
    html += '<div class="bars" aria-label="Time by hour">' + chartHours.map((h) => '<i style="height:' + Math.round((h / max) * 100) + '%"></i>').join("") + '</div>';
    if (u.peakHour !== null) html += '<p class="small muted">Peak distraction hour this week: ' + String(u.peakHour).padStart(2, "0") + ':00.</p>';
    const recItems = auditRecommendations(u, s);
    if (recItems.length) {
      html += '<p class="small">Suggested: ' + recItems.map((i) => i.text).join(" ") + '</p><button class="btn small" id="applyRec">Review suggestion</button>';
    }
    body.innerHTML = html;
    const btn = $("applyRec");
    if (btn) btn.addEventListener("click", () => showProposal(recItems, "Suggested from your usage summary"));
  }

  // Suggestions from the local usage summary. Nothing is applied until confirmed.
  function auditRecommendations(u, s) {
    const items = [];
    const name = (id) => (R.DISTRACTIONS[id] && R.DISTRACTIONS[id].label) || (R.SITES[id] && R.SITES[id].label) || id;
    const mins = (sec) => Math.round(sec / 60);
    const cats = u.top.filter((t) => R.DISTRACTION_IDS.includes(t.id) && !s.distractions[t.id] && t.seconds >= 60).slice(0, 3);
    for (const t of cats) items.push({ text: "Pause " + name(t.id) + " in Posting and Business mode.", why: name(t.id) + " had about " + mins(t.seconds) + " minutes of visible time this week and is not paused yet. Chrome will ask for permission for this category.", apply: { distractions: { [t.id]: true } }, permission: t.id });
    const mains = u.top.filter((t) => R.SITE_IDS.includes(t.id) && t.seconds >= 60);
    const offSites = mains.filter((t) => s.sites[t.id] === false);
    for (const t of offSites.slice(0, 2)) items.push({ text: "Block " + name(t.id) + " feeds again.", why: name(t.id) + " had about " + mins(t.seconds) + " minutes of visible time this week, and its site switch is off.", apply: { sites: { [t.id]: true } } });
    if (mains.length && s.mode === "off" && !s.schedule.enabled) {
      items.push({ text: "Switch to Posting mode.", why: "Mode is Off, and " + listNames(mains.slice(0, 3).map((t) => name(t.id))) + " had visible time this week. Posting mode blocks feeds and keeps Studio and upload pages open.", apply: { mode: "posting" } });
    }
    if (u.peakHour !== null && u.peakHour !== undefined && (mains.length || cats.length || u.top.length)) {
      const start = String(u.peakHour).padStart(2, "0") + ":00";
      const end = String((u.peakHour + 2) % 24).padStart(2, "0") + ":00";
      const already = s.schedule.enabled && s.schedule.start === start && s.schedule.end === end;
      if (!already) items.push({ text: "Schedule Posting mode " + start + " to " + end + " every day.", why: "Your peak distraction hour this week is " + start + (u.peakIsDistractionOnly ? ", counting distraction pages and not creator pages" : "") + ". Posting mode during those two hours blocks feeds while Studio and upload pages stay open." + (s.schedule.enabled ? " This replaces your current schedule." : ""), apply: { schedule: { enabled: true, start, end, days: [0, 1, 2, 3, 4, 5, 6], mode: "posting" } } });
    }
    return items.slice(0, 5);
  }

  // Local parser: plain words -> proposed changes. No network. Nothing is applied here.
  function hasWord(t, w) {
    const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|[^a-z0-9])" + esc + "($|[^a-z0-9])").test(t);
  }
  function listNames(names) {
    if (names.length <= 1) return names.join("");
    return names.slice(0, -1).join(", ") + " and " + names[names.length - 1];
  }
  function fmtHour(h) { return String(((h % 24) + 24) % 24).padStart(2, "0") + ":00"; }

  function parseChat(text) {
    const t = " " + String(text || "").toLowerCase().replace(/[’']/g, "") + " ";
    const out = [];
    const struggle = /\b(wast\w*|distract\w*|scroll\w*|lose track|losing track|cant stop|cannot stop|keep (going|opening|checking|watching)|too much time|spend\w* too|procrastinat\w*|addicted|hooked|sucked in|stuck on|binge\w*|rabbit hole|tempt\w*)\b/.test(t);
    const wantsUnblock = /\b(unblock|allow|stop blocking|dont block|do not block)\b/.test(t);
    const wantsBlock = struggle || /\b(block|pause|stop|avoid|quit|limit|ban|cut down|reduce)\b/.test(t);
    const alias = {
      reddit: ["reddit"], discord: ["discord"], snapchat: ["snapchat", "snap"],
      news: ["news"], sports: ["sports", "espn"], shopping: ["shopping", "amazon", "ebay"],
      streaming: ["netflix", "hulu", "movies", "streaming", "disney"], games: ["games", "gaming", "roblox", "steam"],
    };
    const socials = { youtube: ["youtube", "shorts", "yt"], twitch: ["twitch"], tiktok: ["tiktok", "tik tok"], instagram: ["instagram", "insta", "reels", "ig"], x: ["x", "twitter"], facebook: ["facebook", "fb"] };
    const hitCats = [];
    for (const [id, words] of Object.entries(alias)) if (words.some((w) => hasWord(t, w))) hitCats.push(id);
    const hitSites = [];
    for (const [id, words] of Object.entries(socials)) if (words.some((w) => hasWord(t, w))) hitSites.push(id);

    for (const id of hitCats) {
      const label = R.DISTRACTIONS[id].label;
      if (wantsUnblock) out.push({ text: "Stop pausing " + label + ".", why: "You asked to allow " + label + " again.", apply: { distractions: { [id]: false } }, disable: id });
      else out.push({ text: "Pause " + label + " in Posting and Business mode.", why: "You mentioned " + label + " as something that pulls you away. Pausing it covers those sites while you work. Chrome will ask for permission for this category.", apply: { distractions: { [id]: true } }, permission: id });
    }
    for (const id of hitSites) {
      const label = R.SITES[id].label;
      if (wantsUnblock) out.push({ text: "Leave " + label + " unblocked.", why: "You asked to allow " + label + ".", apply: { sites: { [id]: false } } });
      else if (wantsBlock) out.push({ text: "Block " + label + " feeds again.", why: "You mentioned " + label + (struggle ? " as a place where you lose time" : "") + ". Turning its switch on keeps feeds blocked in Posting mode while Studio and upload pages stay open.", apply: { sites: { [id]: true } } });
    }

    // Time of day -> schedule window.
    let window = null;
    const range = t.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:to|-|until)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
    if (range && /\b(schedule|from|between|during|business|work)\b/.test(t)) {
      const conv = (h, m, ap) => { h = Number(h); if (ap === "pm" && h < 12) h += 12; if (ap === "am" && h === 12) h = 0; return String(h).padStart(2, "0") + ":" + (m || "00"); };
      const start = conv(range[1], range[2], range[3]);
      let end = conv(range[4], range[5], range[6]);
      if (!range[6] && !range[3] && Number(range[4]) < 12 && end <= start) end = String(Number(range[4]) + 12).padStart(2, "0") + ":" + (range[5] || "00");
      window = { start, end, why: "You named " + start + " to " + end + "." };
    } else if (/\b(night|nights|late|evening|evenings|bedtime|before bed)\b/.test(t)) {
      window = { start: "20:00", end: "00:00", why: "You said this happens at night, so the block covers 20:00 to midnight." };
    } else if (/\b(morning|mornings)\b/.test(t)) {
      window = { start: "06:00", end: "12:00", why: "You said this happens in the morning, so the block covers 06:00 to 12:00." };
    } else if (/\b(afternoon|afternoons)\b/.test(t)) {
      window = { start: "12:00", end: "17:00", why: "You said this happens in the afternoon, so the block covers 12:00 to 17:00." };
    }

    const modeWord = /\bbusiness mode\b/.test(t) ? "business" : /\bposting mode\b/.test(t) ? "posting" : null;
    if (window) {
      const days = /\bweekend/.test(t) ? [0, 6] : /\bevery day|daily|every night\b/.test(t) ? [0, 1, 2, 3, 4, 5, 6] : /\bnight|evening|late\b/.test(t) && !range ? [0, 1, 2, 3, 4, 5, 6] : [1, 2, 3, 4, 5];
      const mode = modeWord || (hitSites.length && !hitCats.length ? "posting" : "business");
      const dayText = days.length === 5 ? " on weekdays" : days.length === 2 ? " on weekends" : " every day";
      const names = hitSites.concat(hitCats.map((id) => R.DISTRACTIONS[id].label)).map((x) => (R.SITES[x] ? R.SITES[x].label : x));
      out.push({ text: "Schedule " + (mode === "business" ? "Business" : "Posting") + " mode " + window.start + " to " + window.end + dayText + ".", why: window.why + (names.length ? " During that window, " + listNames(names) + " " + (names.length === 1 ? "is" : "are") + (mode === "posting" ? " blocked on feeds" : " blocked") + "." : "") + (mode === "posting" ? " Posting mode keeps Studio and upload pages open." : " Business mode blocks the five main sites completely."), apply: { schedule: { enabled: true, start: window.start, end: window.end, days, mode } } });
    } else if (modeWord === "business") {
      out.push({ text: "Switch to Business mode.", why: "You asked for Business mode, which blocks YouTube, Twitch, TikTok, Instagram, X, and Facebook completely (Facebook keeps Meta Ads, and Marketplace or Messenger if turned on, open).", apply: { mode: "business" } });
    } else if (modeWord === "posting") {
      out.push({ text: "Switch to Posting mode.", why: "You asked for Posting mode, which blocks feeds but leaves Studio and upload pages open.", apply: { mode: "posting" } });
    } else if (struggle && hitSites.length && state && state.settings.mode === "off") {
      out.push({ text: "Switch to Posting mode.", why: "Blocking is currently Off, so feeds on " + listNames(hitSites.map((id) => R.SITES[id].label)) + " are open. Posting mode blocks those feeds and keeps creator pages open.", apply: { mode: "posting" } });
    }

    const cap = t.match(/(\d{1,3})\s*(?:min|minute)/);
    if (cap && /\b(cap|limit)\b/.test(t)) out.push({ text: "Set a daily limit of " + cap[1] + " minutes per distraction category.", why: "You asked for a limit. After " + cap[1] + " minutes of visible time in a day, that category pauses until tomorrow. Time is counted only on this computer.", apply: { dailyCap: { enabled: true, minutes: Number(cap[1]) } } });
    else if (struggle && hitCats.length && !wantsUnblock && !(state && state.settings.dailyCap.enabled)) {
      out.push({ text: "Set a daily limit of 30 minutes per distraction category.", why: "A daily limit gives those categories some time, then pauses them for the rest of the day. You can change the minutes later.", apply: { dailyCap: { enabled: true, minutes: 30 } } });
    }
    if (/\block/.test(t) && /\bsession/.test(t)) out.push({ text: "Lock focus sessions.", why: "A locked session cannot be ended early or weakened until it finishes.", apply: { lockSessions: true } });
    if (/\bstream/.test(t) && /\bhide|companion\b/.test(t)) out.push({ text: "Hide the companion while streaming.", why: "This keeps the corner animation off screen while you stream or record.", apply: { hideWhileStreaming: true } });
    return out;
  }

  let pendingProposal = [];
  function proposeFromChat() {
    const text = $("chatInput").value.trim();
    if (!text) return;
    const items = parseChat(text);
    if (!items.length) {
      $("chatProposal").hidden = false;
      $("chatProposal").innerHTML = '<p class="small">Mo Time did not find a change in that. Try naming a site, a mode, a schedule like "9 to 5", or a limit like "cap 30 minutes".</p>';
      return;
    }
    showProposal(items, "Mo Time suggests");
  }

  function showProposal(items, title) {
    pendingProposal = items;
    const box = $("chatProposal");
    box.hidden = false;
    box.innerHTML = '<b class="small">' + title + '</b><ul>' + items.map((i) => '<li>' + i.text + (i.why ? '<div class="small muted why">' + i.why + '</div>' : '') + '</li>').join("") + '</ul>' +
      '<div class="chat-row"><button class="btn small" id="applyProposal">Apply</button><button class="btn ghost small" id="cancelProposal">Cancel</button></div>';
    $("cancelProposal").addEventListener("click", () => { pendingProposal = []; box.hidden = true; });
    $("applyProposal").addEventListener("click", async () => {
      // Permissions are requested from this click, before anything is applied.
      const need = pendingProposal.filter((i) => i.permission).map((i) => i.permission);
      const grantedIds = [];
      for (const id of need) {
        let ok = false;
        try { ok = await chrome.permissions.request({ origins: R.distractionOrigins(id) }); } catch (e) { ok = false; }
        if (ok) grantedIds.push(id);
      }
      for (const item of pendingProposal) {
        if (item.permission && !grantedIds.includes(item.permission)) continue;
        if (item.disable) { await send({ type: "disableDistraction", id: item.disable }); continue; }
        await update(item.apply);
      }
      const skipped = need.filter((id) => !grantedIds.includes(id));
      notice(skipped.length ? "Applied. Skipped " + skipped.map((id) => R.DISTRACTIONS[id].label).join(", ") + " because permission was not granted." : "Applied.");
      pendingProposal = [];
      box.hidden = true;
      const res = await send({ type: "getState" });
      if (res.ok) state = res.state;
      render();
    });
  }

})();
