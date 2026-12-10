import { expect, test } from 'claude-code/testing'

import {
  addRequest,
  answerReminder,
  applyOps,
  count,
  emptySession,
  feedbackAnswer,
  formAnswer,
  requestText,
  stopDecision,
  tails,
  upgrade,
} from '../src/core'
import { en, strings } from '../src/i18n'
import { ru } from '../src/locales/ru'

const T = 'mcp__taskguard__tasks'
const NOW = '2026-12-10 12:00:00'

test("what counts as the person's request", async () => {
  expect(requestText({ text: 'do X' }, ['tg'], en)).toBe('do X')
  expect(requestText({ text: '', hasAttachments: true }, ['tg'], en)).toBe(en.noText)
  expect(requestText({ text: '<task-notification>\nmods loaded' }, ['tg'], en)).toBeNull()
  expect(requestText({ text: 'x', originKind: 'task-notification' }, ['tg'], en)).toBeNull()
  expect(requestText({ text: 'x', originKind: 'peer' }, ['tg'], en)).toBeNull()
  expect(requestText({ text: 'x', isMeta: true }, ['tg'], en)).toBeNull()
  expect(requestText({ text: '/tg', command: 'tg' }, ['tg'], en)).toBeNull()
  expect(requestText({ text: 'x', originKind: 'composer' }, ['tg'], en)).toBe('x')
})

test('operations: add, close, check; one error does not stop the rest', async () => {
  const s = emptySession('S')
  const rid = addRequest(s, 'Make a.txt and also run the tests', NOW)
  expect(rid).toBe('R1')
  const r = applyOps(
    s,
    [
      { op: 'add', id: 'R1', items: ['make a.txt', 'run the tests'] },
      { op: 'done', id: 'T1', note: 'made it' },
      { op: 'done', id: 'T9', note: 'no such task' },
      { op: 'check', id: 'R1' },
      { op: 'ask', id: 'T2', note: 'Which tests should I run?' },
      { op: 'check', id: 'R1' },
    ],
    NOW,
    en,
  )
  expect(r.errors.length).toBe(2) // T9, and the first check while T2 was open
  expect(s.tasks.map(x => x.status).join(',')).toBe('done,ask')
  expect(s.requests[0]?.status).toBe('checked')
  expect(applyOps(s, [{ op: 'done', id: 'T2' }], NOW, en).errors[0]).toContain(en.op.needNote)
  expect(applyOps(s, [{ op: 'none', id: 'R1', note: 'x' }], NOW, en).errors[0]).toContain(en.op.hasTasks)
  applyOps(s, [{ op: 'reopen', id: 'T2' }], NOW, en)
  expect(s.requests[0]?.status).toBe('new')
  applyOps(s, [{ op: 'req', items: ['a message the hook missed'] }], NOW, en)
  expect(s.requests[1]?.text).toBe('a message the hook missed')
  expect(count(s).open).toBe(1)
})

test('stop: blocks, then lets go after the limit and says what is left', async () => {
  const s = emptySession('S')
  addRequest(s, 'do X', NOW)
  const first = stopDecision(s, false, 2, T, en)
  expect(first.kind).toBe('block')
  expect(first.kind === 'block' && first.reason).toContain(en.stop.notSplitHead)
  expect(stopDecision(s, true, 2, T, en).kind).toBe('block')
  const third = stopDecision(s, true, 2, T, en)
  expect(third.kind).toBe('release')
  expect(third.kind === 'release' && third.notice).toContain(en.stop.leftNotSplit('R1', 'do X'))

  applyOps(s, [{ op: 'add', id: 'R1', items: ['X'] }, { op: 'done', id: 'T1', note: 'did it' }], NOW, en)
  const review = stopDecision(s, false, 2, T, en)
  expect(review.kind === 'block' && review.reason).toContain(en.stop.verbatim('R1', 'do X'))
  applyOps(s, [{ op: 'check', id: 'R1' }], NOW, en)
  expect(stopDecision(s, false, 2, T, en).kind).toBe('allow')

  addRequest(s, 'and Y as well', NOW)
  applyOps(
    s,
    [{ op: 'add', id: 'R2', items: ['Y'] }, { op: 'ask', id: 'T2', note: 'Send an example' }, { op: 'check', id: 'R2' }],
    NOW,
    en,
  )
  const waiting = stopDecision(s, false, 2, T, en)
  expect(waiting.kind).toBe('allow')
  expect(waiting.kind === 'allow' && waiting.notice).toContain('Send an example')
})

test('the reminder names the request, the tool and the tails', async () => {
  const s = emptySession('S')
  addRequest(s, 'first', NOW)
  applyOps(s, [{ op: 'add', id: 'R1', items: ['A'] }], NOW, en)
  const text = en.reminder('R2', T, tails(s, en))
  expect(text).toContain('recorded as R2')
  expect(text).toContain(T)
  expect(text).toContain(`T1 (R1) [${en.status.open}] A`)
})

test('upgrade reads the Python registry (schema 1) and drops junk', async () => {
  const s = upgrade(
    {
      session: 'old',
      requests: [{ id: 'R1', text: 'x', status: 'checked', note: '' }, { id: 'bad' }, { id: 'R2', text: 'y', status: '???' }],
      tasks: [{ id: 'T1', req: 'R1', text: 't', status: 'done', note: 'ok' }, 5],
      guard: { hash: 'h', noprog: 1 },
    },
    'old',
  )
  expect(s.schema).toBe(2)
  expect(s.requests.length).toBe(2)
  expect(s.requests[1]?.status).toBe('new')
  expect(s.tasks.length).toBe(1)
  expect(s.guard.noprog).toBe(1)
  expect(upgrade(null, 'z').requests.length).toBe(0)
})

test('answers from the question form, a refusal and an edited plan', async () => {
  const form = formAnswer(
    {
      questions: [],
      answers: { 'Which language?': 'English + Russian', 'Screenshots?': 'Make a demo yourself' },
      annotations: { 'Screenshots?': { notes: 'on my computer' } },
    },
    en,
  )
  expect(form?.kind).toBe('form')
  expect(form?.text).toContain('«Which language?» → English + Russian')
  expect(form?.text).toContain(en.answer.note('on my computer'))
  expect(formAnswer({ questions: [], answers: {}, response: 'do it another way' }, en)?.text).toBe(en.answer.own('do it another way'))
  // the dialog closed by itself while the person was away: not their words
  expect(formAnswer({ questions: [], answers: { 'Q?': 'A' }, afkTimeoutMs: 60000 }, en)).toBeNull()
  expect(formAnswer({ questions: [], answers: {} }, en)).toBeNull()

  const refused = feedbackAnswer(
    'Bash',
    "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). To tell you how to proceed, the user said:\ndo not delete it, archive it",
  )
  expect(refused).toEqual({ kind: 'refusal', text: 'Bash: do not delete it, archive it' })
  // a plain refusal carries no words: the next message will
  expect(feedbackAnswer('Bash', "The user doesn't want to proceed with this tool use. STOP what you are doing")).toBeNull()

  const plan = feedbackAnswer('ExitPlanMode', 'User has approved your plan.\n\n## Approved Plan (edited by user):\n1. A\n2. B without C')
  expect(plan).toEqual({ kind: 'plan', text: '1. A\n2. B without C' })
  expect(answerReminder('R4', plan!, T, ['T1 (R1) [waiting for you] X'], en)).toContain('T1 (R1) [waiting for you] X')
})

test('languages: English by default, Russian on request, every phrase present in both', async () => {
  expect(strings(undefined)).toBe(en)
  expect(strings('fr')).toBe(en)
  expect(strings('ru')).toBe(ru)
  const keys = (o: object, prefix = ''): string[] =>
    Object.entries(o).flatMap(([k, v]) => (v && typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`]))
  expect(keys(ru).sort()).toEqual(keys(en).sort())
  expect(ru.ui.band.waiting(1)).not.toBe(en.ui.band.waiting(1))
})
