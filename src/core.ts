// TaskGuard core: the registry of a session's requests and tasks, as pure functions.
// No `$`, no files, no UI here — plain data in, plain data out. Every phrase comes from
// the language pack (`Strings`, src/i18n.ts).

import type { Strings } from './i18n'

export const SCHEMA = 2

/**
 * `wait` — the task waits for a background process or for another task to finish (`on` names it).
 * It is not a failure: `block` is only for a real one.
 */
export type TaskStatus = 'open' | 'done' | 'ask' | 'block' | 'drop' | 'wait'
export type ReqStatus = 'new' | 'checked' | 'none'

export type Task = { id: string; req: string; text: string; status: TaskStatus; note: string; on?: string }
export type Req = { id: string; text: string; status: ReqStatus; note: string; ts?: string }
export type Guard = { hash: string; noprog: number }
export type SessionData = {
  schema: number
  session: string
  requests: Req[]
  tasks: Task[]
  guard: Guard
}

export type Op = {
  op: 'add' | 'done' | 'ask' | 'block' | 'drop' | 'wait' | 'reopen' | 'none' | 'check' | 'req' | 'list'
  id?: string
  items?: string[]
  /** For wait: what the task waits for — a background task id, or a task id like T5. */
  on?: string
  note?: string
}

/** Closed for the final check: done, or honestly parked (waiting for the person, failed, waiting for a process). */
export const CLOSED: ReadonlySet<TaskStatus> = new Set(['done', 'ask', 'block', 'drop', 'wait'])
const TASK_STATUSES: ReadonlySet<string> = new Set(['open', 'done', 'ask', 'block', 'drop', 'wait'])
const REQ_STATUSES: ReadonlySet<string> = new Set(['new', 'checked', 'none'])

/** Text prefixes of the app's own automated events: not requests of the person. */
export const AUTO_EVENT_PREFIXES = ['<task-notification>', '<side-sessions-event>', '<ci-monitor-event>'] as const
/** Prompt origins that never carry the person's own request. */
export const AUTO_ORIGINS: ReadonlySet<string> = new Set(['task-notification', 'peer', 'peer-send-message'])
export const MAX_REQUEST_TEXT = 6000

// ---------------------------------------------------------------- data shape and upgrades

export function emptySession(session: string): SessionData {
  return { schema: SCHEMA, session, requests: [], tasks: [], guard: { hash: '', noprog: 0 } }
}

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}

/**
 * Reads any stored shape into the current schema. Schema 1 is the Python tg.py
 * registry (no `schema` field); unknown fields are dropped, bad entries skipped.
 */
export function upgrade(raw: unknown, session: string): SessionData {
  const out = emptySession(session)
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, unknown>
  out.session = str(r.session, session) || session
  if (Array.isArray(r.requests)) {
    for (const x of r.requests) {
      if (!x || typeof x !== 'object') continue
      const q = x as Record<string, unknown>
      const id = str(q.id)
      if (!/^R\d+$/.test(id)) continue
      const status = str(q.status, 'new')
      out.requests.push({
        id,
        text: str(q.text),
        status: (REQ_STATUSES.has(status) ? status : 'new') as ReqStatus,
        note: str(q.note),
        ...(typeof q.ts === 'string' ? { ts: q.ts } : {}),
      })
    }
  }
  if (Array.isArray(r.tasks)) {
    for (const x of r.tasks) {
      if (!x || typeof x !== 'object') continue
      const t = x as Record<string, unknown>
      const id = str(t.id)
      if (!/^T\d+$/.test(id)) continue
      const status = str(t.status, 'open')
      out.tasks.push({
        id,
        req: str(t.req),
        text: str(t.text),
        status: (TASK_STATUSES.has(status) ? status : 'open') as TaskStatus,
        note: str(t.note),
        ...(typeof t.on === 'string' && t.on.trim() ? { on: t.on.trim() } : {}),
      })
    }
  }
  const g = r.guard as Record<string, unknown> | undefined
  if (g && typeof g === 'object') {
    out.guard = { hash: str(g.hash), noprog: typeof g.noprog === 'number' ? g.noprog : 0 }
  }
  return out
}

// ---------------------------------------------------------------- small helpers

export function oneLine(text: string, n: number): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length <= n ? t : t.slice(0, n - 1) + '…'
}

export function tasksOf(s: SessionData, rid: string): Task[] {
  return s.tasks.filter(t => t.req === rid)
}

/** Stable, dependency-free hash (FNV-1a, 32 bit) of the registry's content. */
export function hashState(s: SessionData): string {
  const text = JSON.stringify([s.requests, s.tasks])
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16)
}

export function stampNow(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

// ---------------------------------------------------------------- what counts as a request

export type Incoming = {
  text: string
  originKind?: string
  isMeta?: boolean
  hasAttachments?: boolean
  command?: string
}

/** The text to record for a submission, or null when it is not the person's request. */
export function requestText(p: Incoming, ownCommands: readonly string[], t: Strings): string | null {
  if (p.isMeta) return null
  if (p.originKind && AUTO_ORIGINS.has(p.originKind)) return null
  if (p.command && ownCommands.includes(p.command)) return null
  const text = p.text.trim()
  if (AUTO_EVENT_PREFIXES.some(x => text.startsWith(x))) return null
  if (!text) return t.noText
  return text.slice(0, MAX_REQUEST_TEXT)
}

export function addRequest(s: SessionData, text: string, ts: string): string {
  const id = `R${s.requests.length + 1}`
  s.requests.push({ id, text: text.slice(0, MAX_REQUEST_TEXT), status: 'new', note: '', ts })
  s.guard = { hash: '', noprog: 0 }
  return id
}

// ---------------------------------------------------------------- answers given some other way than the prompt box
//
// The person also answers through the question form (AskUserQuestion), by refusing a tool
// call with a few words, and by editing a plan before approving it. None of these is a
// submitted prompt, so prompt.submit never sees them; the tool.call hook reads them here.

export type AnswerKind = 'form' | 'refusal' | 'plan'
export type Answer = { kind: AnswerKind; text: string }

/** The engine's words before the person's own on a refused tool call (Claude Code 2.1). */
export const REFUSAL_MARKER = 'To tell you how to proceed, the user said:'
/** The engine's heading over a plan the person edited before approving it. */
export const EDITED_PLAN_MARKER = '## Approved Plan (edited by user):'

function plainValue(v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (Array.isArray(v)) return v.map(plainValue).filter(Boolean).join(', ')
  if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>
    // annotations come as { notes, preview }
    return [o.notes, o.note, o.text].map(plainValue).filter(Boolean).join('; ')
  }
  return v === undefined || v === null ? '' : String(v)
}

/**
 * The person's answers in an AskUserQuestion result, one line each; null when the
 * dialog closed by itself (the person was away) or holds no answer.
 */
export function formAnswer(result: unknown, t: Strings): Answer | null {
  if (!result || typeof result !== 'object') return null
  const r = result as Record<string, unknown>
  if (typeof r.afkTimeoutMs === 'number') return null
  const lines: string[] = []
  const answers = r.answers && typeof r.answers === 'object' ? (r.answers as Record<string, unknown>) : {}
  const notes = r.annotations && typeof r.annotations === 'object' ? (r.annotations as Record<string, unknown>) : {}
  for (const [q, a] of Object.entries(answers)) {
    const answer = plainValue(a)
    if (!answer) continue
    const note = plainValue(notes[q])
    lines.push(`«${q.trim()}» → ${answer}${note ? t.answer.note(note) : ''}`)
  }
  for (const [q, n] of Object.entries(notes)) {
    if (q in answers) continue
    const note = plainValue(n)
    if (note) lines.push(t.answer.noteOnly(q.trim(), note))
  }
  const own = plainValue(r.response)
  if (own) lines.push(t.answer.own(own))
  if (!lines.length) return null
  return { kind: 'form', text: lines.join('\n') }
}

/** The person's words on a refused call, or the plan they edited, from the text the model reads. */
export function feedbackAnswer(tool: string, modelText: string | undefined): Answer | null {
  if (!modelText) return null
  const i = modelText.indexOf(REFUSAL_MARKER)
  if (i >= 0) {
    const words = modelText.slice(i + REFUSAL_MARKER.length).trim()
    if (words) return { kind: 'refusal', text: `${tool}: ${words}` }
  }
  const j = modelText.indexOf(EDITED_PLAN_MARKER)
  if (j >= 0) {
    const plan = modelText.slice(j + EDITED_PLAN_MARKER.length).trim()
    if (plan) return { kind: 'plan', text: plan }
  }
  return null
}

export function answerRequestText(a: Answer, t: Strings): string {
  return `[${t.answer.label[a.kind]}] ${a.text}`.slice(0, MAX_REQUEST_TEXT)
}

export function answerReminder(rid: string, a: Answer, tool: string, oldTails: readonly string[], t: Strings): string {
  return t.answer.reminder(rid, t.answer.label[a.kind], tool, oldTails)
}

// ---------------------------------------------------------------- operations of the tool

function findReq(s: SessionData, id: string): Req | undefined {
  return s.requests.find(r => r.id.toUpperCase() === id.trim().toUpperCase())
}
function findTask(s: SessionData, id: string): Task | undefined {
  return s.tasks.find(t => t.id.toUpperCase() === id.trim().toUpperCase())
}

export type OpsResult = { lines: string[]; errors: string[]; changed: boolean }

/** Applies the tool's operations in order, mutating `s`. One bad op does not stop the rest. */
export function applyOps(s: SessionData, ops: readonly Op[], now: string, t: Strings): OpsResult {
  const res: OpsResult = { lines: [], errors: [], changed: false }
  const touched = new Set<string>()
  for (const o of ops) {
    const err = (m: string) => res.errors.push(`${o.op}${o.id ? ' ' + o.id : ''}: ${m}`)
    const note = (o.note ?? '').trim()
    switch (o.op) {
      case 'list':
        res.lines.push(render(s, true, t))
        break
      case 'req': {
        const text = (o.items ?? []).join(' ').trim() || note
        if (!text) {
          err(t.op.needReqText)
          break
        }
        const id = addRequest(s, text, now)
        res.lines.push(t.op.recorded(id))
        touched.add(id)
        res.changed = true
        break
      }
      case 'add': {
        const r = o.id ? findReq(s, o.id) : undefined
        if (!r) {
          err(t.op.noRequestId)
          break
        }
        const items = (o.items ?? []).map(x => x.trim()).filter(Boolean)
        if (items.length === 0) {
          err(t.op.needItems)
          break
        }
        if (r.status !== 'new') r.status = 'new'
        const made: string[] = []
        for (const text of items) {
          const id = `T${s.tasks.length + 1}`
          s.tasks.push({ id, req: r.id, text, status: 'open', note: '' })
          made.push(id)
        }
        res.lines.push(t.op.added(made.join(', ')))
        touched.add(r.id)
        res.changed = true
        break
      }
      case 'done':
      case 'ask':
      case 'block':
      case 'drop':
      case 'wait':
      case 'reopen': {
        if (!o.id) {
          err(t.op.needTaskId)
          break
        }
        if (o.op !== 'reopen' && !note) {
          err(t.op.needNote)
          break
        }
        for (const one of o.id.split(',')) {
          const task = findTask(s, one)
          if (!task) {
            err(t.op.noTask(one.trim()))
            continue
          }
          task.status = o.op === 'reopen' ? 'open' : o.op
          task.note = o.op === 'reopen' ? '' : note
          if (o.op === 'wait' && o.on?.trim()) task.on = o.on.trim()
          else delete task.on
          if (o.op === 'wait' && waitsOnSettledTask(s, task) && task.on) res.lines.push(t.op.waitOnSettled(task.id, task.on))
          const r = findReq(s, task.req)
          if (o.op === 'reopen' && r && r.status === 'checked') r.status = 'new'
          touched.add(task.req)
          res.changed = true
          // a task others waited for is settled: they are back in work, and the model is told to go on
          if (o.op === 'done' || o.op === 'drop' || o.op === 'block') {
            const freed = resumeWaiting(s, x => x.on?.toUpperCase() === task.id.toUpperCase())
            if (freed.length) {
              res.lines.push(t.op.resumed(task.id, freed.map(x => x.id).join(', ')))
              for (const x of freed) touched.add(x.req)
            }
          }
        }
        break
      }
      case 'none': {
        const r = o.id ? findReq(s, o.id) : undefined
        if (!r) {
          err(t.op.noSuchRequest)
          break
        }
        if (!note) {
          err(t.op.needNote)
          break
        }
        if (tasksOf(s, r.id).length) {
          err(t.op.hasTasks)
          break
        }
        r.status = 'none'
        r.note = note
        res.lines.push(t.op.none(r.id))
        res.changed = true
        break
      }
      case 'check': {
        const r = o.id ? findReq(s, o.id) : undefined
        if (!r) {
          err(t.op.noSuchRequest)
          break
        }
        const ts = tasksOf(s, r.id)
        if (!ts.length) {
          err(t.op.noTasks)
          break
        }
        const open = ts.filter(x => x.status === 'open').map(x => x.id)
        if (open.length) {
          err(t.op.stillOpen(open.join(', ')))
          break
        }
        r.status = 'checked'
        res.lines.push(t.op.checked(r.id))
        res.changed = true
        break
      }
      default:
        err(t.op.unknown)
    }
  }
  if (touched.size) res.lines.push(renderSome(s, touched, t))
  return res
}

// ---------------------------------------------------------------- texts for the model and the person

function taskLine(task: Task, t: Strings): string {
  return `${task.id} [${t.status[task.status]}] ${task.text}${task.note ? ' — ' + task.note : ''}`
}

export function render(s: SessionData, full: boolean, t: Strings): string {
  const out: string[] = []
  for (const r of s.requests) {
    const ts = tasksOf(s, r.id)
    if (!full && (r.status === 'checked' || r.status === 'none') && ts.every(x => x.status === 'done' || x.status === 'drop')) continue
    out.push(`${r.id} [${t.status[r.status]}] ${oneLine(r.text, full ? 400 : 160)}${r.note ? ' — ' + r.note : ''}`)
    for (const task of ts) out.push('  ' + taskLine(task, t))
  }
  return out.length ? out.join('\n') : t.listEmpty
}

function renderSome(s: SessionData, ids: ReadonlySet<string>, t: Strings): string {
  const out: string[] = []
  for (const r of s.requests) {
    if (!ids.has(r.id)) continue
    out.push(`${r.id} [${t.status[r.status]}] ${oneLine(r.text, 160)}`)
    for (const task of tasksOf(s, r.id)) out.push('  ' + taskLine(task, t))
  }
  return out.join('\n')
}

export function markdown(s: SessionData, t: Strings): string {
  return `${t.mdTitle(s.session)}\n\n${render(s, true, t)}\n`
}

/** What is still not closed or waits on someone: carried into every next message. */
export function tails(s: SessionData, t: Strings): string[] {
  const lines: string[] = []
  for (const task of s.tasks) {
    if (task.status === 'open' || task.status === 'ask' || task.status === 'block' || task.status === 'wait') {
      lines.push(`${task.id} (${task.req}) [${t.status[task.status]}] ${task.text}${task.note ? ' — ' + task.note : ''}`)
    }
  }
  for (const r of s.requests) {
    if (r.status === 'new' && !tasksOf(s, r.id).length) lines.push(`${r.id} [${t.notSplit}] ${oneLine(r.text, 160)}`)
  }
  return lines
}

export function resumeContext(s: SessionData, tool: string, t: Strings): string | null {
  const left = tails(s, t)
  return left.length ? t.resume(tool, left) : null
}

// ---------------------------------------------------------------- waiting for background work

/** Puts waiting tasks that match back in work (`open`), and answers them. */
export function resumeWaiting(s: SessionData, match: (task: Task) => boolean): Task[] {
  const freed: Task[] = []
  for (const task of s.tasks) {
    if (task.status !== 'wait' || !match(task)) continue
    task.status = 'open'
    delete task.on
    const r = s.requests.find(x => x.id === task.req)
    if (r && r.status === 'checked') r.status = 'new'
    freed.push(task)
  }
  if (freed.length) s.guard = { hash: '', noprog: 0 }
  return freed
}

const TASK_ID = /^T\d+$/i

/** Waits on a background process rather than on another task of the list. */
function waitsOnBackground(task: Task): boolean {
  return !task.on || !TASK_ID.test(task.on)
}

/**
 * Waits on a task that is settled already (say, «start the build in the background», done once
 * started): what it really waits for is that task's background work.
 */
function waitsOnSettledTask(s: SessionData, task: Task): boolean {
  if (!task.on || !TASK_ID.test(task.on)) return false
  const on = task.on.toUpperCase()
  const target = s.tasks.find(x => x.id.toUpperCase() === on)
  return !!target && (target.status === 'done' || target.status === 'drop' || target.status === 'block')
}

export type BackgroundDone = { ids: string[]; statuses: string[] }

/** The finished background tasks a notification names (`<task-id>`, `<status>`); null when it names none. */
export function backgroundDone(text: string): BackgroundDone | null {
  if (!text.includes('<task-notification>')) return null
  const ids = [...text.matchAll(/<task-id>([^<]+)<\/task-id>/g)].map(m => (m[1] ?? '').trim()).filter(Boolean)
  const statuses = [...text.matchAll(/<status>([^<]+)<\/status>/g)].map(m => (m[1] ?? '').trim()).filter(Boolean)
  return { ids, statuses }
}

/**
 * A background process finished: the tasks that waited on it (by its id, or on no id at all)
 * go back in work. Answers the context for the model, or null when no task waited.
 */
export function onBackgroundDone(s: SessionData, done: BackgroundDone, tool: string, t: Strings): string | null {
  const ids = new Set(done.ids.map(x => x.toLowerCase()))
  const freed = resumeWaiting(
    s,
    x => (waitsOnBackground(x) && (!x.on || ids.has(x.on.toLowerCase()))) || waitsOnSettledTask(s, x),
  )
  const still = s.tasks.filter(x => x.status === 'wait')
  if (!freed.length && !still.length) return null
  return t.background.finished(
    done.ids.join(', ') || '?',
    done.statuses.join(', '),
    freed.map(x => `${x.id} (${x.req}) ${x.text}`),
    still.map(x => `${x.id} (${x.req}) ${x.text}${x.on ? ' — ' + x.on : ''}`),
    tool,
  )
}

/**
 * The Stop hook's safety net: a task waits on background work, but none is in flight any more
 * (the notification was missed). Those tasks go back in work. `inFlight` undefined = unknown.
 */
export function staleWaits(s: SessionData, inFlight: readonly string[] | undefined): Task[] {
  if (!inFlight) return []
  const running = new Set(inFlight.map(x => x.toLowerCase()))
  return resumeWaiting(
    s,
    x =>
      (waitsOnBackground(x) && (x.on ? !running.has(x.on.toLowerCase()) : running.size === 0)) ||
      (running.size === 0 && waitsOnSettledTask(s, x)),
  )
}

// ---------------------------------------------------------------- the Stop decision

export type StopDecision =
  | { kind: 'allow'; notice?: string }
  | { kind: 'block'; reason: string }
  | { kind: 'release'; notice: string }

/**
 * Whether the answer may end. Mutates `s.guard`. Blocks while a request is not
 * split, a task is open or a closed request is not checked; after `limit`
 * blocks in a row with nothing changed it lets the answer end and tells the person.
 */
export function stopDecision(
  s: SessionData,
  stopHookActive: boolean,
  limit: number,
  tool: string,
  t: Strings,
  inFlight?: readonly string[],
): StopDecision {
  const stale = staleWaits(s, inFlight)
  const unparsed = s.requests.filter(r => r.status === 'new' && !tasksOf(s, r.id).length)
  const open = s.tasks.filter(x => x.status === 'open')
  const unchecked = s.requests.filter(r => {
    const ts = tasksOf(s, r.id)
    return r.status === 'new' && ts.length > 0 && ts.every(x => CLOSED.has(x.status))
  })
  const waiting = s.tasks.filter(x => x.status === 'ask' || x.status === 'block')
  const pending = s.tasks.filter(x => x.status === 'wait')

  if (!unparsed.length && !open.length && !unchecked.length) {
    s.guard = { hash: '', noprog: 0 }
    if (!waiting.length && !pending.length) return { kind: 'allow' }
    const notice = [
      ...(waiting.length ? [t.stop.waitingHead, ...waiting.map(x => taskLine(x, t))] : []),
      ...(pending.length ? [t.background.noticeHead, ...pending.map(x => taskLine(x, t) + (x.on ? ` (${x.on})` : ''))] : []),
    ]
    return { kind: 'allow', notice: notice.join('\n') }
  }

  const h = hashState(s)
  const noprog = stopHookActive && s.guard.hash === h ? s.guard.noprog + 1 : 0
  s.guard = { hash: h, noprog }

  if (noprog >= limit) {
    const left = [
      ...unparsed.map(r => t.stop.leftNotSplit(r.id, oneLine(r.text, 160))),
      ...open.map(x => t.stop.leftOpen(x.id, x.text)),
      ...unchecked.map(r => t.stop.leftUnchecked(r.id, oneLine(r.text, 160))),
    ]
    return { kind: 'release', notice: [t.stop.releasedHead, ...left].join('\n') }
  }

  const why = [t.stop.tooEarly]
  if (stale.length) {
    why.push(t.background.staleHead)
    for (const x of stale) why.push(`  ${x.id} (${x.req}): ${x.text}`)
  }
  if (unparsed.length) {
    why.push(t.stop.notSplitHead)
    for (const r of unparsed) why.push(`  ${r.id}: ${oneLine(r.text, 300)}`)
  }
  if (open.length) {
    why.push(t.stop.openHead)
    for (const x of open) why.push(`  ${x.id} (${x.req}): ${x.text}`)
  }
  if (unchecked.length) {
    why.push(t.stop.reviewHead)
    for (const r of unchecked) {
      why.push(t.stop.verbatim(r.id, r.text.slice(0, 1500)))
      for (const x of tasksOf(s, r.id)) why.push(`     ${x.id} [${t.status[x.status]}] ${x.text}`)
    }
  }
  why.push(t.stop.toolLine(tool))
  return { kind: 'block', reason: why.join('\n') }
}

// ---------------------------------------------------------------- figures for the interface

export type Counts = {
  open: number
  ask: number
  block: number
  done: number
  drop: number
  wait: number
  unparsed: number
  total: number
}

export function count(s: { requests: readonly Req[]; tasks: readonly Task[] }): Counts {
  const c: Counts = { open: 0, ask: 0, block: 0, done: 0, drop: 0, wait: 0, unparsed: 0, total: 0 }
  for (const x of s.tasks) c[TASK_STATUSES.has(x.status) ? x.status : 'open'] += 1
  for (const r of s.requests) {
    if (r.status === 'new' && !s.tasks.some(x => x.req === r.id)) c.unparsed += 1
  }
  c.total = c.open + c.ask + c.block + c.done + c.wait + c.unparsed
  return c
}

export type ReqState = 'unparsed' | 'working' | 'waiting' | 'pending' | 'review' | 'done' | 'none'

export function reqState(r: Req, ts: readonly Task[]): ReqState {
  if (r.status === 'none') return 'none'
  if (ts.length === 0) return 'unparsed'
  if (ts.some(x => x.status === 'open')) return 'working'
  if (ts.some(x => x.status === 'ask')) return 'waiting'
  if (ts.some(x => x.status === 'wait')) return 'pending'
  if (ts.some(x => x.status === 'block')) return 'waiting'
  if (r.status === 'new') return 'review'
  return 'done'
}
