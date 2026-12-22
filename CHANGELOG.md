# Changelog

All notable changes to Tally are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-12-22

The first public release of Tally: a polished daily-task widget for Windows.

### Added

- **Daily task list** with quick add, priorities, inline editing, drag-to-reorder, and `/` search.
- **Scheduling** for Today, Tomorrow, Next Monday, or any date, with an Upcoming section that joins Today automatically.
- **Carry-over** for unfinished tasks, with "From yesterday" and "Carried N days" badges.
- **Completion and undo**: tasks move to History, with an Undo toast for completion and deletion.
- **History and momentum**: streak, tasks done this week and all time, a last-7-days chart, day-grouped history, and clearing with a second-click confirmation and Undo.
- **Medium view**: a scrollable list of every open task with a checkbox beside each row, an inline `+` add box, and a rise-and-collapse completion animation.
- **Three window sizes** — Large, Medium, and Compact — cycled by a single size button, with direct jumps from Settings, the tray, and the right-click menu. Each size remembers its own position, and the active size is restored on launch.
- **Compact bar** showing tasks left, progress, and the next task, expanding to the add box or the Large view.
- **Themes**: Midnight (dark) and Porcelain (light).
- **Sounds and confetti**: soft synthesized chimes for completion, a celebratory arpeggio when the day is cleared, and a small confetti burst on the all-clear state.
- **Desktop-native behavior**: always-on-top, tray icon with menu, global `Ctrl+Alt+T` quick add, hide-to-tray, and optional launch at login.
- **Local-first storage**: plain JSON in `%APPDATA%\Tally`, written immediately with atomic replace and a rolling backup; settings include backup export.
- **Per-user installer scripts** (`scripts/install.ps1`, `scripts/uninstall.ps1`) with Desktop and Startup shortcuts and an entry in Installed apps.
- **Test suites**: Playwright end-to-end tests, visual scenario captures, and a packaged-build smoke test.
- **Automatic migration** of older `window.json` files (`normal` / `compactMode`).

[Unreleased]: https://github.com/QuorLum/Tally/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/QuorLum/Tally/releases/tag/v1.0.0
