# TaskGuard — nothing you ask gets lost

A mod for [Claude Code](https://claude.com/claude-code). Every message you send lands on a task list,
and Claude cannot end an answer until each task is closed and checked against your exact words.

## What it does

- **Records every message** word for word as `R1`, `R2`, … — including a message with only an image or a file.
  The app's own events (background task notices, messages from other sessions) are left out.
- **Records answers given any other way:** picks in Claude's question form (with the free-text "Other" and notes),
  a refused action with a few words of explanation, a plan you edited before approving it. Each becomes an `R#`
  of its own, and Claude is told to pull new requirements out of it and update the tasks it touches.
  A form that closed by itself while you were away is not recorded.
- **Has Claude split each message into tasks** right away — one per request, "also" and "later" included.
- **Stops the answer from ending** while anything is not split, open or not checked. At the end it shows Claude
  your exact words next to its tasks, so it finds what it missed.
- **Honest statuses:** done · needs your answer · waiting (for a background process or another task) ·
  could not do (with the reason, only for a real failure) · dropped. Whatever waits for you, waits for work or failed
  is carried into every next message until it is closed.
- **Knows about background work:** a task that waits for a background process or another task is marked
  *waiting*, not failed. When the process finishes, or the task it waited for is closed, TaskGuard puts it back in work
  by itself and has Claude continue; if a notice of the finish is missed, the end-of-answer check catches it.
- **Never loops forever:** after a few blocks in a row with nothing changing, it lets the answer end and shows you
  what was left open — nothing disappears silently.
- **Survives compaction:** after `/compact` or a resumed session, the open items go back to Claude.
- **Visible in the app:** a band above the prompt (progress, what waits for you, what is in progress, the current task)
  and the `/tg` pane: first what needs you, then what failed, what is in progress and what is done.

It is written against the official Claude Code mod API — no Python, no external programs.

## Install

In a Claude Code terminal session:

```
/plugin install taskguard --marketplace aelexea/claude-taskguard
```

Answer `y` to "Add marketplace?" and pick a scope (usually user).

From a shell:

```
claude plugin install taskguard --marketplace aelexea/claude-taskguard
```

In the desktop app, where `/plugin` does not run: click **+** next to the prompt box → **Plugins** →
**Add marketplace** with `aelexea/claude-taskguard` → **Add plugin**.

From a local folder:

```
claude plugin marketplace add <path to this folder>
claude plugin install taskguard@taskguard
```

## Commands

| Command | What it does |
| --- | --- |
| `/tg` | The pane with this session's tasks (or **List ›** on the band) |
| `/taskguard status` | Version, where the data is, how much is open |
| `/taskguard list` | The whole list of this session as text |
| `/taskguard off` · `/taskguard on` | Switch TaskGuard off / on in every session |
| `/taskguard migrate` | Move over from the old Python version (see below) |
| `/taskguard purge yes` | Delete all TaskGuard data |

## Settings

In Claude Code's settings menu (`/config`), or from a shell with
`claude plugin configure taskguard@taskguard`:

- **language** (`en` by default, or `ru`) — the language of the band, the pane and TaskGuard's messages.
- **stopRetries** (`2` by default) — how many times in a row TaskGuard stops the end of an answer while nothing
  on the list changes, before it lets go and shows what was left open.

TaskGuard does not use Claude Code's global `settings.json`.

## How Claude works with it

Claude gets a tool, `tasks` (`mcp__taskguard__tasks`), with several operations per call:

```json
{ "ops": [
  { "op": "add",   "id": "R3", "items": ["Write the report", "Fix the README"] },
  { "op": "done",  "id": "T7", "note": "Report is ready, numbers checked" },
  { "op": "ask",   "id": "T8", "note": "Send an example of the layout" },
  { "op": "wait",  "id": "T9", "on": "b3k2x", "note": "The build runs in the background" },
  { "op": "check", "id": "R3" }
] }
```

Operations: `add`, `done`, `ask`, `block` (a real failure only), `wait` (waits for a background process or a task, named
in `on`), `drop`, `reopen`, `none` (the message holds no task), `check`
(checked against the words), `req` (record a message the hook missed), `list`. You see the notes in the pane.
The tool only edits TaskGuard's own list, so it does not ask for permission at every step.
The full protocol is in the skill [`skills/protocol/SKILL.md`](skills/protocol/SKILL.md).

## Data

The lists live in the mod's own data folder, which Claude Code keeps across updates
(`CLAUDE_PLUGIN_DATA`; `/taskguard status` shows the path):

```
meta.json             schema and mod version
OFF                   present — TaskGuard is off
sessions/<id>.json    a session's task list
sessions/<id>.md      the same as text
```

## Update

```
claude plugin marketplace update taskguard
claude plugin update taskguard
```

After an update the mod says once "TaskGuard updated: X → Y" and moves the data to a new schema if needed
(`schema` in `meta.json` and in each session file).

## Uninstall

```
/taskguard purge yes          # only if you also want every task list deleted
claude plugin uninstall taskguard
```

Without `purge` the data stays in the mod's data folder and comes back if you install it again.

## Moving over from the old version (0.x, Python)

The old version lived in `~/.claude/taskguard` (the `tg.py` script) and ran from hooks in `~/.claude/settings.json`.

1. Install the mod. On its first start it copies the old task lists over (the old files are left alone).
2. If `settings.json` still has the old hooks, the mod says so and does not repeat their work.
3. Run `/taskguard migrate`: it removes the old hooks and the path to the old `taskguard-view` mod from
   `settings.json`, keeps a backup next to it (`settings.json.taskguard-backup`), and moves any data left.
4. You can then delete `~/.claude/taskguard` by hand. Python is no longer needed.

## Development

```
claude plugin validate .      # manifest, marketplace, module, types
claude plugin test .          # the tests in tests/
claude --plugin-dir .         # run Claude Code with the mod from this folder
claude plugin tag .           # a git tag taskguard--v<version> for a release
```

Layout:

```
.claude-plugin/plugin.json        manifest: name, version, settings (userConfig)
.claude-plugin/marketplace.json   a one-mod marketplace — install with one line
hooks/hooks.json, register.tsx    hooks: messages, answers, Stop, SessionStart, the tool, commands
src/core.ts                       core: the list, operations, "may the answer end" — pure functions
src/store.ts                      storage, migrations, the old hooks, deleting the data
src/ui.tsx                        the band above the prompt and the pane
src/i18n.ts, src/locales/         phrases: English, and translations
skills/protocol/SKILL.md          the protocol for Claude
types/index.d.ts                  the mod's state contract
tests/                            tests of the core, the hooks and the interface
```

To add a language, copy `src/locales/ru.ts`, translate it, and list it in `src/i18n.ts` and in the `language`
option of `plugin.json`.

Versions follow [semantic versioning](https://semver.org/): the number in `plugin.json` and in
`marketplace.json` changes together, and changes are listed in [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
