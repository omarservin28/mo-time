// Mo Time v2.1.1 explainer, shown once per install or update. The floating
// object is on by default; this page explains the all-websites access and
// offers a one-click off switch. Nothing is requested here.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  try { $("art").innerHTML = MoTimeArt.companionSVG("vault", 0, { today: 10, goal: 25 }); } catch (e) {}

  function send(msg) {
    return new Promise((resolve) => {
      try { chrome.runtime.sendMessage(msg, (r) => { void chrome.runtime.lastError; resolve(r); }); } catch (e) { resolve(null); }
    });
  }

  async function sync() {
    const res = await send({ type: "getState" });
    const on = !(res && res.ok && res.state.settings.floaterEnabled === false);
    $("turnOff").textContent = on ? "Turn the floating object off" : "Turn the floating object back on";
    $("turnOff").dataset.on = on ? "1" : "0";
    return on;
  }
  sync();

  $("turnOff").addEventListener("click", async () => {
    const on = $("turnOff").dataset.on !== "0";
    await send({ type: "updateSettings", patch: { floaterEnabled: !on } });
    const now = await sync();
    $("status").textContent = now
      ? "On. The floating object shows on webpages again."
      : "Off. Blocking keeps working. Turn it back on anytime from the Mo Time icon in the toolbar.";
  });

  $("later").addEventListener("click", () => { window.close(); });
})();
