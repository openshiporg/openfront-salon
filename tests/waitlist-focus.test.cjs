// Keyboard focus on the waitlist: marking someone notified or removing them takes away the focused button, sometimes the row.
// The real screen and queue check over a small stand-in page that drops focus the way a browser does. Nobody is notified or removed.
const test = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const ts = require('typescript')

function load(fileName, ports, globals = {}) {
  const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), {
    fileName, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  })
  const out = {}
  Function('exports', 'require', ...Object.keys(globals), outputText)(out, id => {
    assert.ok(Object.hasOwn(ports, id), id)
    return ports[id]
  }, ...Object.values(globals))
  return out
}
const integrity = load('features/platform/waitlist/lib/queue-integrity.ts', {})
const person = name => ({ id: name, guestName: name, status: 'active', createdAt: new Date().toISOString() })
const parse = rows => integrity.parseWaitlistQueue({ waitlistEntries: rows, waitlistEntriesCount: rows.length, services: [], servicesCount: 0, stylists: [], stylistsCount: 0 })
const NOTIFY = 'Mark notified', REMOVE = 'Remove from waitlist'

function desk(...names) {
  let index = 0, effects = [], elements = [], poll, rows = names.map(person)
  const slots = [], state = { offline: false, reply: null }, body = {}, document = { body, activeElement: body }
  const icon = () => null
  const { WaitlistClient } = load('features/platform/waitlist/screens/WaitlistClient.tsx', {
    react: {
      useState(value) { const i = index++; if (!(i in slots)) slots[i] = value; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }] },
      useRef: value => slots[index++] ??= { current: value },
      useCallback: fn => slots[index++] ??= fn,
      useEffect(fn, deps) { const own = slots[index++] ??= {}; if (!own.deps || deps.some((value, i) => value !== own.deps[i])) { own.deps = deps; effects.push(fn) } },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'lucide-react': { Plus: icon, Bell: icon, CalendarPlus: icon, X: icon, RefreshCw: icon },
    '@/features/dashboard/components/RelativeTime': { RelativeTime: icon }, '@/features/lib/phone': { formatPhone: String },
    '../../components/pill': { pillClass: () => '' }, '../lib/queue-integrity': integrity,
    '../actions/waitlist': {
      getWaitlistQueue: async () => { if (state.offline) throw new Error('offline'); return parse(rows) },
      transitionWaitlistEntry: async (id, action) => {
        if (state.reply) return state.reply
        rows = action === 'remove' ? rows.filter(row => row.id !== id) : rows.map(row => row.id === id ? { ...row, notifiedAt: 'now' } : row)
        return { success: true }
      },
    },
  }, { setInterval: fn => { poll = fn }, clearInterval() {}, confirm: () => true, document })

  /** Elements that can hold focus, each knowing its row. */
  function collect(node, row = null) {
    if (Array.isArray(node)) return node.flatMap(child => collect(child, row))
    if (!node?.props) return []
    const own = node.type === 'tr' && node.key ? node : row
    const label = node.props['aria-label'] ?? (node.type === 'button' ? [node.props.children].flat().filter(part => typeof part === 'string').join('') : node.type)
    const element = { node, row: own, key: `${own?.key ?? ''}|${node.props.id ?? ''}|${label}`, closest: () => own, focus() { move(element) } }
    return [...(node.type === 'button' || node.type === 'input' || node.props.id ? [element] : []), ...collect(node.props.children ?? null, own)]
  }
  function move(element) {
    const from = document.activeElement
    document.activeElement = body
    if (from !== body) from.row?.props.onBlur?.({ target: from })
    document.activeElement = element
    element.row?.props.onFocus?.()
  }
  document.getElementById = id => elements.find(element => element.node.props.id === id) ?? null
  function draw() {
    index = 0; effects = []
    elements = collect(WaitlistClient({ initialQueue: parse(names.map(person)) }))
    // A browser drops focus, without a blur event reaching React, when the focused element is taken away.
    if (document.activeElement !== body) document.activeElement = elements.find(element => element.key === document.activeElement.key) ?? body
    effects.forEach(run => run())
  }
  draw()
  const button = (name, label) => elements.find(element => element.row?.key === name && element.node.type === 'button' && element.key.endsWith(`|${label}`))
  return {
    state,
    others(...next) { rows = next.map(person) },
    async press(name, label) { const element = button(name, label); move(element); await element.node.props.onClick(); draw() },
    async poll() { await poll(); draw() },
    typeInForm() { move(elements.find(element => element.node.type === 'input')) },
    focus() { const own = document.activeElement; return own === body ? 'lost' : own.node.type === 'tr' ? `row ${own.node.key}` : own.node.props.id ?? own.key.split('|').filter(Boolean).join(' ') },
  }
}

test('after Mark notified, focus stays on that client\'s row rather than a button', async () => {
  const page = desk('Ana', 'Ben', 'Cal')
  await page.press('Ben', NOTIFY)
  assert.equal(page.focus(), 'row Ben')
})

test('after Remove, focus goes to the next client, then the previous, then the heading', async () => {
  const page = desk('Ana', 'Ben', 'Cal')
  await page.press('Ben', REMOVE)
  assert.equal(page.focus(), 'row Cal')
  await page.press('Cal', REMOVE)
  assert.equal(page.focus(), 'row Ana')
  await page.press('Ana', REMOVE)
  assert.equal(page.focus(), 'wait-order')
})

test('the nearest client is taken from the list as it is reread, not as it was', async () => {
  const page = desk('Ana', 'Ben', 'Cal', 'Dee')
  page.others('Dee', 'Ben', 'Ana')
  await page.press('Ben', REMOVE)
  assert.equal(page.focus(), 'row Dee')
})

test('a refusal leaves focus on the button, unless someone else already took the client', async () => {
  for (const label of [NOTIFY, REMOVE]) {
    const page = desk('Ana', 'Ben', 'Cal')
    page.state.reply = { success: false, error: 'Already booked.' }
    await page.press('Ben', label)
    assert.equal(page.focus(), `Ben ${label}`)
    page.others('Ana', 'Cal')
    await page.press('Ben', label)
    assert.equal(page.focus(), 'row Cal')
  }
})

test('if the list cannot be reread, Retry takes focus and the list takes it back', async () => {
  const page = desk('Ana', 'Ben', 'Cal')
  page.state.offline = true
  await page.press('Ben', REMOVE)
  assert.equal(page.focus(), 'waitlist-retry')
  page.state.offline = false
  await page.poll()
  assert.equal(page.focus(), 'row Cal')
})

test('staff typing in the form are never moved', async () => {
  const page = desk('Ana', 'Ben')
  await page.press('Ana', NOTIFY)
  page.typeInForm()
  page.others('Ben')
  await page.poll()
  assert.equal(page.focus(), 'input')
})
