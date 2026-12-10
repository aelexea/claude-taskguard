// TaskGuard interface: the band above the prompt and the pane with the session's list.
// Reads the registry from the `snap` atom, which the hooks module keeps current.

import { atom, read, update } from 'claude-code'
import type { Register } from 'claude-code'

import { count, oneLine, reqState } from './core'
import type { Req as TgRequest, ReqState, Task as TgTask, TaskStatus as TgStatus } from './core'
import type { Strings } from './i18n'

export const PANE = 'taskguard'

const snap = atom({ plugin: 'taskguard', key: 'snap' } as const, null)
const expanded = atom({ plugin: 'taskguard', key: 'expanded' } as const, [])

type Kind = TgStatus
// Icon colours (an SVG knows no theme): mid saturation, readable on dark and light alike.
const HEX: Record<Kind, string> = {
  done: '#3FB950',
  open: '#E0A526',
  ask: '#58A6FF',
  block: '#F2645A',
  drop: '#8B949E',
  wait: '#A371F7',
}
// Text colours are theme keys, so they follow the light/dark theme.
const TONE: Record<Kind, string> = {
  done: 'success',
  open: 'warning',
  ask: 'suggestion',
  block: 'error',
  drop: 'inactive',
  wait: 'planMode',
}
const GLYPH: Record<Kind, string> = { done: '✓', open: '○', ask: '?', block: '✕', drop: '–', wait: '◷' }

function kindOf(t: TgTask): Kind {
  return t.status in HEX ? t.status : 'open'
}

const REQ_TONE: Record<ReqState, string> = {
  unparsed: 'warning',
  working: 'warning',
  waiting: 'suggestion',
  pending: 'planMode',
  review: 'warning',
  done: 'success',
  none: 'inactive',
}

// ---------------------------------------------------------------- icons (SVG)

function iconSvg(kind: Kind, px: number): string {
  const c = HEX[kind]
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 16 16">`
  switch (kind) {
    case 'done':
      return `${open}<circle cx="8" cy="8" r="7.5" fill="${c}"/><path d="M4.6 8.3l2.2 2.2 4.6-4.8" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
    case 'open':
      return `${open}<circle cx="8" cy="8" r="6.4" fill="none" stroke="${c}" stroke-width="2"/><circle cx="8" cy="8" r="2.2" fill="${c}"/></svg>`
    case 'ask':
      return `${open}<circle cx="8" cy="8" r="7.5" fill="${c}"/><path d="M6.1 6.2a1.95 1.95 0 1 1 2.7 1.8c-.55.25-.8.6-.8 1.15v.35" fill="none" stroke="#fff" stroke-width="1.6" stroke-linecap="round"/><circle cx="8" cy="11.7" r="1" fill="#fff"/></svg>`
    case 'block':
      return `${open}<circle cx="8" cy="8" r="7.5" fill="${c}"/><path d="M5.5 5.5l5 5M10.5 5.5l-5 5" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/></svg>`
    case 'drop':
      return `${open}<circle cx="8" cy="8" r="6.4" fill="none" stroke="${c}" stroke-width="1.6"/><path d="M5.2 8h5.6" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/></svg>`
    case 'wait':
      // an hourglass in a ring: waiting for a process, not a failure
      return `${open}<circle cx="8" cy="8" r="7.5" fill="${c}"/><path d="M5.6 4.4h4.8M5.6 11.6h4.8M6.1 4.6c0 2 3.8 2.2 3.8 3.4S6.1 9.4 6.1 11.4M9.9 4.6c0 2-3.8 2.2-3.8 3.4s3.8 1.4 3.8 3.4" fill="none" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`
  }
}

/** Progress ring: the done share in green, a tick in the middle once everything is done. */
function ringSvg(done: number, total: number, px: number): string {
  const r = 6.5
  const len = 2 * Math.PI * r
  const frac = total > 0 ? Math.min(1, done / total) : 0
  const full = total > 0 && done >= total
  const dash = (len * frac).toFixed(2)
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 16 16">` +
    `<circle cx="8" cy="8" r="${r}" fill="none" stroke="#8B949E" stroke-opacity=".35" stroke-width="2.4"/>` +
    (frac > 0
      ? `<circle cx="8" cy="8" r="${r}" fill="none" stroke="${HEX.done}" stroke-width="2.4" stroke-linecap="round" ` +
        `stroke-dasharray="${dash} ${len.toFixed(2)}" transform="rotate(-90 8 8)"/>`
      : '') +
    (full ? `<path d="M5.4 8.2l1.8 1.8 3.5-3.7" fill="none" stroke="${HEX.done}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>` : '') +
    `</svg>`
  )
}


export function registerUi(on: Parameters<Register>[0], t: Strings): void {
  const TITLE = t.ui.title
  // ================================================================ the band above the prompt
  // Always ONE row: nothing wraps. Short of room, «now: …» goes first, then the counters'
  // words (the icon and the number stay).
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const s = await read($, snap)
    if (e.props.hasSurvey || !s || s.requests.length === 0) return next(e)

    const els = $.ui.resolve(e)
    const { Box, Button, Text } = els
    const Svg = 'Svg' in els ? els.Svg : undefined
    const c = count(s)
    const cols = e.props.bodyColumns || 100
    const showNow = cols >= 90
    const showWords = cols >= 56
    const current = s.tasks.find(t => kindOf(t) === 'open')
    const inWork = c.open + c.unparsed
    const allDone = inWork === 0 && c.ask === 0 && c.block === 0 && c.wait === 0

    const chip = (kind: Kind, n: number, word: string, strong = false) => (
      <Box flexDirection="row" gap="xs" alignItems="center" flexShrink={0}>
        {Svg ? (
          <Svg source={iconSvg(kind, 12)} alt={t.ui.word[kind]} width={12} height={12} />
        ) : (
          <Text color={TONE[kind]}>{GLYPH[kind]}</Text>
        )}
        <Text color={TONE[kind]} bold={strong} wrap="truncate-end">
          {showWords ? `${n} ${word}` : `${n}`}
        </Text>
      </Box>
    )

    return (
      <Box flexDirection="row" gap="md" alignItems="center" width="100%" overflow="hidden">
        <Box flexDirection="row" gap="sm" alignItems="center" flexShrink={0}>
          {Svg ? (
            <Svg source={ringSvg(c.done, c.total, 16)} alt={t.ui.band.ringAlt(c.done, c.total)} width={16} height={16} />
          ) : null}
          <Text bold wrap="truncate-end">
            {t.ui.band.tasks}
          </Text>
          <Text dimColor tabular wrap="truncate-end">
            {`${c.done}/${c.total}`}
          </Text>
        </Box>
        {allDone ? (
          <Box flexShrink={0}>
            <Text color="success" wrap="truncate-end">
              {t.ui.band.allDone}
            </Text>
          </Box>
        ) : null}
        {c.ask > 0 ? chip('ask', c.ask, t.ui.band.waiting(c.ask), true) : null}
        {c.block > 0 ? chip('block', c.block, t.ui.band.failed) : null}
        {c.wait > 0 ? chip('wait', c.wait, t.ui.band.pending) : null}
        {inWork > 0 ? chip('open', inWork, t.ui.band.inWork) : null}
        <Box flexGrow={1} flexShrink={1} minWidth={0}>
          {showNow && current ? (
            <Text dimColor wrap="truncate-end">
              {t.ui.band.now(oneLine(current.text, 200))}
            </Text>
          ) : null}
        </Box>
        <Box flexShrink={0}>
          <Button key="tg-open" plain onPress={() => $.ui.open({ id: PANE, title: TITLE })}>
            <Text color="suggestion" wrap="truncate-end">
              {showWords ? t.ui.band.list : '›'}
            </Text>
          </Button>
        </Box>
      </Box>
    )
  })

  // ================================================================ the pane
  // In order of importance: what needs the person → what failed → what is in progress → what is done.
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const els = $.ui.resolve(e)
    const { Box, Button, Text, Progress } = els
    const Svg = 'Svg' in els ? els.Svg : undefined
    const s = await read($, snap)
    const opened = new Set(await read($, expanded))

    if (!s || s.requests.length === 0) {
      return (
        <Box flexDirection="column" padding="md" gap="sm" alignItems="center">
          {Svg ? <Svg source={ringSvg(0, 0, 40)} alt={t.ui.pane.emptyAlt} width={40} height={40} /> : null}
          <Text dimColor>{t.ui.pane.empty}</Text>
          <Text dimColor size="caption">
            {t.ui.pane.emptyHint}
          </Text>
        </Box>
      )
    }

    const c = count(s)
    const icon = (kind: Kind, px: number) =>
      Svg ? (
        <Svg source={iconSvg(kind, px)} alt={t.ui.word[kind]} width={px} height={px} />
      ) : (
        <Text color={TONE[kind]} bold>
          {GLYPH[kind]}
        </Text>
      )

    const sectionTitle = (text: string, n: number, tone?: string) => (
      <Box flexDirection="row" gap="sm" alignItems="center">
        <Text size="heading" weight="bold" color={tone}>
          {text}
        </Text>
        <Text size="heading" dimColor tabular>
          {n}
        </Text>
      </Box>
    )

    // a task row; urgent — for «needs you» / «could not do»: the note larger and whole
    const taskRow = (t: TgTask, urgent = false) => {
      const k = kindOf(t)
      const faded = k === 'done' || k === 'drop'
      return (
        <Box flexDirection="row" gap="sm" alignItems="flex-start">
          {icon(k, 14)}
          <Box flexDirection="column" flexShrink={1} gap={0}>
            <Text weight="medium" strikethrough={k === 'drop'} dimColor={faded && !urgent}>
              {t.text}
            </Text>
            {t.note ? (
              urgent ? (
                <Text color={TONE[k]}>{t.note}</Text>
              ) : (
                <Text size="caption" dimColor maxLines={2}>
                  {t.note}
                </Text>
              )
            ) : null}
          </Box>
        </Box>
      )
    }

    const asks = s.tasks.filter(t => kindOf(t) === 'ask')
    const blocks = s.tasks.filter(t => kindOf(t) === 'block')
    const numbered = s.requests.map((r, i) => ({ r, n: i + 1, ts: s.tasks.filter(t => t.req === r.id) }))
    const live = numbered.filter(x => !['done', 'none'].includes(reqState(x.r, x.ts))).reverse()
    const settled = numbered.filter(x => ['done', 'none'].includes(reqState(x.r, x.ts))).reverse()

    const meta = (n: number, r: TgRequest, ts: TgTask[]) => {
      const doneN = ts.filter(t => kindOf(t) === 'done').length
      return `#${n}${r.ts ? ' · ' + r.ts.slice(11, 16) : ''}${ts.length ? ` · ${doneN}/${ts.length}` : ''}`
    }

    // the card of a message not closed yet: its heading is the message's own text
    const liveCard = (x: { r: TgRequest; n: number; ts: TgTask[] }) => {
      const st = reqState(x.r, x.ts)
      const lab = { text: t.ui.reqState[st], tone: REQ_TONE[st] }
      return (
        <Box
          flexDirection="column"
          gap="sm"
          borderStyle="round"
          borderColor={st === 'waiting' ? 'suggestion' : 'warning'}
          paddingX="md"
          paddingY="sm"
        >
          <Box flexDirection="column" gap={0}>
            <Text weight="semibold" maxLines={3}>
              {oneLine(x.r.text, 400)}
            </Text>
            <Box flexDirection="row" gap="sm">
              <Text size="caption" color={lab.tone} weight="medium">
                {lab.text}
              </Text>
              <Text size="caption" dimColor tabular>
                {meta(x.n, x.r, x.ts)}
              </Text>
            </Box>
          </Box>
          {x.ts.length > 0 ? (
            <Box flexDirection="column" gap="sm">
              {x.ts.map(t => taskRow(t))}
            </Box>
          ) : (
            <Text size="caption" color="warning">
              {t.ui.pane.notSplit}
            </Text>
          )}
        </Box>
      )
    }

    // the row of a finished message: no frame, expands when pressed
    const doneRow = (x: { r: TgRequest; n: number; ts: TgTask[] }) => {
      const isOpen = opened.has(x.r.id)
      const st = reqState(x.r, x.ts)
      const toggle = () =>
        update($, expanded, ids => (ids.includes(x.r.id) ? ids.filter(v => v !== x.r.id) : [...ids, x.r.id]))
      return (
        <Box flexDirection="column" gap="xs" paddingX="sm">
          <Box flexDirection="row" gap="sm" alignItems="center" width="100%">
            {st === 'none' ? icon('drop', 14) : icon('done', 14)}
            <Box flexGrow={1} flexShrink={1} minWidth={0}>
              <Text dimColor wrap="truncate-end">
                {oneLine(x.r.text, 160)}
              </Text>
            </Box>
            <Box flexShrink={0}>
              <Text size="caption" dimColor tabular>
                {st === 'none' ? t.ui.pane.question : meta(x.n, x.r, x.ts).replace(/^#\d+ · /, '')}
              </Text>
            </Box>
            <Box flexShrink={0}>
              <Button key={'tg-card-' + x.r.id} plain onPress={toggle}>
                <Text size="caption" color="suggestion">
                  {isOpen ? '▾' : '▸'}
                </Text>
              </Button>
            </Box>
          </Box>
          {isOpen ? (
            <Box flexDirection="column" gap="xs" marginLeft="lg">
              {x.r.text.length > 160 ? (
                <Text size="caption" italic dimColor maxLines={6}>
                  {oneLine(x.r.text, 800)}
                </Text>
              ) : null}
              {st === 'none' && x.r.note ? (
                <Text size="caption" dimColor>
                  {x.r.note}
                </Text>
              ) : null}
              {x.ts.map(t => taskRow(t))}
            </Box>
          ) : null}
        </Box>
      )
    }

    return (
      <Box flexDirection="column" gap="lg" padding="sm">
        {/* 1. needs you */}
        {asks.length > 0 ? (
          <Box flexDirection="column" gap="sm" borderStyle="round" borderColor="suggestion" paddingX="md" paddingY="sm">
            {sectionTitle(t.ui.pane.needYou, asks.length, 'suggestion')}
            {asks.map(t => taskRow(t, true))}
          </Box>
        ) : null}

        {/* 2. could not do */}
        {blocks.length > 0 ? (
          <Box flexDirection="column" gap="sm" borderStyle="round" borderColor="error" paddingX="md" paddingY="sm">
            {sectionTitle(t.ui.pane.failed, blocks.length, 'error')}
            {blocks.map(t => taskRow(t, true))}
          </Box>
        ) : null}

        {/* the totals in one row */}
        <Box flexDirection="column" gap="xs" width="100%">
          <Box width="100%">
            <Progress
              label={t.ui.pane.progress}
              value={c.done}
              max={Math.max(1, c.total)}
              valueText={t.ui.pane.progressText(c.done, c.total)}
              color={HEX.done}
            />
          </Box>
          <Box flexDirection="row" gap="md" flexWrap="wrap">
            {c.open + c.unparsed > 0 ? (
              <Text size="caption" color="warning">{t.ui.pane.inWorkN(c.open + c.unparsed)}</Text>
            ) : null}
            {c.ask > 0 ? <Text size="caption" color="suggestion">{t.ui.pane.waitingN(c.ask)}</Text> : null}
            {c.block > 0 ? <Text size="caption" color="error">{t.ui.pane.failedN(c.block)}</Text> : null}
            {c.wait > 0 ? <Text size="caption" color={TONE.wait}>{t.ui.pane.pendingN(c.wait)}</Text> : null}
            <Text size="caption" color="success">{t.ui.pane.doneN(c.done)}</Text>
          </Box>
        </Box>

        {/* 3. now */}
        {live.length > 0 ? (
          <Box flexDirection="column" gap="sm">
            {sectionTitle(t.ui.pane.now, live.length)}
            {live.map(liveCard)}
          </Box>
        ) : null}

        {/* 4. done */}
        {settled.length > 0 ? (
          <Box flexDirection="column" gap="sm">
            {sectionTitle(t.ui.pane.done, settled.length, 'success')}
            {settled.slice(0, 60).map(doneRow)}
          </Box>
        ) : null}
      </Box>
    )
  })
}
