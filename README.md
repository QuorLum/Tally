<p align="center">
  <img src="assets/icon.png" width="96" alt="Tally app icon">
</p>

<h1 align="center">Tally</h1>

<p align="center">
  <strong>A small, polished daily-task widget for the Windows desktop.</strong><br>
  Add what matters today, check things off, and let unfinished tasks quietly carry over to tomorrow.
</p>

<p align="center">
  <a href="https://github.com/QuorLum/Tally/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/QuorLum/Tally/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/QuorLum/Tally/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/QuorLum/Tally?sort=semver"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue.svg"></a>
  <img alt="Platform: Windows 10 and 11" src="https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-0078D6?logo=windows&logoColor=white">
  <img alt="Built with Electron 45" src="https://img.shields.io/badge/Electron-45-2B2E3A?logo=electron&logoColor=9FEAF9">
</p>

<p align="center">
  <img src="docs/screenshots/hero.png" alt="Tally in its Large, Medium, and Compact sizes" width="100%">
</p>

## Overview

Tally lives in the corner of your desktop and keeps today's plan in plain sight. It is a single, self-contained Windows app — no account, no sync service, no browser tab — with a frameless widget, a tray icon, and a global shortcut so you can jot something down without breaking focus.

- **Large** for the full day: greeting, progress ring, quick add, schedule and priorities, today's list, upcoming tasks, and history.
- **Medium** for a clean, scrollable list of everything still open, with a checkbox beside each task.
- **Compact** for a slim status bar showing tasks left, a progress bar, and what is next.

All three sizes share the same data. Each remembers its own position, and the active size is restored on the next launch.

## Features

### Capture and plan
- **Quick add** — type a task and press `Enter`. New tasks appear at the top of today's list.
- **Plan ahead** — schedule a task for Today, Tomorrow, Next Monday, or any date. Upcoming tasks sit in their own section and join Today automatically when their day arrives.
- **Priorities** — flag a task as important from the add bar or the task row.
- **Inline edit** — double-click a task title to rename it (`Enter` saves, `Esc` cancels).
- **Reorder** — drag today's tasks by their body to change the order.
- **Search** — press `/` to filter today's and upcoming tasks.

### Finish and reflect
- **Finish and undo** — tick the checkbox to complete a task; it leaves the active list, lands in History, and can be undone from the toast. Deleting a task works the same way.
- **Carry-over** — anything left unfinished rolls into the next day with a "From yesterday" / "Carried N days" badge. Nothing is lost.
- **History and momentum** — streak, tasks completed this week and all time, a last-7-days chart, and completed tasks grouped by day. Completed tasks can be sent back to Today or Upcoming from History; "Clear" asks for a second click and offers Undo.
- **Small rewards** — soft synthesized chimes when completing a task, a celebratory arpeggio and a little confetti when the day is cleared. Sounds can be turned off in Settings.

### Medium view
A simpler, list-first way to work:
- The header holds the Tally mark, the size button, and a `+` button in the top-right corner.
- `+` opens a compact inline add box (`Enter` saves, `Esc` closes).
- Every open task — Today (including carry-over) and Upcoming — appears in one scrollable list.
- Every row has a checkbox beside it. Completing a task ticks it, raises it, collapses it upward, and removes it from the list; **Undo** stays available in the toast, and the full record remains in the Large view's History.
- Hover a row for its delete button, or double-click the title to edit it.
- Tasks added in Medium are ordinary tasks: they are saved immediately, carry over day after day, and stay until completed or deleted.

### Three sizes, one button
A single size button cycles **Large → Medium → Compact → Large**, and its icon and tooltip preview the next size.

- In **Large**, it sits in the title bar.
- In **Medium**, it sits beside the `+` button (Medium has no other title-bar controls).
- In **Compact**, the expand button returns to Large; clicking the bar also expands it, and `+` expands straight to the add box.

You can also jump directly to any size from **Settings → Window size**, the **tray menu → Size**, or **right-click → Size**.

### Desktop-native details
- **Always on top** — fresh installs float above other windows; toggle from the title bar pin, Settings, or the tray.
- **Themes** — *Midnight* (dark glass) and *Porcelain* (warm light), persisted immediately.
- **Tray icon** — click to show or hide; right-click for Show/Hide, Quick add, Always on top, Size, Launch at login, and Quit. Closing the window keeps Tally running in the tray.
- **Global shortcut** — `Ctrl+Alt+T` from anywhere shows Tally and focuses the add box (in Medium it opens the inline add box; in Compact it expands to Large).
- **Starts with Windows** — optional Startup shortcut (`Tally.exe --autostart`), toggleable in Settings.
- **Private and durable** — tasks and settings live in plain JSON on this PC, written atomically the moment something changes, with a rolling backup. Nothing is sent anywhere.
- **Export backup** — Settings → *Export backup* saves a copy of your data wherever you choose.

## Screenshots

| Large | Medium | Compact |
| :---: | :---: | :---: |
| <img src="docs/screenshots/large-dark.png" width="220" alt="Large view, Midnight theme"><br><sub>Large — Midnight</sub> | <img src="docs/screenshots/medium-dark.png" width="220" alt="Medium view, Midnight theme"><br><sub>Medium — Midnight</sub> | <img src="docs/screenshots/compact-dark.png" width="260" alt="Compact bar, Midnight theme"><br><sub>Compact — Midnight</sub> |
| <img src="docs/screenshots/large-light.png" width="220" alt="Large view, Porcelain theme"><br><sub>Large — Porcelain</sub> | <img src="docs/screenshots/medium-light.png" width="220" alt="Medium view, Porcelain theme"><br><sub>Medium — Porcelain</sub> | <img src="docs/screenshots/history-dark.png" width="220" alt="History and momentum view"><br><sub>History &amp; momentum</sub> |

## Download and install

### Option 1 — Download the app (recommended)
1. Download `Tally-<version>-win32-x64.zip` from the [latest release](https://github.com/QuorLum/Tally/releases/latest).
2. Unzip it anywhere and run `Tally.exe`.
3. Optional: open **Settings → Launch at login** to start Tally with Windows.

The app is portable: your data lives in `%APPDATA%\Tally`, so it survives moving or replacing the app folder. Tally is not code-signed, so Windows SmartScreen may ask for confirmation the first time you run it.

### Option 2 — Install per-user from source
Requires Windows 10/11 and Node.js 20 or newer.

```powershell
npm install
npm run package
npm run install:app
```

`npm run install:app` copies the app to `%LOCALAPPDATA%\Programs\Tally`, adds a Desktop shortcut, adds a Startup shortcut, registers Tally in **Installed apps**, and launches it. To remove it later, uninstall from **Installed apps**, or run `npm run uninstall:app` from the source folder (add `-RemoveData` to `scripts\uninstall.ps1` to also delete your tasks).

## Using Tally

| Action | How |
| --- | --- |
| Add a task | Type in the add box and press `Enter` (or the arrow button) |
| Make a task important | Flag chip in the add bar, or the flag button on a task row |
| Schedule a task | Calendar chip → Today / Tomorrow / Next Monday / pick a date |
| Complete a task | Click the checkbox — use the toast's **Undo** if you mis-clicked |
| Edit a task | Double-click its title |
| Reorder | Drag a task row up or down |
| Search | Press `/`, then type; `Esc` closes |
| Cycle size | The size button: Large → Medium → Compact → Large (or pick directly in Settings → Window size, tray → Size, or right-click → Size) |
| Add from Medium | Click the `+` top-right, type, press `Enter` (`Esc` or `+` again closes the box) |
| Complete in Medium | Click the checkbox beside a task — it rises and vanishes; Undo from the toast |
| Leave Medium | The size button beside `+` (cycles to Compact), tray → Size, or right-click → Size |
| Compact mode | Collapse icon in the Large title bar; expand icon, or click the bar, to return to Large |
| Quick add from anywhere | `Ctrl+Alt+T` |
| Move the widget | Drag the top bar (or anywhere on the compact bar) |
| Hide to tray | Hide button in the title bar; click the tray icon or press `Ctrl+Alt+T` to bring it back |
| Quit completely | Tray icon → Quit Tally, or Settings → Quit |

## Where things live

| What | Where |
| --- | --- |
| Tasks and settings | `%APPDATA%\Tally\data.json` (previous version in `data.backup.json`) |
| Active size, remembered bounds per size, pin state | `%APPDATA%\Tally\window.json` |
| App files (source installer) | `%LOCALAPPDATA%\Programs\Tally` |
| Desktop shortcut | `Desktop\Tally.lnk` |
| Launch at login | `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\Tally.lnk` |

**Backup and restore:** Settings → *Export backup* saves a copy of `data.json`. To restore, quit Tally and copy that file over `%APPDATA%\Tally\data.json`.

## Development

```powershell
npm install            # Electron, @electron/packager, playwright-core
npm start              # run from source
npm run check          # syntax-check the source and test files
npm test               # Playwright end-to-end run against src/ (throw-away profile)
npm run test:visual    # extra visual scenarios -> screenshots in %TEMP%\tally-shots
npm run package        # build dist\Tally-win32-x64\Tally.exe
npm run test:packaged  # smoke-test the packaged Tally.exe
npm run install:app    # install per-user + shortcuts + launch
```

Tests and scripts:
- `tests/e2e.js` drives the real Electron app through a Playwright window: quick add, completion and undo, scheduling, history, settings, themes, search, editing, drag reorder, always-on-top, login toggle, all three window sizes, the size cycle, relaunch persistence, and legacy `window.json` migration.
- `tests/visual.js` captures extra visual states (carry-over, rich history, confetti, medium themes, empty states) for review.
- `tests/packaged.js` launches the built `Tally.exe` and verifies fonts, packaging, the medium view, and size persistence.
- Tests always use throw-away folders under `%TEMP%` and never touch the installed app's profile.

Test hooks: `TALLY_TEST=1` skips the single-instance lock; `TALLY_USER_DATA` and `TALLY_LOGIN_DIR` point the profile and Startup shortcut at throw-away folders.

### Project structure

```
Tally/
├─ src/
│  ├─ main.js              Electron main process: window, tray, shortcut, IPC, storage
│  ├─ preload.js           contextBridge API exposed as window.tally
│  └─ renderer/
│     ├─ index.html        Markup and inline SVG icon sprite
│     ├─ styles.css        Midnight/Porcelain themes, layout, animations
│     └─ app.js            All UI logic: tasks, history, settings, sounds, confetti
├─ assets/
│  ├─ icon.ico, icon.png   App icons
│  └─ fonts/               Bundled Manrope and Instrument Serif (SIL OFL)
├─ scripts/
│  ├─ make_icon.py         Regenerates the icons (Python + Pillow)
│  ├─ build.js             Packages dist/Tally-win32-x64/Tally.exe
│  ├─ install.ps1          Per-user install: app files, shortcuts, Installed apps entry
│  └─ uninstall.ps1        Removes the app; keeps task data unless -RemoveData
├─ tests/                  End-to-end, visual, and packaged smoke tests
├─ docs/screenshots/       README images, captured from the real app
└─ .github/workflows/      CI and tagged-release automation
```

### Design notes
- Electron 45 with `contextIsolation`, `sandbox`, and no Node.js in the renderer; `preload.js` exposes a small, explicit `window.tally` API over IPC.
- The renderer is dependency-free HTML, CSS, and JavaScript — no UI framework or build step.
- State is written to JSON immediately with atomic replace and a rolling backup.
- All three window sizes are fixed-size frameless windows positioned with content bounds, so they land exactly where they are meant to at any display scale.
- Fonts are bundled locally (Manrope and Instrument Serif, SIL Open Font License), so the widget renders identically offline.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for release notes. The latest build is available on the [Releases](https://github.com/QuorLum/Tally/releases) page.

## License

[MIT](LICENSE) © 2026 QuorLum. Bundled fonts are licensed under the SIL Open Font License; see [assets/fonts/README.md](assets/fonts/README.md).
