// TaskGuard — every request of the person goes on a list, and the answer cannot
// end while something on it is open or not checked against the request's words.
//
//   prompt.submit          records the person's message as R#, asks the model to split it into tasks
//   tool.call (any tool)   records answers given another way: the question form, a refusal with
//                          words, a plan edited before approval — and asks the model to update the tasks
//   classic.Stop           blocks the end of the answer while something is open (gives up after N tries, and says so)
//   classic.SessionStart   after a compaction or a resume, hands the open items back to the model
//   tool `tasks`           the model's operations on the list (add, done, ask, block, drop, reopen, none, check, req, list)
//   /tg                    the pane with the list;  /taskguard  status, list, on/off, migrate, purge
//   band above the prompt  progress and counters (src/ui.tsx)

import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import {
  addRequest,
  answerReminder,
  backgroundDone,
  onBackgroundDone,
  answerRequestText,
  applyOps,
  feedbackAnswer,
  formAnswer,
  render,
  requestText,
  resumeContext,
  stampNow,
  stopDecision,
  tails,
} from '../src/core'
import type { Answer, Op, SessionData } from '../src/core'
import { strings } from '../src/i18n'
import type { Strings } from '../src/i18n'
import {
  dataDir,
  hasLegacyHooks,
  importLegacyData,
  isOff,
  loadSession,
  migrate,
  purgeData,
  removeLegacyHooks,
  saveSession,
  setOff,
} from '../src/store'
import { PANE, registerUi } from '../src/ui'

const OWN_COMMANDS = ['tg', 'taskguard'] as const
const TOOL = 'mcp__taskguard__tasks'
const OPS = ['add', 'done', 'ask', 'block', 'drop', 'wait', 'reopen', 'none', 'check', 'req', 'list'] as const

// The same references as in src/ui.tsx: state is keyed by plugin and key, so both files share it.
const snap = atom({ plugin: 'taskguard', key: 'snap' } as const, null)
const legacy = atom({ plugin: 'taskguard', key: 'legacy' } as const, false)

const TOOL_DESCRIPTION = [
  "TaskGuard: the list of the person's requests (R#) and the tasks split from them (T#) in this session.",
  'Every message of the person is recorded as R# automatically; split it into tasks right away, close each task',
  'with an honest status and a short plain-language note the person will read, and check each request against',
  'its exact words before ending the answer. Several operations in one call.',
  'ops: add {id:R#, items:[task texts]} | done/ask/block/drop {id:"T1" or "T1,T2", note} | reopen {id} |',
  'wait {id, note, on: background task id or T#} for a task that waits for a background process or another task —',
  'it is not a failure (block is only for a real failure); TaskGuard puts it back in work when that finishes |',
  'none {id:R#, note: why the message holds no task} | check {id:R#} | req {items:[text]} records a message the hook missed |',
  'list shows everything.',
].join(' ')

const TOOL_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['ops'],
  properties: {
    ops: {
      type: 'array',
      minItems: 1,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['op'],
        properties: {
          op: { type: 'string', enum: [...OPS] },
          id: { type: 'string', description: 'R# for add/none/check, T# or "T1,T2" for done/ask/block/drop/wait/reopen' },
          on: { type: 'string', description: 'for wait: the background task id, or the task (T#) it waits for' },
          items: { type: 'array', items: { type: 'string' }, description: 'task texts for add; message text for req' },
          note: { type: 'string', description: 'plain-language note the person reads; required for done/ask/block/drop/wait/none' },
        },
      },
    },
  },
} as const

// ---------------------------------------------------------------- helpers ($ passes only to these)

async function publish($: EngineInterface, s: SessionData | null): Promise<void> {
  await update($, snap, () => (s ? { requests: s.requests, tasks: s.tasks } : null)).catch(() => undefined)
}

async function notify($: EngineInterface, text: string): Promise<void> {
  try {
    await $.session.append({ message: { type: 'system', content: [{ type: 'text', text }] } })
  } catch {
    $.ui.toast(text.split('\n')[0] ?? text)
  }
}

async function inactive($: EngineInterface): Promise<boolean> {
  if (await read($, legacy)) return true
  return isOff($)
}

async function currentSession($: EngineInterface): Promise<SessionData> {
  return loadSession($, await $.session.id())
}

async function pluginVersion($: EngineInterface): Promise<string> {
  try {
    const raw = JSON.parse(await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`, { as: 'text' })) as {
      version?: unknown
    }
    return typeof raw.version === 'string' ? raw.version : '0.0.0'
  } catch {
    return '0.0.0'
  }
}

/** An MCP tool's result is its text: the engine checks the shape and refuses an object. */
function reply(text: string) {
  return { result: text, content: [{ type: 'text' as const, text }] }
}

function parseOps(input: unknown, t: Strings): Op[] | string {
  const ops = (input as { ops?: unknown } | null)?.ops
  if (!Array.isArray(ops) || ops.length === 0) return t.op.badOps
  const out: Op[] = []
  for (const raw of ops) {
    const o = raw as Record<string, unknown>
    if (!o || typeof o.op !== 'string' || !(OPS as readonly string[]).includes(o.op)) return t.op.unknownOp(JSON.stringify(raw))
    out.push({
      op: o.op as Op['op'],
      ...(typeof o.id === 'string' ? { id: o.id } : {}),
      ...(Array.isArray(o.items) ? { items: o.items.filter((x): x is string => typeof x === 'string') } : {}),
      ...(typeof o.note === 'string' ? { note: o.note } : {}),
      ...(typeof o.on === 'string' ? { on: o.on } : {}),
    })
  }
  return out
}

async function statusText($: EngineInterface, t: Strings): Promise<string> {
  const s = await currentSession($)
  const state = (await isOff($)) ? t.cmd.stateOff : (await read($, legacy)) ? t.cmd.stateLegacy : t.cmd.stateOn
  return t.cmd.status(await pluginVersion($), state, await dataDir($), s.requests.length, s.tasks.length, tails(s, t).length)
}

// ---------------------------------------------------------------- the module

export const register: Register = (on, options) => {
  const opts = options as Record<string, unknown>
  const t = strings(opts.language)
  const rawLimit = Number(opts.stopRetries ?? 2)
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.floor(rawLimit) : 2

  on('session.start', async ($, e, next) => {
    const ran = await next(e)
    // Each registration on its own: one refused (say, a name already taken) must not take the others with it.
    // The tool first — without it the model cannot keep the list at all.
    const tries: [string, () => Promise<unknown>][] = [
      [
        'tool tasks',
        () =>
          $.tool.register({
            name: 'tasks',
            description: TOOL_DESCRIPTION,
            inputSchema: TOOL_SCHEMA,
            isDeferred: false,
            title: 'TaskGuard',
            whenToUse: 'Right after each message of the person, while working on it, and before ending the answer.',
          }),
      ],
      ['/tg', () => $.command.register({ name: 'tg', description: t.cmd.tgDescription })],
      ['/taskguard', () => $.command.register({ name: 'taskguard', description: t.cmd.taskguardDescription })],
    ]
    for (const [what, run] of tries) {
      try {
        await run()
      } catch (err) {
        $.ui.log(`taskguard: could not register ${what}: ${String(err)}`)
      }
    }
    try {
      const version = await pluginVersion($)
      const { imported, updatedFrom } = await migrate($, version, t)
      const old = await hasLegacyHooks($)
      await update($, legacy, () => old)
      if (imported) await notify($, t.notice.imported(imported))
      if (updatedFrom) await notify($, t.notice.updated(updatedFrom, version))
      if (old) await notify($, t.notice.legacy)
      await publish($, await currentSession($))
    } catch (err) {
      $.ui.log(`taskguard: start failed: ${String(err)}`)
    }
    return ran
  })

  on('session.end', async ($, e, next) => {
    if (e.reason === 'clear') await publish($, null)
    return next(e)
  })

  // ---- every message of the person goes on the list
  on('prompt.submit', async ($, e, next) => {
    let context: string | null = null
    try {
      if (!(await inactive($))) {
        // A background process finished: not a request, but the tasks that waited for it go back
        // in work, and the model is told to continue them.
        const done = e.origin?.kind === 'task-notification' || e.text.includes('<task-notification>') ? backgroundDone(e.text) : null
        if (done) {
          const s = await currentSession($)
          const ctx = onBackgroundDone(s, done, TOOL, t)
          if (ctx) {
            await saveSession($, s, t)
            await publish($, s)
            context = ctx
          }
        }
        const text = requestText(
          {
            text: e.text,
            ...(e.origin ? { originKind: e.origin.kind } : {}),
            ...(e.isMeta ? { isMeta: true } : {}),
            hasAttachments: !!e.attachments?.length,
            ...(e.command ? { command: e.command.name } : {}),
          },
          OWN_COMMANDS,
          t,
        )
        if (text !== null) {
          const s = await currentSession($)
          const old = tails(s, t)
          const rid = addRequest(s, text, stampNow(new Date()))
          await saveSession($, s, t)
          await publish($, s)
          context = t.reminder(rid, TOOL, old)
        }
      }
    } catch (err) {
      $.ui.log(`taskguard: could not record the message: ${String(err)}`)
    }
    return next(context ? { ...e, context: [...(e.context ?? []), context] } : e)
  })

  // ---- the answer does not end while something is open
  on('classic.Stop', async ($, e, next) => {
    let block: string | null = null
    let notice: string | null = null
    try {
      if (!(await inactive($))) {
        const s = await currentSession($)
        if (s.requests.length) {
          const inFlight = Array.isArray(e.background_tasks) ? e.background_tasks.map(b => b.id) : undefined
          const d = stopDecision(s, e.stop_hook_active, limit, TOOL, t, inFlight)
          await saveSession($, s, t)
          if (d.kind === 'block') block = d.reason
          else if (d.notice) notice = d.notice
        }
      }
    } catch (err) {
      $.ui.log(`taskguard: stop check failed: ${String(err)}`)
    }
    if (block) return { block }
    if (notice) await notify($, notice)
    return next(e)
  })

  // ---- after a compaction or a resume the model gets the open items back
  on('classic.SessionStart', async ($, e, next) => {
    const r = await next(e)
    if (e.source !== 'compact' && e.source !== 'resume') return r
    try {
      if (await inactive($)) return r
      const s = await currentSession($)
      await publish($, s)
      const ctx = resumeContext(s, TOOL, t)
      if (ctx) return { ...r, additionalContext: [...(r.additionalContext ?? []), ctx] }
    } catch (err) {
      $.ui.log(`taskguard: resume context failed: ${String(err)}`)
    }
    return r
  })

  // ---- answers given some other way than the prompt box: the question form, a refusal with
  // a few words, a plan edited before approval. Read from the finished call, recorded as R#,
  // and the model is told — right after the result — to split it and update the tasks.
  on('tool.call', async ($, e, next) => {
    const r = await next(e)
    if (e.tool === TOOL || 'deny' in r) return r
    let context: string | null = null
    try {
      const answer: Answer | null =
        e.tool === 'AskUserQuestion' && !r.isError ? formAnswer(r.result, t) : feedbackAnswer(e.tool, r.text)
      if (answer && !(await inactive($))) {
        const s = await currentSession($)
        const old = tails(s, t)
        const rid = addRequest(s, answerRequestText(answer, t), stampNow(new Date()))
        await saveSession($, s, t)
        await publish($, s)
        context = answerReminder(rid, answer, TOOL, old, t)
      }
    } catch (err) {
      $.ui.log(`taskguard: could not record an answer: ${String(err)}`)
    }
    return context ? { ...r, context: [...(r.context ?? []), context] } : r
  })

  // ---- the model's tool. Answered here, at tool.call: it only edits TaskGuard's own list,
  // so it does not ask the person for permission on every bookkeeping step.
  on('tool.call', { tool: 'mcp__taskguard__tasks' }, async ($, e) => {
    const ops = parseOps(e, t)
    if (typeof ops === 'string') return reply(`TaskGuard: ${ops}`)
    try {
      const s = await currentSession($)
      const res = applyOps(s, ops, stampNow(new Date()), t)
      if (res.changed) {
        await saveSession($, s, t)
        await publish($, s)
      }
      return reply([...res.lines, ...(res.errors.length ? [t.op.errors, ...res.errors] : [])].join('\n') || t.op.ok)
    } catch (err) {
      return reply(t.op.failed(String(err)))
    }
  })

  registerUi(on, t)

  on('command.run', { command: 'tg' }, async $ => {
    const opened = await $.ui
      .open({ id: PANE, title: t.ui.title })
      .catch((err: unknown) => ({ isPlaced: false as const, reason: String(err) }))
    return { text: opened.isPlaced ? t.cmd.opened : t.cmd.notOpened(opened.reason) }
  })

  on('command.run', { command: 'taskguard' }, async ($, e) => {
    const [sub = 'status', arg = ''] = e.args.trim().split(/\s+/)
    try {
      switch (sub) {
        case '':
        case 'status':
          return { text: await statusText($, t) }
        case 'list':
          return { text: render(await currentSession($), true, t) }
        case 'off':
          await setOff($, true)
          return { text: t.cmd.off }
        case 'on':
          await setOff($, false)
          return { text: t.cmd.on }
        case 'migrate': {
          const { removed, backup } = await removeLegacyHooks($, t)
          const imported = await importLegacyData($, t)
          await update($, legacy, () => false)
          const lines = [
            removed.length ? t.cmd.removed(removed.join(', ')) : t.cmd.noLegacy,
            backup ? t.cmd.backup(backup) : '',
            imported ? t.cmd.imported(imported) : t.cmd.nothingToImport,
            t.cmd.oldFolder,
          ]
          return { text: lines.filter(Boolean).join('\n') }
        }
        case 'purge': {
          if (arg !== 'yes') return { text: t.cmd.purgeAsk }
          const n = await purgeData($)
          await publish($, null)
          return { text: t.cmd.purged(n) }
        }
        default:
          return { text: t.cmd.help }
      }
    } catch (err) {
      return { text: t.cmd.failed(String(err)) }
    }
  })
}
