// Adding walk-ins on a slow connection: the form is locked while one is saved, so its reset cannot wipe the next client's details.
// The real screen and queue check. Server actions are stand-ins; nobody is added.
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
const queue = integrity.parseWaitlistQueue({ waitlistEntries: [], waitlistEntriesCount: 0, services: [{ id: 'cut', name: 'Haircut' }], servicesCount: 1, stylists: [], stylistsCount: 0 })
const settle = () => new Promise(setImmediate)

function desk() {
  let index = 0, started = false, keys = 0
  const slots = [], joins = [], reads = [], icon = () => null
  const { WaitlistClient } = load('features/platform/waitlist/screens/WaitlistClient.tsx', {
    react: {
      useState(value) { const i = index++; if (!(i in slots)) slots[i] = value; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }] },
      useRef: value => slots[index++] ??= { current: value }, useCallback: fn => fn, useEffect: fn => { if (!started) { started = true; fn() } },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'lucide-react': { Plus: icon, Bell: icon, CalendarPlus: icon, X: icon, RefreshCw: icon },
    '@/features/dashboard/components/RelativeTime': { RelativeTime: icon }, '@/features/lib/phone': { formatPhone: String },
    '../../components/pill': { pillClass: () => '', labelize: String }, '../lib/queue-integrity': integrity,
    '../actions/waitlist': {
      getWaitlistQueue: () => new Promise(resolve => reads.push(resolve)),
      joinWaitlist: input => new Promise((resolve, reject) => joins.push({ input, resolve, reject })),
    },
  }, { setInterval() {}, crypto: { randomUUID: () => `key-${++keys}` } })
  // Each element with whether a disabled fieldset around it locks it.
  const all = (node = (index = 0, WaitlistClient({ initialQueue: queue })), locked = false) => {
    if (Array.isArray(node)) return node.flatMap(child => all(child, locked))
    if (!node?.props) return []
    const own = locked || Boolean(node.props.disabled)
    return [{ node, locked: own }, ...all(node.props.children ?? null, node.type === 'fieldset' ? own : locked)]
  }
  const fields = () => all().filter(({ node }) => node.type === 'label').map(({ node, locked }) => ({ label: [node.props.children].flat()[0], ...all(node, locked).find(item => ['input', 'select', 'textarea'].includes(item.node.type)) }))
  const find = label => fields().find(field => field.label === label)
  return {
    joins, reads,
    /** As in a browser, typing into a locked field does nothing. */
    type(label, value) { const field = find(label); if (!field.locked) field.node.props.onChange({ target: { value } }) },
    value: label => find(label).node.props.value,
    locked: () => fields().map(field => field.locked),
    add() { all().find(({ node }) => node.type === 'form').node.props.onSubmit({ preventDefault() {} }) },
    alert: () => all().filter(({ node }) => node.props.role === 'alert').map(({ node }) => String(node.props.children)).join(' '),
  }
}
function fill(page, name) { page.type('Client name', name); page.type('Phone', '5550100'); page.type('Service', 'cut'); page.type('Notes', `${name} note`) }

test('every field is locked while a walk-in is saved, so the next client cannot be typed and then wiped', async () => {
  const page = desk()
  fill(page, 'Dana')
  assert.deepEqual(page.locked(), Array(6).fill(false))
  page.add()
  assert.deepEqual(page.locked(), Array(6).fill(true))
  page.type('Client name', 'Lee')
  assert.equal(page.value('Client name'), 'Dana')
  page.joins[0].resolve({ success: true })
  await settle()
  assert.equal(page.value('Client name'), '')
})

test('once saved, the next client can be typed while the list is still being reread', async () => {
  const page = desk()
  fill(page, 'Dana')
  page.add()
  page.joins[0].resolve({ success: true })
  await settle()
  assert.equal(page.reads.length, 1)
  assert.deepEqual(page.locked(), Array(6).fill(false))
  fill(page, 'Lee')
  page.reads[0](queue)
  await settle()
  assert.equal(page.value('Client name'), 'Lee')
  assert.equal(page.value('Notes'), 'Lee note')
  page.add()
  assert.deepEqual(page.joins.map(({ input }) => [input.guestName, input.idempotencyKey]), [['Dana', 'key-1'], ['Lee', 'key-2']])
})

for (const [how, end, says] of [
  ['refused', join => join.resolve({ success: false, error: 'Waitlist service is unavailable' }), /Waitlist service is unavailable/],
  ['interrupted', join => join.reject(new Error('private transport error')), /may have been added.*will not create a duplicate/],
]) {
  test(`a ${how} walk-in keeps every detail, says why, and is retried as the same request`, async () => {
    const page = desk()
    fill(page, 'Dana')
    page.add()
    end(page.joins[0])
    await settle()
    assert.match(page.alert(), says)
    assert.doesNotMatch(page.alert(), /private/)
    assert.deepEqual(page.locked(), Array(6).fill(false))
    assert.equal(page.value('Notes'), 'Dana note')
    page.add()
    assert.equal(page.alert(), '')
    assert.deepEqual(page.joins[1].input, page.joins[0].input)
    page.joins[1].resolve({ success: true })
    await settle()
    assert.equal(page.value('Client name'), '')
  })
}
