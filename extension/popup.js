// Mo Time popup
(function () {
  "use strict";
  const R = globalThis.MoTimeRules;
  const A = globalThis.MoTimeArt;
  const $ = (id) => document.getElementById(id);
  let state = null;
  let selectedMinutes = 25;
  let noticeTimer = null;

  function send(msg) {
    return new Promise((resolve) => {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) return resolve({ ok: false, error: chrome.runtime.lastError.message });
        resolve(res || { ok: false, error: "No response" });
      });
    });
  }

  function applyAppearance(a) {
    if (a === "light" || a === "dark") document.documentElement.setAttribute("data-appearance", a);
    else document.documentElement.removeAttribute("data-appearance");
  }

  function notice(text, isError) {
    const n = $("notice");
    n.textContent = text || "";
    n.classList.toggle("error", !!isError);
    clearTimeout(noticeTimer);
    if (text) noticeTimer = setTimeout(() => { n.textContent = ""; }, 4000);
  }

  function fmt(ms) {
    const s = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  }

  const MODE_DESC = {
    off: "Nothing is blocked.",
    posting: "Feeds, Shorts, and Reels are blocked. Studio, dashboards, uploads, and login stay open. Instagram: post from the phone app. Facebook: posting, Business Suite, and Meta Ads stay open.",
    business: "YouTube, Twitch, TikTok, Instagram, X, and Facebook are fully blocked during work. Facebook: Meta Ads, and Marketplace or Messenger if turned on, stay open.",
  };

  function renderFloaterToggle() {
    const ft = $("floaterEnabled");
    if (!ft || !state) return;
    ft.checked = state.settings.floaterEnabled !== false;
    ft.onchange = async () => {
      const res = await send({ type: "updateSettings", patch: { floaterEnabled: ft.checked } });
      if (res && res.ok) { state = res.state; render(); }
    };
  }



  // ---- v2.1.1 floating object options in the popup ------------------------
  let foBuilt = false;
  function buildFloatOptions() {
    if (foBuilt) return;
    foBuilt = true;
    const t = $("foThemes");
    for (const th of R.THEMES) {
      const b = document.createElement("button");
      b.className = "theme";
      b.dataset.theme = th.id;
      b.setAttribute("role", "radio");
      b.innerHTML = '<span class="t-art">' + A.companionSVG(th.id, 0.6, th.id === "vault" ? { today: 10, goal: 25 } : {}) + '</span><span class="t-name">' + th.label + "</span>";
      b.addEventListener("click", () => updateFloat({ theme: th.id }));
      t.appendChild(b);
    }
    document.querySelectorAll("#foDisplay button").forEach((b) => b.addEventListener("click", () => updateFloat({ widgetDisplay: b.dataset.display })));
    document.querySelectorAll("#foPos button").forEach((b) => b.addEventListener("click", async () => {
      await send({ type: "setWidgetPos", pos: { anchor: b.dataset.anchor } });
      const g = await send({ type: "getState" });
      if (g && g.ok) state = g.state;
      render();
    }));
    $("foAllSettings").addEventListener("click", () => chrome.runtime.openOptionsPage());
  }
  async function updateFloat(patch) {
    const res = await send({ type: "updateSettings", patch });
    if (res && res.ok) { state = res.state; render(); }
  }
  function renderFloatOptions() {
    if (!state || !$("foDisplay")) return;
    buildFloatOptions();
    const s = state.settings;
    const cash = (s.theme || "plant") === "vault";
    document.querySelectorAll("#foDisplay button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.display === s.widgetDisplay));
      if (b.dataset.display === "number") b.textContent = cash ? "Money" : "Minutes";
      if (b.dataset.display === "both") b.textContent = cash ? "Both" : "Both";
    });
    document.querySelectorAll("#foThemes .theme").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.theme === s.theme)));
    const anchor = state.widgetPos && state.widgetPos.anchor;
    document.querySelectorAll("#foPos button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.anchor === anchor)));
  }

  // ---- v2.1.2 sites, Facebook options, and check-in in the dropdown --------
  let siteBuilt = false;
  function siteRow(label, attr, sub) {
    return '<div class="site-row' + (sub ? " sub" : "") + '"><div class="label">' + label + '</div>' +
      '<label class="switch"><input type="checkbox" ' + attr + ' aria-label="' + label.replace(/<[^>]+>/g, "") + '"><span></span></label></div>';
  }
  function buildSiteOptions() {
    if (siteBuilt || !$("siteSwitches")) return;
    siteBuilt = true;
    $("siteSwitches").innerHTML = R.SITE_IDS.map((id) => siteRow(R.SITES[id].label, 'data-site="' + id + '"')).join("");
    $("fbOpts").innerHTML =
      siteRow("Meta Ads", 'data-fb="ads"') +
      siteRow("Marketplace (for resellers)", 'data-fb="marketplace"') +
      '<div class="scope-seg" id="fbScope" role="group" aria-label="Marketplace access">' +
      '<button data-scope="selling">Selling only</button><button data-scope="full">Full Marketplace</button></div>' +
      siteRow("Messenger (for business chats)", 'data-fb="messenger"');
    $("checkinMinutes").innerHTML = R.CHECKIN_INTERVALS.map((m) => '<button data-min="' + m + '">' + m + " min</button>").join("");
    $("siteSwitches").addEventListener("change", (e) => {
      const id = e.target && e.target.dataset.site;
      if (id) updateFloat({ sites: { [id]: e.target.checked } });
    });
    $("fbOpts").addEventListener("change", (e) => {
      const k = e.target && e.target.dataset.fb;
      if (k) updateFloat({ facebook: { [k]: e.target.checked } });
    });
    $("fbScope").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-scope]");
      if (b && !b.disabled) updateFloat({ facebook: { marketplaceScope: b.dataset.scope } });
    });
    $("checkinEnabled").addEventListener("change", (e) => updateFloat({ checkin: { enabled: e.target.checked } }));
    $("checkinMinutes").addEventListener("click", (e) => {
      const b = e.target.closest("button[data-min]");
      if (b) updateFloat({ checkin: { minutes: Number(b.dataset.min) } });
    });
  }
  function renderSiteOptions() {
    if (!state || !$("siteSwitches")) return;
    buildSiteOptions();
    const s = state.settings;
    const locked = R.sessionRunning(state.session, Date.now()) && state.session.locked;
    document.querySelectorAll("#siteSwitches input[data-site]").forEach((inp) => {
      const id = inp.dataset.site;
      inp.checked = s.sites[id] !== false;
      inp.disabled = locked && s.sites[id] !== false;
    });
    document.querySelectorAll("#fbOpts input[data-fb]").forEach((inp) => {
      const k = inp.dataset.fb;
      inp.checked = s.facebook[k] === true;
      inp.disabled = s.sites.facebook === false || (locked && s.facebook[k] !== true);
    });
    document.querySelectorAll("#fbScope button").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.scope === s.facebook.marketplaceScope));
      b.disabled = !s.facebook.marketplace || s.sites.facebook === false || (locked && b.dataset.scope === "full" && s.facebook.marketplaceScope !== "full");
    });
    $("checkinEnabled").checked = s.checkin.enabled !== false;
    document.querySelectorAll("#checkinMinutes button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.min) === s.checkin.minutes)));
  }

  function render() {
    renderFloaterToggle();
    renderFloatOptions();
    renderSiteOptions();
    if (!state) return;
    const s = state.settings;
    applyAppearance(s.appearance);
    const now = Date.now();
    const running = R.sessionRunning(state.session, now);
    const locked = running && state.session.locked;
    const eff = R.effectiveMode(s, state.session, new Date(now));

    // Mode
    document.querySelectorAll("#modeSeg button").forEach((b) => {
      const m = b.dataset.mode;
      b.setAttribute("aria-pressed", String(s.mode === m));
      const rank = { off: 0, posting: 1, business: 2 };
      b.disabled = locked && rank[m] < rank[state.session.mode];
    });
    $("modeDesc").textContent = MODE_DESC[eff.mode];
    $("modeSource").textContent = eff.source === "schedule" ? "Schedule active: " + eff.mode : eff.source === "session" ? "Locked by session" : "";

    // Streak
    $("streak").textContent = state.streak > 0 ? "◆ " + state.streak + "-day streak" : "";

    // Coins
    $("coins").textContent = state.stats.coins > 0 ? state.stats.coins + " game coins" : "";
    const cashEl = $("cashLine");
    if (cashEl && state.cash) {
      const c = state.cash;
      const f = (v) => "$" + (Math.round((Number(v) || 0) * 100) / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      cashEl.hidden = false;
      cashEl.textContent = "Cash stack estimate · today " + f(c.todayValue) + " · week " + f(c.weekValue) + (c.nextMilestone ? " · next milestone " + f(c.nextMilestone) : "");
      cashEl.title = "Estimate: counted minutes ÷ 60 × $" + c.hourlyValue + "/hour. Change the hourly value in settings.";
    }

    // Durations
    const d = $("durations");
    if (!d.childElementCount) {
      R.DURATIONS.forEach((m) => {
        const b = document.createElement("button");
        b.className = "chip";
        b.dataset.min = String(m);
        b.textContent = m + "m";
        b.setAttribute("aria-pressed", "false");
        b.addEventListener("click", async () => {
          selectedMinutes = m;
          const res = await send({ type: "updateSettings", patch: { sessionMinutes: m } });
          if (res.ok) state = res.state;
          render();
        });
        d.appendChild(b);
      });
    }
    d.querySelectorAll(".chip").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.min) === selectedMinutes)));
    d.hidden = running;

    // Focus
    const theme = running ? (state.session.theme || s.theme) : s.theme;
    if (running) {
      const p = R.sessionProgress(state.session, now);
      $("focusArt").innerHTML = A.companionSVG(theme, p, theme === "vault" && state.cash ? { value: state.cash.lifetimeValue } : { tier: state.vaultTier });
      $("focusTime").textContent = fmt(state.session.endsAt - now);
      $("focusStage").textContent = A.stageLabel(theme, p, state.vaultTier) + (locked ? " · Locked" : "");
      $("startBtn").hidden = true;
      $("endBtn").hidden = false;
      $("endBtn").disabled = locked;
      $("endBtn").textContent = locked ? "Locked until the end" : "End early";
    } else {
      $("focusArt").innerHTML = A.companionSVG(theme, 0.0, theme === "vault" && state.cash ? { value: state.cash.lifetimeValue } : { tier: state.vaultTier });
      $("focusTime").textContent = selectedMinutes + ":00";
      const lc = state.lastCompleted;
      $("focusStage").textContent = lc ? "Last session complete · +" + lc.coins + " game coins" : "Choose a length, then start.";
      $("startBtn").hidden = false;
      $("endBtn").hidden = true;
    }

    // Themes
    const t = $("themes");
    if (!t.childElementCount) {
      R.THEMES.forEach((th) => {
        const b = document.createElement("button");
        b.className = "theme";
        b.dataset.theme = th.id;
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", "false");
        b.setAttribute("aria-label", th.label);
        b.innerHTML = '<span class="t-art">' + A.companionSVG(th.id, 1, { tier: 2 }) + '</span><span class="t-name">' + th.label + "</span>";
        b.addEventListener("click", async () => {
          const res = await send({ type: "updateSettings", patch: { theme: th.id } });
          if (res.ok) { state = res.state; }
          else notice(res.error, true);
          render();
        });
        t.appendChild(b);
      });
    }
    t.querySelectorAll(".theme").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.theme === s.theme)));
  }

  document.querySelectorAll("#modeSeg button").forEach((b) => {
    b.addEventListener("click", async () => {
      const res = await send({ type: "updateSettings", patch: { mode: b.dataset.mode } });
      if (!res.ok) notice(res.error, true);
      if (res.state) state = res.state;
      render();
    });
  });

  $("startBtn").addEventListener("click", async () => {
    const res = await send({ type: "startSession", minutes: selectedMinutes });
    if (!res.ok) notice(res.error, true);
    if (res.state) state = res.state;
    render();
  });

  $("endBtn").addEventListener("click", async () => {
    const res = await send({ type: "endSessionEarly" });
    if (!res.ok) notice(res.error, true);
    else notice("Session ended early. No reward this time.");
    if (res.state) state = res.state;
    render();
  });

  $("openSettings").addEventListener("click", () => chrome.runtime.openOptionsPage());

  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (area !== "local") return;
    const res = await send({ type: "getState" });
    if (res.ok) { state = res.state; render(); }
  });

  (async function init() {
    const res = await send({ type: "getState" });
    if (res.ok) {
      state = res.state;
      selectedMinutes = state.settings.sessionMinutes;
    }
    render();
    setInterval(async () => {
      if (state && state.session && Date.now() >= state.session.endsAt) {
        const r2 = await send({ type: "getState" });
        if (r2.ok) state = r2.state;
      }
      render();
    }, 1000);
  })();
})();
