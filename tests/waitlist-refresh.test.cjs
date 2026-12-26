const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')
const React = require('react')
const { renderToStaticMarkup } = require('react-dom/server')

function load(fileName, ports) {
  const { outputText, diagnostics } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  })
  assert.deepEqual(diagnostics, [])
  const out = {}
  Function('exports', 'require', 'setInterval', 'confirm', outputText)(out, id => {
    assert.ok(Object.hasOwn(ports, id), id)
    return ports[id]
  }, ports.interval, () => true)
  return out
}
const integrity = load('features/platform/waitlist/lib/queue-integrity.ts', {})
function queue(names, total = names.length) {
  return integrity.parseWaitlistQueue({
    waitlistEntries: names.map((guestName, i) => ({ id: String(i), guestName, status: 'waiting' })), waitlistEntriesCount: total,
    services: [], servicesCount: 0, stylists: [], stylistsCount: 0,
  })
}

// Keep hook state across renders and drive the real poll callback without a clock.
function mount(initialQueue) {
  let index, poll
  const slots = [], reads = [], updates = []
  const empty = () => null
  const hooks = {
    useState(value) {
      const i = index++
      if (!(i in slots)) slots[i] = value
      return [slots[i], next => { slots[i] = next }]
    },
    useRef: value => slots[index++] ??= { current: value },
    useCallback: fn => fn,
    useEffect: fn => { if (!poll) fn() },
  }
  const { WaitlistClient } = load('features/platform/waitlist/screens/WaitlistClient.tsx', {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'),
    interval: fn => { poll = fn },
    'lucide-react': { Plus: empty, Bell: empty, CalendarPlus: empty, X: empty, RefreshCw: empty },
    '@/features/dashboard/components/RelativeTime': { RelativeTime: empty }, '@/features/lib/phone': {},
    '../../components/pill': { pillClass: () => '' }, '../lib/queue-integrity': integrity,
    '../actions/waitlist': { getWaitlistQueue: () => new Promise((resolve, reject) => reads.push({ resolve, reject })),
      transitionWaitlistEntry: (id, action) => new Promise((resolve, reject) => updates.push({ id, action, resolve, reject })) },
  })
  function html() {
    index = 0
    return renderToStaticMarkup(WaitlistClient({ initialQueue }))
  }
  function click(label) {
    index = 0
    const find = node => Array.isArray(node) ? node.map(find).find(Boolean)
      : !node?.props ? undefined
      : node.type === 'button' && (node.props['aria-label'] === label || [node.props.children].flat().includes(label)) ? node
      : find(node.props.children)
    const done = find(WaitlistClient({ initialQueue })).props.onClick()
    return { ...updates.at(-1), done }
  }
  html()
  return { html, reads, click, refresh() { const done = poll(); return { ...reads.at(-1), done } } }
}

test('a dropped poll never reports a confirmed empty list, and a later read recovers', async () => {
  const page = mount(queue([]))
  assert.match(page.html(), /No one waiting/)
  const lost = page.refresh()
  lost.reject(new Error('private transport error'))
  await lost.done
  assert.match(page.html(), /Waitlist unavailable/)
  assert.doesNotMatch(page.html(), /No one waiting|private transport error/)
  const retry = page.refresh()
  retry.resolve(queue(['Alex']))
  await retry.done
  assert.match(page.html(), /Alex/)
  assert.doesNotMatch(page.html(), /Waitlist unavailable/)
})

test('an older empty response cannot erase a newer walk-in or a newer error', async () => {
  for (const result of [queue(['Alex']), queue([], 1)]) {
    const page = mount(queue([]))
    const old = page.refresh(), recent = page.refresh()
    recent.resolve(result)
    await recent.done
    assert.match(page.html(), result.status === 'ok' ? /Alex/ : /Waitlist unavailable/)
    old.resolve(queue([]))
    await old.done
    assert.doesNotMatch(page.html(), /No one waiting/)
  }
})

test('a slow poll can update while the next is pending, but does not release its busy state', async () => {
  const page = mount(queue([]))
  const first = page.refresh(), next = page.refresh()
  first.resolve(queue(['Alex']))
  await first.done
  assert.match(page.html(), /Alex/)
  assert.match(page.html(), /Refreshing/)
  next.resolve(queue([]))
  await next.done
  assert.match(page.html(), /No one waiting/)
})

test('a capped queue does not count unseen entries as waiting', () => {
  const page = mount(queue(Array(integrity.QUEUE_LIMIT).fill('Walk-in'), 120))
  assert.match(page.html(), /100 longest-waiting of 120 active entries/)
  assert.doesNotMatch(page.html(), /120 waiting/)
  assert.match(mount(queue(['Alex'])).html(), /1 waiting/)
})

const settle = () => new Promise(resolve => setImmediate(resolve))
for (const [label, action] of [['Mark notified', 'notify'], ['Remove from waitlist', 'remove']]) {
  test(`${label}: a dropped connection names the client and rereads the list`, async () => {
    const page = mount(queue(['Dana', 'Alex']))
    const update = page.click(label)
    assert.deepEqual([update.id, update.action], ['0', action])
    update.reject(new Error('private transport error'))
    await Promise.race([update.done.catch(() => {}), settle()])
    assert.match(page.html(), /role="alert"[^>]*>The update for Dana could not be confirmed/)
    assert.doesNotMatch(page.html(), /private transport error/)
    assert.equal(page.reads.length, 1)
    page.reads[0].resolve(queue(['Alex']))
    await update.done
    assert.doesNotMatch(page.html(), /Dana<\/span>/)

    const retry = page.click(label)
    assert.doesNotMatch(page.html(), /could not be confirmed/)
    retry.resolve({ success: true })
    await settle()
    page.reads[1].resolve(queue([]))
    await retry.done
    assert.match(page.html(), /No one waiting/)
    assert.doesNotMatch(page.html(), /could not be confirmed/)
  })
}

test('a refused update keeps its own reason and rereads the list', async () => {
  const page = mount(queue(['Dana']))
  const update = page.click('Mark notified')
  update.resolve({ success: false, error: 'Already booked.' })
  await settle()
  page.reads[0].resolve(queue(['Dana']))
  await update.done
  assert.match(page.html(), /role="alert"[^>]*>Already booked\./)
})
