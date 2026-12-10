---
name: protocol
description: TaskGuard's protocol and help — the list of the person's requests. Use when the person asks "what is left", "show the tasks", "what did you not do", asks about TaskGuard, or when a TaskGuard reminder came with a message and you need to know how to work with the list.
---

# TaskGuard — nothing the person asks gets lost

The TaskGuard mod, on its own, without the model:
- records every message of the person word for word as `R#` (a message with only an image or a file too);
  it leaves the app's own events out;
- records answers given other than by a message as their own `R#`: picks in the question form (with free text
  and notes), a refused action with the person's words, a plan edited before approval;
- does not let the answer end while an `R#` is not split, a `T#` is open or an `R#` is not checked.
  After a few blocks in a row with nothing changing it lets go and shows the person what was left open;
- after a compaction or a resumed session, hands the open items back to the model;
- draws the band above the prompt and the pane (`/tg`).

## Protocol — the `tasks` tool (`mcp__taskguard__tasks`), several operations per call

1. Right after a message: `{ "op": "add", "id": "R5", "items": ["…", "…"] }` — one task per request,
   "also", "later" and requirements on the result included. No task in it — `{ "op": "none", "id": "R5", "note": "why" }`.
   It cancels or changes earlier work — `drop`/`reopen` and new `add`s.
2. After an answer given another way (form, refusal, edited plan): pull out NEW requirements (`add`),
   close the asks it answers (`done`), bring back what it changes (`reopen`), drop what it makes unneeded.
3. While working: `done` — only for what is really done and checked; `ask` — the person's answer is needed
   (and ask it in the reply); `wait` — it waits for a background process or another task, named in `on`
   (`{ "op": "wait", "id": "T3", "on": "<background task id or T#>", "note": "…" }`) — not a failure;
   `block` — ONLY a real failure you cannot get past (and say so); `drop` — the person cancelled it.
   Each with a `note`. Several tasks at once: `"id": "T1,T2"`.
4. At the end: re-read the exact words of each `R#`; anything missed — `add` and do it; all closed —
   `{ "op": "check", "id": "R5" }`.
5. `ask`/`wait`/`block` count as closed for the check and do not stop the turn from ending; they are carried into
   every next message until `done`/`drop`. When the background process finishes, or the task a `wait` names is
   closed, TaskGuard puts the waiting task back in work and tells you to continue it — do that right away.
6. A message the mod did not record: `{ "op": "req", "items": ["text"] }`. The whole list: `{ "op": "list" }`.

The person reads the notes (`note`) in the pane: short and plain, in the person's language, without paths,
commands or jargon. An `ask` is an action for them ("Send a screenshot of the pane").

Do not get around the check: no `done` for what was not done, no `none` for a message that holds a request.

## The person's commands

- `/tg` — the pane with this session's tasks; **List ›** on the band above the prompt opens it too.
- `/taskguard status` — version, where the data is, what is open.
- `/taskguard list` — the list as text.
- `/taskguard off` / `/taskguard on` — switch off / on in every session.
- `/taskguard migrate` — remove the old Python version's hooks from settings.json and move its data.
- `/taskguard purge yes` — delete all TaskGuard data.
- Settings (`/config`): `language` (`en`/`ru`), `stopRetries`.
