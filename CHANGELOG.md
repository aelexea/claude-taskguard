# Changelog

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow
[Semantic Versioning](https://semver.org/).

## [1.2.0] — 2026-12-11

### Added
- The `wait` status ("waiting"): a task that waits for a background process or for another task, named in `on`.
  It is not a failure and does not stop the answer from ending; the band and the pane show it apart, in its own colour.
- When a background process finishes, the tasks that waited for it go back in work by themselves and Claude is told
  to continue them. When a task others waited for is closed, they go back in work too.
- A safety net at the end of an answer: a waiting task whose background work is no longer running goes back in work.

### Changed
- `block` (red, "could not do") is now meant only for a real failure; the guidance says so.
- `ask`, `wait` and `block` count as closed for the final check, so Claude checks the request instead of repeating
  that it is still waiting.

## [1.1.0] — 2026-12-11

### Added
- Answers given other than by a message are recorded too: the question form (picks, free text, notes),
  a refused action with the person's words, a plan edited before approval. Claude is told right away to
  pull new requirements out of the answer and update the tasks it touches. A form that closed by itself
  while the person was away is not recorded.
- The `language` setting: English by default, Russian available. Every phrase lives in `src/i18n.ts`
  and `src/locales/`.

### Fixed
- A task that waits for the person (ask) or could not be done (block) is made clear to count as closed for the
  final check, so Claude checks the request and does not repeat its question.
- The model's tool is registered even when a command name is refused.
- The tool answers in the shape the engine expects for a tool result.

## [1.0.0] — 2026-12-10

First version as a stand-alone Claude Code mod.

### Added
- One installable package: core, hooks, interface, skill, settings and tests; install with one line
  through the marketplace.
- The `tasks` tool for Claude: several operations per call instead of one script run each.
- Commands `/taskguard status | list | on | off | migrate | purge yes`.
- The `stopRetries` setting in `/config`.
- The mod's own data folder, kept across updates; a data schema version and migrations.
- Moving over the 0.x data and removing its hooks from `settings.json` (with a backup).
- A notice when the version changes.
- Tests of the core, the hooks, migration and the interface on every surface.

### Changed
- The core is rewritten from Python to TypeScript — Python is no longer needed.
- The app's own messages are told apart by where they come from, not only by their text.

### Removed
- Hooks and variables in the global `settings.json`, absolute paths, and a skill in `~/.claude/skills`.

## [0.x] — 2026-12-10

A Python version (`~/.claude/taskguard/tg.py`) with hooks in `settings.json` and a separate interface mod,
`taskguard-view`.
