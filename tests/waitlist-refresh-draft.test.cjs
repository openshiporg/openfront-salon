// A waitlist refresh can fail while staff are typing a walk-in. The old list must go, but not the form or its details.
// The real screen and queue check. Server actions are stand-ins; nobody is added, notified or removed.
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
const FAILED = { status: 'error', message: integrity.WAITLIST_LOAD_ERROR }
const list = (...names) => integrity.parseWaitlistQueue({
  waitlistEntries: names.map(name => ({ id: name, guestName: name, status: 'active', createdAt: new Date().toISOString() })), waitlistEntriesCount: names.length,
  services: [{ id: 'cut', name: 'Haircut' }], servicesCount: 1, stylists: [{ id: 'kim', user: { name: 'Kim' } }], stylistsCount: 1,
})
const TYPED = { 'Client name': 'Lee', Phone: '5550199', Service: 'cut', 'Preferred stylist': 'kim', 'Preferred time': 'morning', Notes: 'Fringe only' }

function desk(initialQueue = list('Dana')) {
  let index = 0, poll, next = initialQueue, reply = { success: true }
  const slots = [], joined = [], icon = () => null
  const { WaitlistClient } = load('features/platform/waitlist/screens/WaitlistClient.tsx', {
    react: {
      useState(value) { const i = index++; if (!(i in slots)) slots[i] = value; return [slots[i], value => { slots[i] = typeof value === 'function' ? value(slots[i]) : value }] },
      useRef: value => slots[index++] ??= { current: value }, useCallback: fn => fn, useEffect: fn => { if (!poll) fn() },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'lucide-react': { Plus: icon, Bell: icon, CalendarPlus: icon, X: icon, RefreshCw: icon },
    '@/features/dashboard/components/RelativeTime': { RelativeTime: icon }, '@/features/lib/phone': { formatPhone: String },
    '../../components/pill': { pillClass: () => '', labelize: String }, '../lib/queue-integrity': integrity,
    '../actions/waitlist': {
      getWaitlistQueue: async () => { if (next instanceof Error) throw next; return next },
      joinWaitlist: async input => { joined.push(input); return { success: true } },
      transitionWaitlistEntry: async () => reply,
    },
  }, { setInterval: fn => { poll = fn }, clearInterval() {} })
  const all = (node = (index = 0, WaitlistClient({ initialQueue }))) => Array.isArray(node) ? node.flatMap(child => all(child)) : node?.props ? [node, ...all(typeof node.type === 'function' ? node.type(node.props) : node.props.children ?? null)] : []
  const words = node => Array.isArray(node) ? node.map(words).join('') : node?.props ? words(typeof node.type === 'function' ? node.type(node.props) : node.props.children) : typeof node === 'string' || typeof node === 'number' ? String(node) : ''
  const button = label => all().find(node => node.type === 'button' && words(node) === label)
  const field = label => all(all().find(node => node.type === 'label' && [node.props.children].flat()[0] === label) ?? null).find(node => ['input', 'select', 'textarea'].includes(node.type))
  all()
  return {
    joined, button,
    says: () => words((index = 0, WaitlistClient({ initialQueue }))),
    type(values) { for (const [label, value] of Object.entries(values)) field(label).props.onChange({ target: { value } }) },
    draft: () => Object.fromEntries(Object.keys(TYPED).map(label => [label, field(label)?.props.value])),
    form: () => all().find(node => node.type === 'form'),
    options: label => all(field(label)).filter(node => node.type === 'option').map(node => node.props.value),
    refuse(error) { reply = { success: false, error } },
    async refresh(result) { next = result; await poll() },
    async retry(result) { next = result; await button('Retry').props.onClick() },
    async notify(result) { next = result; await button('Mark notified').props.onClick() },
    async add() { await all().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }); await new Promise(setImmediate) },
  }
}

for (const [how, result] of [['returned', FAILED], ['dropped', new Error('offline')]]) {
  test(`a ${how} refresh failure keeps the walk-in being typed, not the old list`, async () => {
    const page = desk()
    page.type(TYPED)
    await page.refresh(result)
    assert.match(page.says(), /Waitlist unavailable/)
    assert.doesNotMatch(page.says(), /Dana|No one waiting|Wait order|1 waiting/)
    assert.deepEqual(page.draft(), TYPED)
    assert.deepEqual(page.options('Service'), ['', 'cut'])
    page.type({ Notes: 'Fringe and colour' })
    await page.retry(list('Dana', 'Alex'))
    assert.doesNotMatch(page.says(), /Waitlist unavailable/)
    assert.match(page.says(), /Dana[^]*Alex/)
    assert.deepEqual(page.draft(), { ...TYPED, Notes: 'Fringe and colour' })
  })
}

test('a walk-in cannot be added until the list is back, then is added once', async () => {
  const page = desk()
  page.type(TYPED)
  assert.equal(page.button('Add to waitlist').props.disabled, false)
  await page.refresh(FAILED)
  assert.equal(page.button('Add to waitlist').props.disabled, true)
  await page.retry(FAILED)
  assert.equal(page.button('Add to waitlist').props.disabled, true)
  await page.retry(list('Dana'))
  assert.equal(page.button('Add to waitlist').props.disabled, false)
  await page.add()
  assert.deepEqual(page.joined.map(({ guestName, notes }) => [guestName, notes]), [['Lee', 'Fringe only']])
  assert.equal(page.draft()['Client name'], '')
})

test('a refusal is still explained when the list cannot be reread', async () => {
  const page = desk()
  page.refuse('Already booked.')
  await page.notify(FAILED)
  assert.match(page.says(), /Waitlist unavailable[^]*Already booked\./)
  await page.retry(list('Alex'))
  assert.equal(page.says().split('Already booked.').length, 2)
})

test('a first load that fails offers only Retry; the form comes with the list', async () => {
  const page = desk(FAILED)
  assert.equal(page.form(), undefined)
  assert.equal(page.button('Add walk-in'), undefined)
  await page.retry(list('Dana'))
  assert.ok(page.form())
  assert.match(page.says(), /Dana/)
})
