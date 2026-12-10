// TaskGuard storage: the plugin's own data folder, migration from the Python
// version, the legacy settings hooks, and removal of the data.
//
// Layout of the data folder (CLAUDE_PLUGIN_DATA, kept across updates):
//   meta.json                 { schema, version, migratedLegacy }
//   OFF                       present = TaskGuard is switched off everywhere
//   sessions/<id>.json        one registry per session (core.SessionData)
//   sessions/<id>.md          the same as readable text

import type { EngineInterface } from 'claude-code'

import { SCHEMA, emptySession, markdown, upgrade } from './core'
import type { SessionData } from './core'
import type { Strings } from './i18n'

export type Meta = { schema: number; version: string; migratedLegacy: boolean }

let cachedDir: string | null = null

function join(...parts: string[]): string {
  return parts
    .map((p, i) => (i === 0 ? p.replace(/[\\/]+$/, '') : p.replace(/^[\\/]+|[\\/]+$/g, '')))
    .filter(Boolean)
    .join('/')
}

/** Where Claude Code's own config lives (CLAUDE_CONFIG_DIR, else ~/.claude). */
export async function configDir($: EngineInterface): Promise<string | null> {
  const custom = await $.env.get('CLAUDE_CONFIG_DIR')
  if (custom) return custom.replace(/\\/g, '/')
  const home = (await $.env.get('USERPROFILE')) || (await $.env.get('HOME'))
  return home ? join(home.replace(/\\/g, '/'), '.claude') : null
}

/** The plugin's data folder, kept across updates. Falls back to <config>/taskguard-data. */
export async function dataDir($: EngineInterface): Promise<string> {
  if (cachedDir) return cachedDir
  try {
    const env = await $.process.hookEnv()
    const d = env.CLAUDE_PLUGIN_DATA
    if (d) {
      cachedDir = d.replace(/\\/g, '/')
      return cachedDir
    }
  } catch {
    // no data folder offered: fall through
  }
  const cfg = await configDir($)
  cachedDir = join(cfg ?? '.', 'taskguard-data')
  return cachedDir
}

/** For tests: forget the cached folder. */
export function resetDirCache(): void {
  cachedDir = null
}

async function readJson($: EngineInterface, path: string): Promise<unknown> {
  try {
    if (!(await $.fs.exists(path))) return null
    return JSON.parse(await $.fs.read(path, { as: 'text' }))
  } catch {
    return null
  }
}

function safeId(id: string): string {
  return id.replace(/[^A-Za-z0-9_.-]/g, '_')
}

export async function loadSession($: EngineInterface, sid: string): Promise<SessionData> {
  const dir = await dataDir($)
  const raw = await readJson($, join(dir, 'sessions', safeId(sid) + '.json'))
  return raw ? upgrade(raw, sid) : emptySession(sid)
}

export async function saveSession($: EngineInterface, s: SessionData, t: Strings): Promise<void> {
  const dir = await dataDir($)
  const base = join(dir, 'sessions', safeId(s.session))
  await $.fs.write(base + '.json', JSON.stringify({ ...s, schema: SCHEMA }, null, 1))
  await $.fs.write(base + '.md', markdown(s, t))
}

export async function isOff($: EngineInterface): Promise<boolean> {
  return $.fs.exists(join(await dataDir($), 'OFF'))
}

export async function setOff($: EngineInterface, off: boolean): Promise<void> {
  const flag = join(await dataDir($), 'OFF')
  if (off) await $.fs.write(flag, 'TaskGuard switched off\n')
  else if (await $.fs.exists(flag)) await $.fs.remove(flag)
}

export async function readMeta($: EngineInterface): Promise<Meta | null> {
  const raw = (await readJson($, join(await dataDir($), 'meta.json'))) as Partial<Meta> | null
  if (!raw || typeof raw !== 'object') return null
  return {
    schema: typeof raw.schema === 'number' ? raw.schema : 1,
    version: typeof raw.version === 'string' ? raw.version : '0.0.0',
    migratedLegacy: raw.migratedLegacy === true,
  }
}

export async function writeMeta($: EngineInterface, m: Meta): Promise<void> {
  await $.fs.write(join(await dataDir($), 'meta.json'), JSON.stringify(m, null, 1))
}

// ---------------------------------------------------------------- migration

/** The Python version (0.x) kept its data in <config>/taskguard. */
export async function legacyDir($: EngineInterface): Promise<string | null> {
  const cfg = await configDir($)
  return cfg ? join(cfg, 'taskguard') : null
}

/**
 * Copies the Python version's registries into the data folder, upgrading them to
 * the current schema. A session already present here is left alone. The old
 * files are not touched. Answers how many sessions were imported.
 */
export async function importLegacyData($: EngineInterface, t: Strings): Promise<number> {
  const old = await legacyDir($)
  if (!old) return 0
  const oldSessions = join(old, 'sessions')
  if (!(await $.fs.exists(oldSessions))) return 0
  const dir = await dataDir($)
  let n = 0
  for (const entry of await $.fs.list(oldSessions)) {
    if (entry.kind !== 'file' || !entry.name.endsWith('.json')) continue
    const sid = entry.name.slice(0, -'.json'.length)
    const target = join(dir, 'sessions', safeId(sid) + '.json')
    if (await $.fs.exists(target)) continue
    const raw = await readJson($, join(oldSessions, entry.name))
    if (!raw) continue
    await saveSession($, upgrade(raw, sid), t)
    n += 1
  }
  if ((await $.fs.exists(join(old, 'OFF'))) && !(await isOff($))) await setOff($, true)
  return n
}

/**
 * Brings stored data up to the current schema. Schema 1 files are upgraded the
 * next time they are read (`upgrade`), so only meta changes here; later schema
 * changes add their steps below.
 */
export async function migrate(
  $: EngineInterface,
  version: string,
  t: Strings,
): Promise<{ imported: number; updatedFrom: string | null }> {
  const meta = await readMeta($)
  let imported = 0
  if (!meta || !meta.migratedLegacy) imported = await importLegacyData($, t)
  const updatedFrom = meta && meta.version !== version ? meta.version : null
  if (!meta || meta.version !== version || meta.schema !== SCHEMA || !meta.migratedLegacy) {
    await writeMeta($, { schema: SCHEMA, version, migratedLegacy: true })
  }
  return { imported, updatedFrom }
}

// ---------------------------------------------------------------- the legacy settings hooks

const LEGACY_MARKERS = ['taskguard/tg.py', 'taskguard\\tg.py', 'taskguard-view'] as const

function mentionsLegacy(text: string): boolean {
  return LEGACY_MARKERS.some(m => text.includes(m))
}

/** True while the user's settings still run the Python hooks or load the old view mod. */
export async function hasLegacyHooks($: EngineInterface): Promise<boolean> {
  const cfg = await configDir($)
  if (!cfg) return false
  const path = join(cfg, 'settings.json')
  try {
    if (!(await $.fs.exists(path))) return false
    return mentionsLegacy(await $.fs.read(path, { as: 'text' }))
  } catch {
    return false
  }
}

type HookGroup = { matcher?: string; hooks?: { command?: string }[] }

/** Pure: the settings object with the Python hooks and the old view mod's path taken out. */
export function stripLegacySettings(
  settings: Record<string, unknown>,
  t: Strings,
): { settings: Record<string, unknown>; removed: string[] } {
  const out: Record<string, unknown> = { ...settings }
  const removed: string[] = []
  const hooks = out.hooks
  if (hooks && typeof hooks === 'object') {
    const kept: Record<string, unknown> = {}
    for (const [event, groups] of Object.entries(hooks as Record<string, unknown>)) {
      if (!Array.isArray(groups)) {
        kept[event] = groups
        continue
      }
      const left = (groups as HookGroup[])
        .map(g => {
          if (!g || !Array.isArray(g.hooks)) return g
          const hs = g.hooks.filter(h => !(typeof h?.command === 'string' && mentionsLegacy(h.command)))
          if (hs.length !== g.hooks.length) removed.push(t.cmd.hookRemoved(event))
          return { ...g, hooks: hs }
        })
        .filter(g => !g || !Array.isArray(g.hooks) || g.hooks.length > 0)
      if (left.length) kept[event] = left
    }
    if (Object.keys(kept).length) out.hooks = kept
    else delete out.hooks
  }
  const env = out.env
  if (env && typeof env === 'object') {
    const e = { ...(env as Record<string, unknown>) }
    const dirs = e.CLAUDE_CODE_PLUGIN_DIRS
    if (typeof dirs === 'string' && mentionsLegacy(dirs)) {
      const sep = dirs.includes(';') || /^[A-Za-z]:[\\/]/.test(dirs) ? ';' : ':'
      const left = dirs.split(sep).filter(p => p && !mentionsLegacy(p))
      if (left.length) e.CLAUDE_CODE_PLUGIN_DIRS = left.join(sep)
      else delete e.CLAUDE_CODE_PLUGIN_DIRS
      removed.push(t.cmd.viewPathRemoved)
    }
    if (Object.keys(e).length) out.env = e
    else delete out.env
  }
  return { settings: out, removed }
}

/**
 * Takes the Python hooks and the old view mod out of the user's settings.json,
 * keeping a backup beside it. Answers what was removed.
 */
export async function removeLegacyHooks($: EngineInterface, t: Strings): Promise<{ removed: string[]; backup: string | null }> {
  const cfg = await configDir($)
  if (!cfg) return { removed: [], backup: null }
  const path = join(cfg, 'settings.json')
  if (!(await $.fs.exists(path))) return { removed: [], backup: null }
  const text = await $.fs.read(path, { as: 'text' })
  const parsed = JSON.parse(text) as Record<string, unknown>
  const { settings, removed } = stripLegacySettings(parsed, t)
  if (!removed.length) return { removed, backup: null }
  const backup = path + '.taskguard-backup'
  await $.fs.write(backup, text)
  await $.fs.write(path, JSON.stringify(settings, null, 2) + '\n')
  return { removed, backup }
}

// ---------------------------------------------------------------- removal

async function removeTree($: EngineInterface, path: string): Promise<number> {
  let n = 0
  for (const entry of await $.fs.list(path)) {
    const p = join(path, entry.name)
    if (entry.kind === 'dir') n += await removeTree($, p)
    else {
      await $.fs.remove(p)
      n += 1
    }
  }
  await $.fs.remove(path)
  return n
}

/** Deletes everything TaskGuard keeps in its data folder. Answers the number of files removed. */
export async function purgeData($: EngineInterface): Promise<number> {
  const dir = await dataDir($)
  if (!(await $.fs.exists(dir))) return 0
  return removeTree($, dir)
}
