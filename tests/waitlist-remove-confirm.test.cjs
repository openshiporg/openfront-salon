// Removing someone from the waitlist: the prompt names the row that was clicked, even when a refresh has just moved the rows.
// The real screen, queue check and phone format. The server actions only record calls, and nothing is removed.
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
const phone = load('features/lib/phone.ts', {})

const ago = minutes => new Date(Date.now() - minutes * 60_000 - 5_000).toISOString()
const person = (id, guestName, over = {}) => ({ id, guestName, guestPhone: null, status: 'active', service: { id: 'cut', name: 'Haircut' }, createdAt: ago(20), ...over })
const queue = rows => integrity.parseWaitlistQueue({ waitlistEntries: rows, waitlistEntriesCount: rows.length, services: [], servicesCount: 0, stylists: [], stylistsCount: 0 })

function mount(rows, answers = []) {
  let index = 0, poll, next = rows
  const slots = [], prompts = [], sent = []
  const icon = () => null
  const { WaitlistClient } = load('features/platform/waitlist/screens/WaitlistClient.tsx', {
    react: {
      useState(value) { const i = index++; if (!(i in slots)) slots[i] = value; return [slots[i], value => { slots[i] = value }] },
      useRef: value => slots[index++] ??= { current: value }, useCallback: fn => fn, useEffect: fn => { if (!poll) fn() },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'lucide-react': { Plus: icon, Bell: icon, CalendarPlus: icon, X: icon, RefreshCw: icon },
    '@/features/dashboard/components/RelativeTime': { RelativeTime: icon }, '@/features/lib/phone': phone,
    '../../components/pill': { pillClass: () => '' }, '../lib/queue-integrity': integrity,
    '../actions/waitlist': {
      getWaitlistQueue: async () => queue(next),
      transitionWaitlistEntry: async (id, action) => { sent.push([id, action]); next = next.filter(row => row.id !== id); return { success: true } },
    },
  }, { setInterval: fn => { poll = fn }, confirm: message => { prompts.push(message); return answers.shift() ?? false } })
  const draw = () => { index = 0; return WaitlistClient({ initialQueue: queue(rows) }) }
  function buttons(label, node = draw(), found = []) {
    if (Array.isArray(node)) node.forEach(child => buttons(label, child, found))
    else if (node?.props) {
      if (node.type === 'button' && (node.props['aria-label'] === label || [node.props.children].flat().includes(label))) found.push(node)
      buttons(label, node.props.children ?? null, found)
    }
    return found
  }
  draw()
  return {
    prompts, sent, count: () => buttons('Remove from waitlist').length,
    click: (label, row) => buttons(label)[row].props.onClick(),
    async refreshTo(rows) { next = rows; await poll() },
  }
}
const REMOVE = 'Remove from waitlist'

test('a refresh moves Lee under the pointer: the prompt says Lee, and cancelling removes nobody', async () => {
  const dana = person('dana', 'Dana'), lee = person('lee', 'Lee', { guestPhone: '5551234567' })
  const page = mount([dana, lee])
  await page.refreshTo([lee])
  await page.click(REMOVE, 0)
  assert.deepEqual(page.prompts, ['Remove Lee from the waitlist?\n\n(555) 123-4567 · Haircut · Added 20m ago'])
  assert.deepEqual(page.sent, [])
  assert.equal(page.count(), 1)
})

test('clients with the same name are told apart by phone, service or wait', async () => {
  const page = mount([
    person('a', 'Sam', { guestPhone: '5551234567' }), person('b', 'Sam', { guestPhone: '5557654321' }),
    person('c', 'Sam', { service: { id: 'color', name: 'Color' } }), person('d', 'Sam', { createdAt: ago(90) }), person('e', 'Sam'),
  ])
  for (let row = 0; row < 5; row++) await page.click(REMOVE, row)
  assert.equal(new Set(page.prompts).size, 5)
  assert.ok(page.prompts.every(prompt => prompt.startsWith('Remove Sam from the waitlist?')))
})

test('missing details use the same words as the row', async () => {
  const page = mount([person('x', null, { service: null, createdAt: ago(0) }), person('y', 'Guest name', { client: { id: 'u', name: 'Ana Ruiz' } })])
  await page.click(REMOVE, 0)
  await page.click(REMOVE, 1)
  assert.equal(page.prompts[0], 'Remove Walk-in from the waitlist?\n\nAny service · Added just now')
  assert.match(page.prompts[1], /^Remove Ana Ruiz from/)
})

test('after cancelling the wrong person, the right one can be removed, once', async () => {
  const page = mount([person('dana', 'Dana'), person('lee', 'Lee')], [false, true])
  await page.click(REMOVE, 1)
  await page.click(REMOVE, 0)
  assert.deepEqual(page.prompts.map(prompt => prompt.split(' ')[1]), ['Lee', 'Dana'])
  assert.deepEqual(page.sent, [['dana', 'remove']])
  assert.equal(page.count(), 1)
})

test('normal: each row removes its own entry, and Mark notified still asks nothing', async () => {
  const page = mount([person('dana', 'Dana'), person('lee', 'Lee')], [true])
  await page.click('Mark notified', 0)
  assert.deepEqual(page.prompts, [])
  await page.click(REMOVE, 0)
  assert.deepEqual(page.sent, [['dana', 'notify'], ['lee', 'remove']])
})
