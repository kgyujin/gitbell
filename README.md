<div align="center">

<img src="docs/icon.png" alt="GitBell icon" width="96">

# GitBell

_Your GitHub activity, one click away in the Mac menu bar or the Windows and Linux system tray, with what's waiting on you at the top._

[![Release](https://img.shields.io/github/v/release/kgyujin/gitbell?logo=github)](https://github.com/kgyujin/gitbell/releases/latest)
[![macOS 13+](https://img.shields.io/badge/macOS-13%2B-black?logo=apple)](#macos)
[![Windows 10+](https://img.shields.io/badge/Windows-10%2B-0078D4?logo=windows)](#windows)
[![Linux](https://img.shields.io/badge/Linux-AppImage%20%C2%B7%20deb-FCC624?logo=linux&logoColor=black)](#linux)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

[Install](#install) · [Features](#features) · [Keyboard](#keyboard) · [How it checks GitHub](#how-it-checks-github) · [FAQ](#faq) · [한국어](README.ko.md)

<img src="docs/readme/hero-en.png" alt="GitBell in light and dark: Waiting on you pinned at the top, what's new since you last looked, then today's activity" width="820">

</div>

GitBell shows new **pull requests, reviews, comments, merges and commits** from every repository you can access, and notifies you when something happens. Nothing to set up on the repository side: no bots, no webhooks.

## See it in action

<table>
<tr>
<td align="center" width="50%"><b>Triage</b><br><img src="docs/readme/demo-triage-en.gif" alt="Waiting on you at the top, snoozing an item until tomorrow morning, opening the Later section, then moving with J and marking read with E" width="400"></td>
<td align="center" width="50%"><b>Find and focus</b><br><img src="docs/readme/demo-find-en.gif" alt="Searching type:review is:unread, saving it as a view, opening the view from its chip, then the Notifications, List and General settings tabs" width="400"></td>
</tr>
</table>

## Install

If you have Node.js, install with one command. It downloads the right installer for your system, installs it and starts GitBell, with no signing warning on first launch.

```bash
npx gitbell
```

Without Node.js, download the installer for your system from [Releases](https://github.com/kgyujin/gitbell/releases/latest) and run it.

| System | File |
| --- | --- |
| macOS 13 or later (Apple silicon and Intel) | `.dmg` |
| Windows 10 or later | `.exe` |
| Linux | `.AppImage` or `.deb` |

> [!IMPORTANT]
> The installers aren't code-signed, so when you download one in a browser your system warns you the first time you open GitBell. Allow it once as shown below and it opens normally after that.

### macOS

Open the `.dmg`, drag GitBell into **Applications**, and start it. Click the bell in the menu bar.

If macOS says it can't verify the app, go to **System Settings → Privacy & Security** and click **Open Anyway**. Or run this in Terminal:

```bash
xattr -dr com.apple.quarantine /Applications/GitBell.app
```

### Windows

Run the `.exe`; GitBell installs and starts. Click the bell in the system tray next to the clock. If you don't see it, open the **^** overflow menu and drag the bell onto the taskbar.

If "Windows protected your PC" appears, click **More info → Run anyway**.

### Linux

```bash
chmod +x GitBell-*.AppImage && ./GitBell-*.AppImage   # AppImage
sudo apt install ./GitBell-*.deb                       # Debian, Ubuntu
```

On GNOME, the tray icon needs the [AppIndicator extension](https://extensions.gnome.org/extension/615/appindicator-support/). Some desktops ignore a left click on tray icons; use **Open GitBell** from the icon's menu instead.

> [!NOTE]
> On 0.5.x? Update with `npx gitbell@latest`; it removes the old install and sets up the new app. On Windows your settings and history carry over. On macOS the old SwiftUI app stored them differently, so GitBell starts fresh and you need to paste your token again (nothing to do if you use GitHub CLI).

### Connect GitHub

<img src="docs/readme/onboarding-en.png" alt="The Connect your GitHub account screen" width="360" align="right">

GitBell walks you through it the first time it opens. No terminal needed:

1. Press **Open GitHub**. The page that creates a token (a key that lets GitBell read your activity) opens with the right permissions already selected. Scroll down and press **Generate token**.
2. Copy the token and paste it into GitBell. It connects right away.

If you're already signed in with [GitHub CLI](https://cli.github.com), there's nothing to do: GitBell uses your `gh` login. You don't need to install it for GitBell.

> [!TIP]
> Fine-grained tokens can't read notifications. GitBell still works with them, but it then checks only repositories with recent pushes.

<br clear="right">

## Features

### Waiting on you

Review requests, @mentions and reviews or comments on your own pull requests are pinned in **Waiting on you** at the top of the list. A review request stays there until it's no longer requested, even after you read it; everything else leaves once read. Collapse the section when you don't need it. GitBell works this out from data it already reads, with no extra API calls and no AI.

Above the list, **N new since you last looked** counts what arrived since you last opened the panel, by type. Click a chip to see just those, and a **You looked up to here** line marks where you left off.

### My reviews

<img src="docs/readme/reviews-en.png" alt="My reviews: pull requests you can review, with the review request first, then pull requests you reviewed, one flagged with New commits" width="360" align="right">

The **My reviews** chip in the filter row switches the list to your review work, right where you are. Click it again (or press <kbd>Esc</kbd>) to go back to notifications:

- **Pull requests you can review.** Open pull requests by others that you haven't reviewed yet. Drafts are left out, and the ones where your review is requested come first.
- **Pull requests you reviewed.** Your last 30 days of reviews, with where you left them (approved, changes requested, commented). When new commits arrive after your review, it says **New commits** so you know to look again. Merged and closed ones are marked too.

The first time GitBell checks a repository, it reads the reviews on its recent pull requests with a single query, so the lists are right from the start. After that it uses only what it already reads on each check (the 30 most recently updated pull requests in each repository and the reviews on the ones that changed), so it costs no extra API calls and uses no AI.

<br clear="right">

### Later

<img src="docs/readme/snooze-en.png" alt="The Remind me menu: In 1 hour, This evening (6 PM), Tomorrow morning (9 AM), When there is new activity" width="360" align="right">

Not now? Hover an item and click the alarm button, press <kbd>S</kbd>, or right-click and choose **Later…**. Pick **In 1 hour**, **This evening (6 PM)**, **Tomorrow morning (9 AM)** or **When there is new activity**. The item moves to the **Later** section at the bottom and comes back unread, with a notification, when the time comes.

<br clear="right">

### Search and saved views

<img src="docs/readme/search-en.png" alt="Searching is:unread -type:commit, with a saved To review view chip below the filters" width="360" align="right">

Search titles, people and `#numbers`, or narrow it down with filters you can combine:

| Filter | Finds |
| --- | --- |
| `repo:web` | Repositories whose name contains *web* |
| `author:mina` | Activity by mina (`@mina` works too) |
| `type:review` | `pr`, `merge`, `review`, `request`, `comment`, `commit`, `push` |
| `is:unread` | `unread`, `read`, `mine`, `mention`, `bot` |
| `-is:bot` | Put `-` in front of any filter to exclude it |

Use a set of filters often? Click **Save view**, give it a name, and it becomes a chip with its own unread count (up to 8 views). Click the chip again to go back to everything.

<br clear="right">

### Notifications on your terms

<img src="docs/readme/settings-notifications-en.png" alt="Notification settings: Notify me about All activity, Only things about me or Off; Pause notifications; Notification hours; Daily summary; Play sound" width="360" align="right">

- **Three levels.** Get notified about **All activity**, **Only things about me** (waiting-on-you items plus anything on your own PRs), or turn notifications **Off**. Choose which types of activity count, too.
- **Per repository.** Right-click an item to give its repository its own level, such as all activity for the repo you own and nothing for a noisy one.
- **Pause.** Pause for 1 hour, until 6 PM or until tomorrow 9 AM from settings or the tray icon's menu. When you resume, one notification sums up what you missed.
- **Notification hours.** Pick days and hours. Outside them, activity waits and arrives as one summary when your hours start. Review requests can still come through right away.
- **Daily summary.** Once a day, at a time you choose, one notification with what's still unread.

<br clear="right">

### More in the list

<table>
<tr>
<td width="50%" valign="top">

**Right-click menu.** Open, copy the link, mark read or unread, show only that repository, set its notification level, or hide it.

</td>
<td width="50%" valign="top">

**Compact view.** One line per item when you want to see more at once. Here notifications are paused, with **Resume** right at the top.

</td>
</tr>
<tr>
<td><img src="docs/readme/menu-en.png" alt="Right-click menu with Open in browser, Copy link, Mark as read, Later…, Show only web, notification levels for web, and Hide web" width="380"></td>
<td><img src="docs/readme/compact-en.png" alt="Compact list with one line per item and a Notifications paused bar" width="380"></td>
</tr>
</table>

- **Filters.** Narrow the list by type (PRs, reviews, commits), repository or **Unread**. To see only others' activity on your PRs, search `is:mine`. Sort by newest, by repository or unread first.
- **Less noise.** Your own activity is hidden by default, and bot activity can be too.
- **Undo.** Marked a whole group as read by mistake? Undo with <kbd>⌘</kbd> <kbd>Z</kbd> / <kbd>Ctrl</kbd> <kbd>Z</kbd>.
- **Read state in sync with GitHub.** PRs and issues you read on GitHub turn read in GitBell. Once you've read all of a PR's or issue's activity in GitBell, its GitHub notification is marked read too. That happens after a few seconds, so you have time to undo, because GitHub can't mark a notification unread again. Activity with no GitHub notification, like pushes, is tracked on this computer only.

### Settings, in three tabs

<img src="docs/readme/settings-general-en.png" alt="General settings: account, check interval, open at login, tray count, and the keyboard shortcut to open GitBell from anywhere" width="360" align="right">

**Notifications**, **List** and **General**. Under General:

- **Open GitBell from anywhere.** A global shortcut opens and closes the panel from any app. The default is <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>G</kbd> (Mac: <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>G</kbd>). Change it or turn it off.
- **Tray count.** Count all unread items or only the ones waiting on you. The bell has small cat ears. With the count turned off, you can still tell when something is unread: the bell fills in on macOS, and gets a red dot on Windows and Linux.

GitBell follows your system's light or dark appearance and language (English or Korean), and works with the keyboard and screen readers (VoiceOver, Narrator).

<br clear="right">

## Keyboard

| Do this | Press |
| --- | --- |
| Open or close GitBell from any app | <kbd>Ctrl</kbd> <kbd>Shift</kbd> <kbd>G</kbd> (Mac: <kbd>⌘</kbd> <kbd>⇧</kbd> <kbd>G</kbd>) |
| Next / previous item | <kbd>J</kbd> / <kbd>K</kbd> (or the arrow keys) |
| Open the item | <kbd>Enter</kbd> |
| Mark as read | <kbd>E</kbd> |
| Later… | <kbd>S</kbd> |
| Search | <kbd>/</kbd> or <kbd>⌘</kbd> <kbd>F</kbd> (Windows: <kbd>Ctrl</kbd> <kbd>F</kbd>) |
| Refresh now | <kbd>⌘</kbd> <kbd>R</kbd> (Windows: <kbd>Ctrl</kbd> <kbd>R</kbd>) |
| Open settings | <kbd>⌘</kbd> <kbd>,</kbd> (Windows: <kbd>Ctrl</kbd> <kbd>,</kbd>) |
| Undo "Mark as read" | <kbd>⌘</kbd> <kbd>Z</kbd> (Windows: <kbd>Ctrl</kbd> <kbd>Z</kbd>) |
| Right-click menu | <kbd>Shift</kbd> <kbd>F10</kbd> (Windows) |
| Close search, settings, My reviews or the panel | <kbd>Esc</kbd> |

## How it checks GitHub

GitBell checks every few minutes (1, 2, 5, 10 or 15; default 1) and tries hard not to use up your [API rate limit](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api):

- **Only what changed.** A repository is read right away when it gets a push or a notification. Quiet repositories are checked again every 15 minutes.
- **Conditional requests.** Unchanged responses come back as `304 Not Modified`, which GitHub doesn't count against your limit.
- **Batched reads.** Reviews for all changed PRs come from a single GraphQL query instead of one request per PR. GraphQL has its own limit, separate from REST.
- **Rests when offline.** With no internet connection GitBell sends nothing, and checks right away when you're back online.
- **Backs off.** When few requests are left, GitBell skips optional work; when the limit is reached, it waits until it resets.
- **Nothing lost.** If a repository can't be read for a moment, the next check picks up from where it failed.

> [!NOTE]
> GitBell talks only to GitHub (it also checks GitHub Releases once an hour for updates). Your token is encrypted with your system's protection (macOS Keychain, Windows DPAPI, the Linux secret store) and stays on this computer.

## Update and uninstall

```bash
npx gitbell@latest                  # update from the terminal
npx gitbell uninstall               # remove the app, keep settings
npx gitbell uninstall --purge       # also remove settings, history and the saved token
```

When a new version is out, a banner appears in the panel, plus a notification if notifications are on. Press **Update** and GitBell downloads it, checks that the file matches the one in the GitHub Release, installs it and opens again. Your settings and history are kept. **Later** hides the banner for a day; you can still update from the bottom of the settings screen.

Some copies can't replace themselves: a `.deb` install, or an app in a folder you can't write to. There the button is **Download** and opens the download page.

Without Node.js, uninstall your system's usual way. Settings and history are kept; delete the folder below to remove them too.

| System | Uninstall | Settings, history, saved token |
| --- | --- | --- |
| macOS | Move GitBell from Applications to the Trash | `~/Library/Application Support/GitBell` |
| Windows | **Settings → Apps → Installed apps → GitBell → Uninstall** | `%APPDATA%\GitBell` |
| Linux | Delete the AppImage, or `sudo apt remove gitbell` | `~/.config/GitBell` |

## FAQ

<details>
<summary><b>A repository is missing.</b></summary>

GitBell checks repositories with a push in the last 3 days, plus any repository with new GitHub notifications. Quiet repositories show up as soon as something happens in them. Check that you aren't set to **Ignore** for the repository on GitHub, and that it isn't in **Settings → Hidden repositories**.

For organizations that use SAML single sign-on, authorize your token for the organization: run `gh auth refresh`, or use **Configure SSO** next to your token on GitHub.
</details>

<details>
<summary><b>I don't see notification banners.</b></summary>

First check that notifications aren't paused or outside your **Notification hours** (a bar at the top of the list says so), and that the repository isn't set to **Off** (right-click an item). Then open **Settings → Notifications** in GitBell and press **Send test**. If nothing appears, open **System Settings → Notifications → GitBell**, allow notifications, and choose **Banners** or **Alerts**. Focus modes also hide banners.

On Windows, use **Settings → Notifications → Open system settings** and check that GitBell notifications are on. Do not disturb (Focus assist) also hides banners.
</details>

<details>
<summary><b>Something shows up a few minutes late.</b></summary>

Pushes and anything that reaches your GitHub notifications appear on the next check. Activity in repositories you don't watch (for example a comment in an organization repository) can take up to 15 minutes, because quiet repositories are checked less often to save your API limit. Press <kbd>⌘</kbd> <kbd>R</kbd> / <kbd>Ctrl</kbd> <kbd>R</kbd> to check now.
</details>

<details>
<summary><b>How do I build it from source?</b></summary>

Every system runs the same Electron app. You need Node.js 22 or later.

```bash
git clone https://github.com/kgyujin/gitbell && cd gitbell
npm install
npm start           # run it
npm run demo        # open the panel with sample data
npm test            # unit tests
npm run test:e2e    # tests that launch the app
npm run dist        # build this system's installer into dist/
```
</details>
