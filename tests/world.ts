// A small world beneath the plugin for tests: an in-memory disk, the data folder,
// a home folder, a session id and the registrations the mod makes at start.

import { mock, test } from 'claude-code/testing'

type Body = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
export type On = Parameters<Body>[1]
export type Engine = Parameters<Body>[0]

export const HOME = '/home/u'
export const DATA = '/data/taskguard'

/** The engine resolves `/data/x` to `C:\\data\\x` on Windows: compare paths in one spelling. */
export const norm = (p: string) => p.replace(/\\/g, '/').replace(/^[A-Za-z]:/, '').replace(/\/$/, '')

export function world(on: On, files: Map<string, string>, sessionId = 'S1', skip: readonly string[] = []) {
  const isDir = (p: string) => [...files.keys()].some(k => k.startsWith(norm(p) + '/'))
  on('fs.exists', (_, e) => ({ value: files.has(norm(e.path)) || isDir(e.path) }))
  on('fs.read', (_, e) => {
    if (norm(e.path).endsWith('/.claude-plugin/plugin.json')) return { value: '{"version":"1.0.0"}' }
    const v = files.get(norm(e.path))
    if (v === undefined) throw new Error('ENOENT ' + e.path)
    return { value: v }
  })
  on('fs.write', (_, e) => {
    files.set(norm(e.path), e.text)
    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    files.delete(norm(e.path))
    return { value: undefined }
  })
  on('fs.list', (_, e) => {
    const base = norm(e.path) + '/'
    const names = new Map<string, 'file' | 'dir'>()
    for (const k of files.keys()) {
      if (!k.startsWith(base)) continue
      const rest = k.slice(base.length)
      const [head, ...more] = rest.split('/')
      if (head) names.set(head, more.length ? 'dir' : 'file')
    }
    return { value: [...names].map(([name, kind]) => ({ name, kind, size: 0, mtimeMs: 0, isLink: false })) }
  })
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_DATA: DATA } }))
  mock.env(on, { HOME })
  on('session.id', () => ({ value: sessionId }))
  if (!skip.includes('command.register')) on('command.register', (_, e) => ({ value: { command: e.name } }))
  if (!skip.includes('tool.register')) on('tool.register', () => ({ value: { tool: 'mcp__taskguard__tasks' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('prompt.submit', (_, e) => ({ text: e.text, ...(e.context ? { context: e.context } : {}) }))
  on('classic.Stop', () => ({}))
  on('classic.SessionStart', () => ({}))
  return mock.session(on)
}

/** The person types `text` and presses Enter. */
export function say($: Engine, text: string) {
  return $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } } as never)
}

/** The person runs `/command args`. */
export function cmd($: Engine, command: string, args = '') {
  return $.command.run({ command, args, origin: { kind: 'composer' }, presentation: 'text' } as never)
}
