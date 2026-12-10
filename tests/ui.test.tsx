import { expect, test } from 'claude-code/testing'

import { en } from '../src/i18n'
import { say, world } from './world'

const TOOL = 'mcp__taskguard__tasks'
const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const

const BAND = {
  plugin: 'taskguard',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 3,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 3 },
    view: {},
  },
} as const

const PANE = {
  plugin: 'taskguard',
  component: 'Pane',
  requestId: 'taskguard',
  props: {
    title: en.ui.title,
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 },
    view: {},
  },
} as const

const exact = (s: string) => new RegExp('^' + s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$')

test("band and pane draw the session's list on every surface", async ($, on) => {
  world(on, new Map())
  await $.session.start(START)
  await say($, 'Make a.txt and also run the tests')
  await $.tool.call({
    tool: TOOL,
    ops: [
      { op: 'add', id: 'R1', items: ['make a.txt', 'run the tests', 'update the README'] },
      { op: 'done', id: 'T1', note: 'made it and checked' },
      { op: 'ask', id: 'T2', note: 'which tests?' },
    ],
  } as never)
  await say($, 'ok')
  await $.tool.call({ tool: TOOL, ops: [{ op: 'none', id: 'R2', note: 'a confirmation' }] } as never)

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const band = await $.ui.mount({ ...BAND, surface })
    expect((await band.find({ type: 'Text', text: /^1\/3$/ }))?.text).toBe('1/3')
    expect((await band.find({ type: 'Text', text: exact(`1 ${en.ui.band.waiting(1)}`) }))?.text).toBe(`1 ${en.ui.band.waiting(1)}`)
    expect((await band.find({ type: 'Text', text: exact(`1 ${en.ui.band.inWork}`) }))?.text).toBe(`1 ${en.ui.band.inWork}`)
    expect((await band.find({ type: 'Text', text: /^now: / }))?.text).toBe(en.ui.band.now('update the README'))
    await band.unmount()

    // a narrow window: «now» goes, the counters keep their numbers — the row never breaks
    const narrow = await $.ui.mount({ ...BAND, surface, props: { ...BAND.props, bodyColumns: 40 } })
    expect(await narrow.find({ type: 'Text', text: /^now: / })).toBeFalsy()
    expect(await narrow.find({ type: 'Text', text: exact(`1 ${en.ui.band.inWork}`) })).toBeFalsy()
    await narrow.unmount()

    const pane = await $.ui.mount({ ...PANE, surface })
    expect(await pane.find({ type: 'Text', text: exact(en.ui.pane.needYou) })).toBeTruthy()
    expect(await pane.find({ type: 'Text', text: exact(en.ui.pane.now) })).toBeTruthy()
    expect(await pane.find({ type: 'Text', text: exact(en.ui.pane.done) })).toBeTruthy()
    expect(await pane.find({ type: 'Text', text: /update the README/ })).toBeTruthy()
    expect(await pane.find({ type: 'Text', text: /which tests\?/ })).toBeTruthy()
    expect(await pane.find({ type: 'Text', text: /also run the tests/ })).toBeTruthy()
    // a finished row is folded: its note shows only after the arrow is pressed
    expect(await pane.find({ type: 'Text', text: /^a confirmation$/ })).toBeFalsy()
    await pane.press({ key: 'tg-card-R2' })
    expect((await pane.find({ type: 'Text', text: /^a confirmation$/ }))?.text).toBe('a confirmation')
    await pane.press({ key: 'tg-card-R2' }) // fold back: the state outlives the surface
    await pane.unmount()
  }
})

test('no list yet: no band, and the pane says so', async ($, on) => {
  world(on, new Map(), 'EMPTY')
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return <Text>engine</Text>
  })
  await $.session.start(START)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await band.find({ type: 'Text' }))?.text).toBe('engine')
  await band.unmount()
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pane.find({ type: 'Text', text: exact(en.ui.pane.empty) })).toBeTruthy()
  await pane.unmount()
})

test('the band and the pane show waiting tasks apart from failures', async ($, on) => {
  world(on, new Map(), 'W')
  await $.session.start(START)
  await say($, 'build in the background, then deploy')
  await $.tool.call({
    tool: TOOL,
    ops: [{ op: 'add', id: 'R1', items: ['build', 'deploy'] }, { op: 'wait', id: 'T1,T2', on: 'b1', note: 'building' }],
  } as never)
  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  expect((await band.find({ type: 'Text', text: exact(`2 ${en.ui.band.pending}`) }))?.text).toBe(`2 ${en.ui.band.pending}`)
  expect(await band.find({ type: 'Text', text: exact(`2 ${en.ui.band.failed}`) })).toBeFalsy()
  await band.unmount()
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pane.find({ type: 'Text', text: exact(en.ui.pane.pendingN(2)) })).toBeTruthy()
  expect(await pane.find({ type: 'Text', text: exact(en.ui.pane.failed) })).toBeFalsy()
  await pane.unmount()
})
