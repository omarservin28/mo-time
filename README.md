<p align="center">
  <img src="docs/screenshots/logo.png" alt="Mo Time logo: a rising green-to-gold arrow inside a clock ring" width="128">
</p>

<h1 align="center">Mo Time</h1>

<p align="center"><b>Post without scrolling.</b> A free browser extension that blocks feeds, Shorts, and Reels on YouTube, Twitch, TikTok, Instagram, X, and Facebook while keeping Studio, dashboards, uploads, and posting open.</p>

<p align="center">Free · Open source (MIT) · No account · No network · Your data stays on your computer</p>

Mo Time is a Manifest V3 extension for Chrome, Brave, and Edge on the computer. It is made for creators who have to open social sites to post, upload, or check their dashboard, and don't want the feed to pull them in. Version in this repo: **2.1.3**.

## Screenshots

All screenshots were taken on local test pages that imitate each site. They are not captures of the live sites.

| Feeds paused in Posting mode | Post on Facebook without the feed |
|---|---|
| ![Instagram feed paused in Posting mode, with a note to post from the Instagram phone app](docs/screenshots/instagram-feed-paused.png) | ![Facebook Create post dialog open while the feed behind it stays hidden](docs/screenshots/facebook-composer-allowed.png) |

| Facebook feed paused | Twitch feed paused |
|---|---|
| ![Facebook feed paused with a button to create a post in Meta Business Suite](docs/screenshots/facebook-feed-paused.png) | ![Twitch feed paused with a button to open Twitch Dashboard](docs/screenshots/twitch-paused.png) |

| Toolbar popup: modes, sites, Facebook options, check-in | Floating objects |
|---|---|
| ![Mo Time toolbar popup in light mode with Posting mode, site switches, Facebook options, and the distraction check-in](docs/screenshots/popup-facebook-options.png) | ![The eight floating objects in light and dark mode: cash stack, plant, pet, city, campfire, rocket, pixel art, character](docs/screenshots/floating-objects.png) |

| "Getting distracted?" check-in | Video paused when a page is blocked |
|---|---|
| ![Centered Getting distracted? check-in card with Yes, block it, No, it's work, and Remind me later](docs/screenshots/checkin-prompt.png) | ![Blocked page that had a playing video, now paused behind the Mo Time screen](docs/screenshots/video-paused-blocked.png) |

## Features

**Three modes**
- **Posting mode** keeps Studio, dashboards, uploads, and posting open, and pauses feeds, Shorts, Reels, watch pages, and similar pages:
  - YouTube: YouTube Studio and upload stay open.
  - Twitch: the dashboard (stream manager, clips, analytics) stays open.
  - TikTok: TikTok Studio, upload, and creator pages stay open.
  - Instagram: login and account pages stay open. Instagram posting is meant for the Instagram phone app, and the paused screen says so.
  - X: the post composer and analytics stay open. When the composer opens over the home feed, the feed behind it is hidden.
  - Facebook: posting, Meta Business Suite, and Page tools stay open. When the "Create post" dialog opens over the feed, the feed behind it stays hidden.
- **Business mode** blocks those sites completely, including Studio and dashboards. On Facebook, Meta Ads, Marketplace, and Messenger can still be opened with their own options.
- **Off** blocks nothing.

**Facebook options** (for people who use Facebook for work)
- **Meta Ads**: on by default, because running ads is work. Turn it off to block Ads too.
- **Marketplace (for resellers)**: off by default. **Selling only** opens your listings, creating a listing, and Marketplace insights. **Full Marketplace** also lets you browse.
- **Messenger (for business chats)**: off by default. Opens Facebook messages and messenger.com.

**Focus tools**
- **Eight optional distraction categories**, off by default: Reddit, Discord web, Snapchat web, News, Sports, Shopping, Streaming and movies, and Games.
- **Schedule** with days, start and end time, and the mode to use. Overnight windows work, for example 22:00 to 02:00.
- **Focus sessions** of 15, 25, 45, 60, or 90 minutes, with an optional **lock** that stops you from ending a session early or weakening blocking while it runs.
- **Daily streak** on the extension icon. A day counts when you finish at least one focus session.
- **"Getting distracted?" check-in**: after a few minutes on a site Mo Time knows is distracting, and only when that site isn't blocked, a prompt asks if you're getting distracted. **Yes, block it** pauses that site for the rest of the focus session, or for 30 minutes. **No, it's work** stops asking about that site for today, and **Always allow** remembers it. **Remind me later** asks again later. It is on by default, waits 5 minutes by default (1 to 30 minutes), and can be turned off. In 2.1.3 the prompt is a larger card in the middle of the screen.

**Floating object**
- A small object floats over webpages and grows as you focus. It can be dragged to any corner or edge.
- Eight objects: **cash stack**, plant, pet, city, campfire, rocket, pixel art, and character. New installs start with the plant; any object can be picked.
- The cash stack turns counted focus minutes into an estimate using an hourly value you set (default $25). Settings shows Today, This week, and All time, plus milestones. It is an estimate, not real money.
- The floating object can be turned off from the toolbar popup. Blocking keeps working without it.

**Insights and coach**
- **Local usage summary** (off by default): counts visible time per site category and per hour on this computer, shows the top categories and peak hour, and can export or delete that data.
- **Ask Mo Time**: a local chat coach. Type where you get distracted and it proposes rules such as blocks, modes, schedules, or limits. Nothing changes until you click Apply.

**Look and privacy**
- Light, dark, or system appearance.
- Everything stays on your computer. No account, no analytics, no network requests.

## Install

The Chrome Web Store listing is **coming soon**. Until then, install from a release zip:

### Chrome
1. Download `mo-time-vX.Y.Z.zip` from the [Releases](../../releases) page and unzip it. You get a folder named `mo-time`.
2. Open `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `mo-time` folder, the one that contains `manifest.json`.
5. Pin Mo Time from the puzzle icon in the toolbar.

### Brave
1. Download and unzip the release zip as above.
2. Open `brave://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and choose the `mo-time` folder.
5. Pin Mo Time from the extensions icon in the toolbar.

### Edge
Open `edge://extensions`, turn on **Developer mode**, click **Load unpacked**, and choose the `mo-time` folder.

Chrome may show a notice about Developer mode extensions. That is normal for extensions installed from a zip instead of the Web Store. Keep the `mo-time` folder where it is after loading; the browser reads the extension from that folder.

**Update:** replace the files in the `mo-time` folder with the new ones, then click **Reload** on Mo Time in the extensions page and refresh open tabs. Your settings and progress stay.

**Build the zip yourself:** `python3 scripts/build-release.py` writes `dist/mo-time-v<version>.zip`.

## Permissions

| Permission | Why Mo Time asks for it |
|---|---|
| Access to all websites (`http://*/*`, `https://*/*`) | Mainly for the floating object, which is drawn over webpages, and for the "Getting distracted?" check-in, which runs on websites. The same access lets Mo Time pause the supported sites and any distraction categories you turn on. Mo Time does not read or record the pages you visit. |
| `storage` | Saves your settings, sessions, streak, and totals in this browser only. |
| `alarms` | Ends focus sessions and schedule windows on time. |
| `scripting` | Adds the floating object to tabs that are already open when Mo Time is installed or updated. |

**Turning off all-sites access:** you can turn the floating object off with one switch at the top of the toolbar popup, and turn the check-in off under "Distraction check-in". Blocking on the supported sites keeps working. Chrome and Brave also let you limit an extension's site access from the extension's details page, but if access to the supported sites is removed, blocking there stops working.

## Privacy

- No account, no sign-in, no analytics, no network requests.
- Settings, sessions, streak, and progress are stored only in your browser (`chrome.storage.local`).
- Mo Time does not keep a browsing history. The usage summary is off by default and, when on, stores local totals only.
- See [PRIVACY.md](PRIVACY.md).

## FAQ

**Is Mo Time free?**
Yes. It is free and open source under the MIT license.

**Does it block phone apps?**
No. Mo Time only works in the desktop browser. It cannot block apps on a phone.

**How does blocking work?**
Mo Time covers the page with a paused screen. In 2.1.3, videos and audio on a blocked page are paused and muted and kept paused if the player tries to start again, including players inside open shadow roots and same-origin embedded frames, and a fullscreen video is exited so it can't cover the paused screen.

**Can I still post?**
Yes. In Posting mode, Studio, dashboards, uploads, and posting pages stay open. For Instagram, post from the Instagram phone app.

**I sell on Facebook Marketplace or use Messenger for business. Can I keep those open?**
Yes. Turn on Marketplace (Selling only or Full Marketplace) and Messenger in the toolbar popup or Settings.

**Does Mo Time send my data anywhere?**
No. There is no server and no account.

**Why does it ask for access to all websites?**
Mainly so the floating object and the check-in can appear on webpages. See [Permissions](#permissions).

**The site changed and a page is blocked or open by mistake.**
Social sites change their layouts and addresses often. Please open an issue with the address of the page and the mode you were in.

**Is it on the Chrome Web Store?**
Coming soon. For now, install from the release zip.

## Roadmap (plans, not promises)

These are ideas being considered. None has a date.
- Checks on the live, logged-in sites, and rule updates when sites change their layouts.
- A Chrome Web Store listing for one-click install.
- An iPhone version for Safari, through the App Store.
- More sites per distraction category, and custom site lists.
- More phrases for the Ask Mo Time coach.

## Development

```
node --test tests/*.test.js          # unit tests
python3 scripts/build-release.py     # release zip in dist/
```

Browser tests in `tests/*.browser.test.mjs` need Chrome with remote debugging and the social sites mapped to a local mock server. See the comments at the top of `tests/browser.test.mjs`.

| Path | What it is |
|---|---|
| `extension/` | The extension. Load this folder unpacked. |
| `tests/` | Unit and browser tests. |
| `scripts/build-release.py` | Builds the release zip. |
| `docs/screenshots/` | Logo and screenshots. |

See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md).

## Limitations

- Browser only, on the computer. Phone apps are not blocked.
- Blocking covers the page; the page still loads underneath.
- Tested on local test pages in Chrome on Linux. Live sites can change their layouts, so a page could be classified wrong until the rules are updated.
- Browsers don't let extensions draw on their own settings pages, the Chrome Web Store, or PDF pages.

## License

[MIT](LICENSE) © 2026 Mo Time contributors.
