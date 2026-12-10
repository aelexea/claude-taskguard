// Every phrase TaskGuard shows the person or the model, per language.
// English is the default; other languages live in src/locales/ and follow this shape.

import { ru } from './locales/ru'

export type Lang = 'en' | 'ru'
export const LANGS: readonly Lang[] = ['en', 'ru']

type StatusKey = 'open' | 'done' | 'ask' | 'block' | 'drop' | 'wait' | 'new' | 'checked' | 'none'
type TaskKey = 'open' | 'done' | 'ask' | 'block' | 'drop' | 'wait'
type ReqStateKey = 'unparsed' | 'working' | 'waiting' | 'pending' | 'review' | 'done' | 'none'
type AnswerKey = 'form' | 'refusal' | 'plan'
type Tails = readonly string[]

export type Strings = {
  status: Record<StatusKey, string>
  noText: string
  listEmpty: string
  mdTitle: (session: string) => string
  notSplit: string
  op: {
    needReqText: string
    noRequestId: string
    needItems: string
    added: (ids: string) => string
    needTaskId: string
    needNote: string
    noTask: (id: string) => string
    noSuchRequest: string
    hasTasks: string
    noTasks: string
    stillOpen: (ids: string) => string
    none: (id: string) => string
    checked: (id: string) => string
    recorded: (id: string) => string
    unknown: string
    errors: string
    ok: string
    badOps: string
    unknownOp: (raw: string) => string
    failed: (err: string) => string
    /** `ids` waited for `id`, which is settled now: they are back in work. */
    resumed: (id: string, ids: string) => string
    /** A wait points at a task that is settled already. */
    waitOnSettled: (id: string, on: string) => string
  }
  reminder: (rid: string, tool: string, tails: Tails) => string
  resume: (tool: string, tails: Tails) => string
  stop: {
    tooEarly: string
    notSplitHead: string
    openHead: string
    reviewHead: string
    verbatim: (rid: string, text: string) => string
    toolLine: (tool: string) => string
    waitingHead: string
    releasedHead: string
    leftNotSplit: (id: string, text: string) => string
    leftOpen: (id: string, text: string) => string
    leftUnchecked: (id: string, text: string) => string
  }
  background: {
    /** A background process finished: what went back in work, and what still waits. */
    finished: (ids: string, statuses: string, resumed: readonly string[], still: readonly string[], tool: string) => string
    /** Stop: tasks waited on background work that is no longer running. */
    staleHead: string
    /** End-of-answer notice: tasks waiting on a process. */
    noticeHead: string
  }
  answer: {
    label: Record<AnswerKey, string>
    note: (text: string) => string
    noteOnly: (q: string, text: string) => string
    own: (text: string) => string
    reminder: (rid: string, label: string, tool: string, tails: Tails) => string
  }
  ui: {
    title: string
    word: Record<TaskKey, string>
    reqState: Record<ReqStateKey, string>
    band: {
      tasks: string
      allDone: string
      /** The words after the number: `${n} ${waiting(n)}`. */
      waiting: (n: number) => string
      failed: string
      inWork: string
      pending: string
      now: (text: string) => string
      list: string
      ringAlt: (done: number, total: number) => string
    }
    pane: {
      empty: string
      emptyHint: string
      emptyAlt: string
      needYou: string
      failed: string
      progress: string
      progressText: (done: number, total: number) => string
      inWorkN: (n: number) => string
      waitingN: (n: number) => string
      failedN: (n: number) => string
      pendingN: (n: number) => string
      doneN: (n: number) => string
      now: string
      done: string
      notSplit: string
      question: string
    }
  }
  cmd: {
    tgDescription: string
    taskguardDescription: string
    help: string
    opened: string
    notOpened: (reason: string) => string
    status: (version: string, state: string, dir: string, reqs: number, tasks: number, open: number) => string
    stateOn: string
    stateOff: string
    stateLegacy: string
    off: string
    on: string
    removed: (what: string) => string
    noLegacy: string
    backup: (path: string) => string
    imported: (n: number) => string
    nothingToImport: string
    oldFolder: string
    purgeAsk: string
    purged: (n: number) => string
    failed: (err: string) => string
    hookRemoved: (event: string) => string
    viewPathRemoved: string
  }
  notice: {
    imported: (n: number) => string
    updated: (from: string, to: string) => string
    legacy: string
  }
}

const ending = (n: number, one: string, many: string) => (n === 1 ? one : many)

export const en: Strings = {
  status: {
    open: 'open',
    done: 'done',
    ask: 'waiting for you',
    block: 'cannot do',
    drop: 'dropped',
    wait: 'waiting',
    new: 'not checked',
    checked: 'checked',
    none: 'no tasks',
  },
  noText: '[message without text: an attachment — an image or a file]',
  listEmpty: 'The list is empty.',
  mdTitle: session => `# TaskGuard — session ${session}`,
  notSplit: 'not split',
  op: {
    needReqText: 'needs the message text in items',
    noRequestId: 'no such message (needs an id like R3)',
    needItems: 'needs at least one item in items',
    added: ids => `Added: ${ids}`,
    needTaskId: 'needs a task id (T1 or T1,T2)',
    needNote: 'needs a note',
    noTask: id => `no task ${id}`,
    noSuchRequest: 'no such message',
    hasTasks: 'the message already has tasks — close them and check it',
    noTasks: 'no tasks — add or none',
    stillOpen: ids => `not yet: ${ids} still open`,
    none: id => `${id}: no tasks`,
    checked: id => `${id}: checked`,
    recorded: id => `Recorded as ${id}`,
    unknown: 'unknown operation',
    errors: 'Errors:',
    ok: 'Done.',
    badOps: 'needs a non-empty ops array',
    unknownOp: raw => `unknown operation: ${raw}`,
    failed: err => `TaskGuard: could not do it — ${err}`,
    resumed: (id, ids) => `${ids} waited for ${id} — back in work now: continue ${ids.includes(',') ? 'them' : 'it'}.`,
    waitOnSettled: (id, on) =>
      `${id} waits for ${on}, which is closed already — it goes back in work when the next background process finishes. ` +
      `If it waits for a particular background process, put that process's id in "on".`,
  },
  reminder: (rid, tool, tails) =>
    [
      `[TaskGuard] This message of the person is recorded as ${rid}.`,
      `FIRST, before any work, split ${rid} into tasks — one for EVERY request or point, small ones too: ` +
        '"also", "later", "and one more thing", conditions and requirements on the result.',
      `Tool ${tool}, several operations in one call:`,
      `  ops: [{ "op": "add", "id": "${rid}", "items": ["task 1", "task 2"] }]`,
      `If it holds no task (a question, a yes/no, small talk): { "op": "none", "id": "${rid}", "note": "why" }.`,
      'If the message cancels or changes earlier tasks — drop/reopen them and add the new ones.',
      'Close with: done (what was done and how it was checked) | ask (what you need from the person) | ' +
        'block (why you cannot) | drop (who cancelled) — each with a "note"; several tasks: "id": "T1,T2".',
      'A task that waits for a background process or for another task is not a failure: { "op": "wait", "id": "T#", ' +
        '"on": "<background task id or T#>", "note": "what it waits for" }. block is ONLY for a real failure. ' +
        'When the process or that task finishes, TaskGuard puts the waiting task back in work by itself.',
      'The person reads the notes in the task pane: keep them short and plain, in the language the person writes in, ' +
        'without paths, commands or jargon. An ask is an action for them ("Send a screenshot of the pane"), not a note to yourself.',
      `At the end: re-read the exact words of ${rid} and, if every part is closed (ask, wait and block count as closed), { "op": "check", "id": "${rid}" }. ` +
        'The answer cannot end while something is open or not checked. "done" only for what is really done and checked; ' +
        'if you cannot — block with the reason, and tell the person.',
      ...(tails.length ? ['Left over from earlier messages (do not forget; close what this message settles):', ...tails.map(x => '  ' + x)] : []),
    ].join('\n'),
  resume: (tool, tails) =>
    `[TaskGuard] Not yet closed on this session's task list (do not forget):\n${tails.join('\n')}\n` +
    `Tool: ${tool} (op: add|done|ask|block|drop|reopen|none|check|list).`,
  stop: {
    tooEarly: '[TaskGuard] Too early to finish — not everything is closed.',
    notSplitHead: 'Not split into tasks (add … or none …):',
    openHead: 'Open tasks — finish them (done) or honestly mark ask/block/drop:',
    reviewHead:
      'Final check: re-read the exact words and find what was missed. Missed — add it and do it. All covered — check it now: ' +
      'a task that waits for the person (ask), for a background process (wait) or could not be done (block) counts as ' +
      'closed here; it stays on the list and comes back with the next message or when the process finishes, ' +
      'so do not repeat the question or the waiting:',
    verbatim: (rid, text) => `  ${rid} word for word: «${text}»`,
    toolLine: tool => `Tool: ${tool} (op: add|done|ask|block|drop|none|check).`,
    waitingHead: 'TaskGuard — waiting for you / not done:',
    releasedHead: '⚠ TaskGuard: the answer ended with items still not closed:',
    leftNotSplit: (id, text) => `${id} not split: ${text}`,
    leftOpen: (id, text) => `${id} open: ${text}`,
    leftUnchecked: (id, text) => `${id} not checked: ${text}`,
  },
  background: {
    finished: (ids, statuses, resumed, still, tool) =>
      [
        `[TaskGuard] Background work finished: ${ids}${statuses ? ` (${statuses})` : ''}.`,
        ...(resumed.length
          ? ['These tasks waited for it and are back in work — continue them now, in order, then close them:', ...resumed.map(x => '  ' + x)]
          : []),
        ...(still.length ? ['Still waiting (leave them unless this finish settles them):', ...still.map(x => '  ' + x)] : []),
        `If the background work failed, mark what depended on it block with the reason. Tool: ${tool}.`,
      ].join('\n'),
    staleHead: 'These tasks waited for background work that is no longer running — they are back in work, continue them:',
    noticeHead: 'TaskGuard — waiting for background work:',
  },
  answer: {
    label: { form: 'answer in the question form', refusal: 'refused an action and said why', plan: 'approved a plan with edits' },
    note: text => ` (note: ${text})`,
    noteOnly: (q, text) => `«${q}» — note: ${text}`,
    own: text => `own answer: ${text}`,
    reminder: (rid, label, tool, tails) =>
      [
        `[TaskGuard] The person answered other than by a message (${label}). These are their words too — recorded as ${rid}.`,
        `Right now, with the tool ${tool}:`,
        `  • split out NEW requirements and conditions: { "op": "add", "id": "${rid}", "items": [ … ] };`,
        '  • update the tasks it touches: close the asks it answers (done), bring back what it changes (reopen), ' +
          'drop what it makes unneeded — each with a plain note;',
        `  • if it adds nothing and only picks an option: { "op": "none", "id": "${rid}", "note": "what was picked" }.`,
        `At the end check the exact words of ${rid} and run { "op": "check", "id": "${rid}" }.`,
        ...(tails.length ? ['Not closed before this answer (see what it settles or changes):', ...tails.map(x => '  ' + x)] : []),
      ].join('\n'),
  },
  ui: {
    title: 'Session tasks',
    word: { done: 'done', open: 'in progress', ask: 'waiting for you', block: 'could not do', drop: 'dropped', wait: 'waiting' },
    reqState: {
      unparsed: 'not split',
      working: 'in progress',
      waiting: 'waiting for you',
      pending: 'waiting',
      review: 'being checked',
      done: 'done',
      none: 'question · answered',
    },
    band: {
      tasks: 'Tasks',
      allDone: 'all done',
      waiting: n => `${ending(n, 'waits', 'wait')} for you`,
      failed: 'failed',
      inWork: 'in progress',
      pending: 'waiting',
      now: text => `now: ${text}`,
      list: 'List ›',
      ringAlt: (done, total) => `${done} of ${total} done`,
    },
    pane: {
      empty: 'No tasks in this session yet.',
      emptyHint: 'Each of your messages will land here, split into tasks.',
      emptyAlt: 'empty',
      needYou: 'Needs you',
      failed: 'Could not do',
      progress: 'Done',
      progressText: (done, total) => `${done} of ${total}`,
      inWorkN: n => `○ in progress ${n}`,
      waitingN: n => `? waiting for you ${n}`,
      failedN: n => `✕ failed ${n}`,
      pendingN: n => `◷ waiting ${n}`,
      doneN: n => `✓ done ${n}`,
      now: 'Now',
      done: 'Done',
      notSplit: 'Not split into tasks yet',
      question: 'question',
    },
  },
  cmd: {
    tgDescription: 'TaskGuard: the pane with this session\'s tasks',
    taskguardDescription: 'TaskGuard: status | list | on | off | migrate | purge yes',
    help: [
      '/tg — the pane with this session\'s tasks',
      '/taskguard status — version, where the data is, what is open',
      '/taskguard list — the whole list of this session as text',
      '/taskguard off | on — switch TaskGuard off / on in every session',
      '/taskguard migrate — remove the hooks of the old Python version from settings.json and move its data',
      '/taskguard purge yes — delete all TaskGuard data (cannot be undone)',
    ].join('\n'),
    opened: 'Opened the task list.',
    notOpened: reason => `The task list did not open: ${reason}`,
    status: (version, state, dir, reqs, tasks, open) =>
      `TaskGuard ${version}: ${state}\nData: ${dir}\nThis session: ${reqs} messages, ${tasks} tasks, not closed: ${open}`,
    stateOn: 'on',
    stateOff: 'off',
    stateLegacy: 'waiting for /taskguard migrate (the old hooks still run)',
    off: 'TaskGuard is off in every session. Turn it on: /taskguard on',
    on: 'TaskGuard is on.',
    removed: what => `Removed from settings.json: ${what}.`,
    noLegacy: 'No old hooks in settings.json.',
    backup: path => `Settings backup: ${path}`,
    imported: n => `Moved the task lists of ${n} ${ending(n, 'session', 'sessions')}.`,
    nothingToImport: 'No new data to move.',
    oldFolder: 'The old Python version\'s data folder is left as it was — delete it by hand if you like.',
    purgeAsk: 'This deletes every TaskGuard task list and cannot be undone. Confirm: /taskguard purge yes',
    purged: n => `Deleted TaskGuard data: ${n} ${ending(n, 'file', 'files')}.`,
    failed: err => `TaskGuard: could not do it — ${err}`,
    hookRemoved: event => `${event} hook`,
    viewPathRemoved: 'the path to the old taskguard-view mod',
  },
  notice: {
    imported: n => `TaskGuard: moved the task lists of ${n} ${ending(n, 'session', 'sessions')} from the old version.`,
    updated: (from, to) => `TaskGuard updated: ${from} → ${to}.`,
    legacy:
      'TaskGuard: settings.json still runs the hooks of the old Python version. While they are there, the mod does not ' +
      'repeat their work. Run /taskguard migrate to remove them (a backup of the settings is kept).',
  },
}

export function strings(lang: unknown): Strings {
  return lang === 'ru' ? ru : en
}
