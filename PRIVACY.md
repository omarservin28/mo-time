# Privacy

Mo Time is local only. This page describes what it stores and why.

## Summary

- **No account.** Mo Time never asks you to sign in.
- **No network.** Mo Time makes no network requests. It has no server, no analytics, and no tracking.
- **No selling or sharing.** Nothing is sent anywhere, so nothing can be sold or shared.

## What Mo Time stores

Everything is stored in your browser with `chrome.storage.local`, on your computer:

- Your settings: mode, site switches, Facebook options, schedule, focus session length, lock, appearance, and floating object choice and position.
- Focus sessions, the daily streak, and game coins (points inside Mo Time, not real money).
- Cash stack totals: finished focus-session minutes, plus the total seconds and number of times a blocked screen was shown. It does not store which pages were blocked.
- Check-in answers, stored as site names only: sites you marked "No, it's work" for today, sites on your "Always allow" list, and snoozed sites.

## Optional time counting

- The **local usage summary** is off by default. When it is on, Mo Time counts visible time per site category and per hour, as totals only, to show where time goes. You can export it as a JSON file or delete it in Settings.
- The **daily time limit** is off by default. When it is on, Mo Time counts visible time per distraction category on this computer.

Mo Time does not read your browser history or cookies, and it does not keep a list of the pages you visit.

## Permissions

- **Access to all websites** is used mainly to draw the floating object over webpages and to run the "Getting distracted?" check-in. It also lets Mo Time pause the supported sites and any distraction categories you turn on. The floating object and the check-in can each be turned off.
- **storage**, **alarms**, and **scripting** save settings, end sessions on time, and add the floating object to tabs that are already open.

## Removing your data

Uninstalling Mo Time from the browser's extensions page removes its stored data. The usage summary also has a **Delete usage data** button.
