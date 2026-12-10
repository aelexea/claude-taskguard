import { expect, test } from 'claude-code/testing'

import { en } from '../src/i18n'
import { ru } from '../src/locales/ru'
import { DATA, HOME, cmd, say, world } from './world'

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const TOOL = 'mcp__taskguard__tasks'
const reg = (files: Map<string, string>, sid = 'S1') =>
  JSON.parse(files.get(`${DATA}/sessions/${sid}.json`) ?? 'null') as {
    requests: { id: string; text: string; status: string }[]
    tasks: { id: string; status: string; note: string }[]
  } | null

test('a message is recorded and the model is told to split it', async ($, on) => {
  const files = new Map<string, string>()
  world(on, files)
  await $.session.start(START)

  const r = await say($, 'Write the report and also fix the README')
  expect(r.context?.some(c => c.includes('recorded as R1'))).toBe(true)
  expect(r.context?.some(c => c.includes(TOOL))).toBe(true)
  expect(reg(files)?.requests[0]?.text).toBe('Write the report and also fix the README')
  expect(files.get(`${DATA}/sessions/S1.md`)).toContain('R1')

  // the app's own notifications are not requests
  await say($, '<task-notification>\nmods loaded\n</task-notification>')
  expect(reg(files)?.requests.length).toBe(1)
})

test('the tool edits the list; the answer cannot end until all is closed and checked', async ($, on) => {
  const files = new Map<string, string>()
  const session = world(on, files)
  await $.session.start(START)
  await say($, 'Do X and Y')

  const blocked = await $.classic.Stop({ stop_hook_active: false })
  expect(blocked.block).toContain(en.stop.notSplitHead)

  const added = await $.tool.call({ tool: TOOL, ops: [{ op: 'add', id: 'R1', items: ['X', 'Y'] }] } as never)
  expect(JSON.stringify(added)).toContain(en.op.added('T1, T2'))

  expect((await $.classic.Stop({ stop_hook_active: true })).block).toContain(en.stop.openHead)

  await $.tool.call({
    tool: TOOL,
    ops: [
      { op: 'done', id: 'T1', note: 'Did X' },
      { op: 'ask', id: 'T2', note: 'Send an example for Y' },
    ],
  } as never)
  expect((await $.classic.Stop({ stop_hook_active: true })).block).toContain(en.stop.verbatim('R1', 'Do X and Y'))

  await $.tool.call({ tool: TOOL, ops: [{ op: 'check', id: 'R1' }] } as never)
  const ok = await $.classic.Stop({ stop_hook_active: true })
  expect(ok.block).toBeUndefined()
  // the person is told what waits for them
  expect(JSON.stringify(session.appended())).toContain('Send an example for Y')

  // the next message carries the tail
  const next = await say($, 'here is the example')
  expect(next.context?.some(c => c.includes(`T2 (R1) [${en.status.ask}]`))).toBe(true)
})

test('after the limit the answer may end, and the person sees what was left open', async ($, on) => {
  const files = new Map<string, string>()
  const session = world(on, files)
  await $.session.start(START)
  await say($, 'do Z')
  expect((await $.classic.Stop({ stop_hook_active: false })).block).toBeTruthy()
  expect((await $.classic.Stop({ stop_hook_active: true })).block).toBeTruthy()
  const third = await $.classic.Stop({ stop_hook_active: true })
  expect(third.block).toBeUndefined()
  expect(JSON.stringify(session.appended())).toContain(en.stop.leftNotSplit('R1', 'do Z'))
})

test('after a compaction the open items go back to the model', async ($, on) => {
  const files = new Map<string, string>()
  world(on, files)
  await $.session.start(START)
  await say($, 'do W')
  await $.tool.call({ tool: TOOL, ops: [{ op: 'add', id: 'R1', items: ['W'] }] } as never)
  const r = await $.classic.SessionStart({ source: 'compact' })
  expect(r.additionalContext?.join('\n')).toContain(`T1 (R1) [${en.status.open}] W`)
  const fresh = await $.classic.SessionStart({ source: 'startup' })
  expect(fresh.additionalContext).toBeUndefined()
})

test('off switches recording and blocking off everywhere; on brings them back', async ($, on) => {
  const files = new Map<string, string>()
  world(on, files)
  await $.session.start(START)
  await cmd($, 'taskguard', 'off')
  await say($, 'do not record this')
  expect(reg(files)).toBeNull()
  expect((await $.classic.Stop({ stop_hook_active: false })).block).toBeUndefined()
  await cmd($, 'taskguard', 'on')
  await say($, 'record this')
  expect(reg(files)?.requests.length).toBe(1)
})

test("first start imports the Python version's data; old hooks keep the mod passive until migrate", async ($, on) => {
  const files = new Map<string, string>()
  files.set(
    `${HOME}/.claude/taskguard/sessions/OLD.json`,
    JSON.stringify({ session: 'OLD', requests: [{ id: 'R1', text: 'old one', status: 'new', note: '' }], tasks: [] }),
  )
  const settings = {
    theme: 'dark',
    env: { CLAUDE_CODE_PLUGIN_DIRS: 'C:/Users/u/.claude/mods/taskguard-view', OTHER: '1' },
    hooks: {
      UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'python "C:/Users/u/.claude/taskguard/tg.py" hook-prompt' }] }],
      Stop: [
        { hooks: [{ type: 'command', command: 'python "C:/Users/u/.claude/taskguard/tg.py" hook-stop' }] },
        { hooks: [{ type: 'command', command: 'echo mine' }] },
      ],
    },
  }
  files.set(`${HOME}/.claude/settings.json`, JSON.stringify(settings))
  const session = world(on, files)
  await $.session.start(START)

  expect(reg(files, 'OLD')?.requests[0]?.text).toBe('old one')
  expect(JSON.stringify(session.appended())).toContain('/taskguard migrate')

  // passive while the old hooks run: nothing recorded twice
  await say($, 'new one')
  expect(reg(files)).toBeNull()

  const out = await cmd($, 'taskguard', 'migrate')
  expect(JSON.stringify(out)).toContain('Removed from settings.json')
  const after = JSON.parse(files.get(`${HOME}/.claude/settings.json`) ?? '{}') as typeof settings
  expect(JSON.stringify(after)).not.toContain('tg.py')
  expect(JSON.stringify(after)).not.toContain('taskguard-view')
  expect(JSON.stringify(after)).toContain('echo mine')
  expect(after.env.OTHER).toBe('1')
  expect(after.theme).toBe('dark')
  expect(files.get(`${HOME}/.claude/settings.json.taskguard-backup`)).toContain('tg.py')

  await say($, 'now record it')
  expect(reg(files)?.requests[0]?.text).toBe('now record it')
})

test('an update is noticed once; purge deletes the data only when confirmed', async ($, on) => {
  const files = new Map<string, string>()
  files.set(`${DATA}/meta.json`, JSON.stringify({ schema: 2, version: '0.9.0', migratedLegacy: true }))
  const session = world(on, files)
  await $.session.start(START)
  expect(JSON.stringify(session.appended())).toContain(en.notice.updated('0.9.0', '1.0.0'))
  expect(files.get(`${DATA}/meta.json`)).toContain('"1.0.0"')

  await say($, 'something')
  const ask = await cmd($, 'taskguard', 'purge')
  expect(JSON.stringify(ask)).toContain('purge yes')
  expect(reg(files)).not.toBeNull()
  await cmd($, 'taskguard', 'purge yes')
  expect([...files.keys()].some(k => k.startsWith(DATA))).toBe(false)
})

test('a refused command name does not cost the tool', async ($, on) => {
  const registered: string[] = []
  on('command.register', (_, e) => {
    if (e.name === 'taskguard') throw new Error('"/taskguard" refused: it is the plugin\'s /taskguard:taskguard')
    registered.push('/' + e.name)
    return { value: { command: e.name } }
  })
  on('tool.register', (_, e) => {
    registered.push('tool ' + e.name)
    return { value: { tool: 'mcp__taskguard__tasks' } }
  })
  world(on, new Map(), 'S1', ['command.register', 'tool.register'])
  await $.session.start(START)
  expect(registered).toContain('tool tasks')
  expect(registered).toContain('/tg')
})

test('answers in the form, refusals with words and edited plans go on the list', async ($, on) => {
  const files = new Map<string, string>()
  on('tool.call', (_, e) => {
    if (e.tool === 'AskUserQuestion') {
      return {
        result: { questions: [], answers: { 'Publish it openly?': 'Yes, public' }, response: 'and add the MIT license' },
        text: 'answered',
      }
    }
    if (e.tool === 'Bash') {
      return {
        result: 'refused',
        isError: true,
        text: "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). To tell you how to proceed, the user said:\nleave the docs folder alone",
      }
    }
    return { result: 'ok', text: 'ok' }
  })
  world(on, files)
  await $.session.start(START)
  await say($, 'Publish the project')
  await $.tool.call({
    tool: TOOL,
    ops: [{ op: 'add', id: 'R1', items: ['Publish'] }, { op: 'ask', id: 'T1', note: 'Public or private?' }],
  } as never)

  const asked = await $.tool.call({ tool: 'AskUserQuestion', questions: [] } as never)
  expect(asked.context?.join('\n')).toContain('recorded as R2')
  expect(asked.context?.join('\n')).toContain(`T1 (R1) [${en.status.ask}] Publish`)
  expect(reg(files)?.requests[1]?.text).toContain('«Publish it openly?» → Yes, public')
  expect(reg(files)?.requests[1]?.text).toContain(en.answer.own('and add the MIT license'))
  // until the answer is split, the answer cannot end
  expect((await $.classic.Stop({ stop_hook_active: false })).block).toContain('R2')

  const refused = await $.tool.call({ tool: 'Bash', command: 'rm -r docs' } as never)
  expect(refused.context?.join('\n')).toContain('recorded as R3')
  expect(reg(files)?.requests[2]?.text).toBe(`[${en.answer.label.refusal}] Bash: leave the docs folder alone`)

  // an ordinary call records nothing and adds no reminder
  const plain = await $.tool.call({ tool: 'Read', file_path: 'x' } as never)
  expect(plain.context).toBeUndefined()
  expect(reg(files)?.requests.length).toBe(3)
})

test('with language ru the model and the person get the Russian phrases', { options: { language: 'ru' } }, async ($, on) => {
  const files = new Map<string, string>()
  world(on, files)
  await $.session.start(START)
  const r = await say($, 'do X')
  expect(r.context?.join('\n')).toContain(ru.reminder('R1', TOOL, []).split('\n')[0] ?? '')
  expect((await $.classic.Stop({ stop_hook_active: false })).block).toContain(ru.stop.notSplitHead)
})

test('a background process finishing puts its waiting tasks back in work and tells the model', async ($, on) => {
  const files = new Map<string, string>()
  world(on, files)
  await $.session.start(START)
  await say($, 'Build in the background, then deploy')
  await $.tool.call({
    tool: TOOL,
    ops: [
      { op: 'add', id: 'R1', items: ['build', 'deploy'] },
      { op: 'wait', id: 'T1', on: 'b77', note: 'building in the background' },
      { op: 'wait', id: 'T2', on: 'T1', note: 'needs the build' },
      { op: 'check', id: 'R1' },
    ],
  } as never)
  // waiting is not a failure: the answer may end while the process runs
  expect((await $.classic.Stop({ stop_hook_active: false, background_tasks: [{ id: 'b77', type: 'shell', status: 'running', description: 'build' }] } as never)).block).toBeUndefined()

  const r = await say($, '<task-notification>\n<task-id>b77</task-id>\n<status>completed</status>\n</task-notification>')
  expect(reg(files)?.requests.length).toBe(1) // the notification is not a request
  expect(r.context?.join('\n')).toContain('b77 (completed)')
  expect(reg(files)?.tasks.map(x => x.status).join(',')).toBe('open,wait')
  // the resumed task must be finished before the answer ends
  expect((await $.classic.Stop({ stop_hook_active: false, background_tasks: [] } as never)).block).toContain(en.stop.openHead)
  const out = await $.tool.call({ tool: TOOL, ops: [{ op: 'done', id: 'T1', note: 'built' }] } as never)
  expect(JSON.stringify(out)).toContain('back in work')
  expect(reg(files)?.tasks.map(x => x.status).join(',')).toBe('done,open')
})

test('a missed notification: the answer cannot end while a wait has no running process', async ($, on) => {
  const files = new Map<string, string>()
  world(on, files)
  await $.session.start(START)
  await say($, 'Run the slow job and summarise it')
  await $.tool.call({
    tool: TOOL,
    ops: [{ op: 'add', id: 'R1', items: ['slow job'] }, { op: 'wait', id: 'T1', on: 'job1', note: 'running' }, { op: 'check', id: 'R1' }],
  } as never)
  const d = await $.classic.Stop({ stop_hook_active: false, background_tasks: [] } as never)
  expect(d.block).toContain(en.background.staleHead)
  expect(reg(files)?.tasks[0]?.status).toBe('open')
})
