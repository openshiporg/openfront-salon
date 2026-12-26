// Book on a waitlist row loads another page. A walk-in still being typed exists only on this one, so staff are asked before it is lost.
// The real screen and queue check. The server actions, prompt and page address are stand-ins; nobody is added or booked.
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
const DANA = { id: 'dana', guestName: 'Dana', guestPhone: '5550100', status: 'active', service: { id: 'cut', name: 'Haircut' }, createdAt: new Date().toISOString() }
const queue = integrity.parseWaitlistQueue({ waitlistEntries: [DANA], waitlistEntriesCount: 1, services: [{ id: 'cut', name: 'Haircut' }], servicesCount: 1, stylists: [], stylistsCount: 0 })
const BOOKING = '/dashboard/platform/appointments/new?service=cut&waitlist=dana&name=Dana&phone=5550100'
const FIELDS = ['Client name', 'Phone', 'Service', 'Preferred stylist', 'Preferred time', 'Notes']

function desk(answers = []) {
  let index = 0, started = false, finish
  const slots = [], prompts = [], location = { href: 'waitlist' }
  const icon = () => null
  const { WaitlistClient } = load('features/platform/waitlist/screens/WaitlistClient.tsx', {
    react: {
      useState(value) { const i = index++; if (!(i in slots)) slots[i] = value; return [slots[i], next => { slots[i] = typeof next === 'function' ? next(slots[i]) : next }] },
      useRef: value => slots[index++] ??= { current: value }, useCallback: fn => fn, useEffect: fn => { if (!started) { started = true; fn() } },
    },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'lucide-react': { Plus: icon, Bell: icon, CalendarPlus: icon, X: icon, RefreshCw: icon },
    '@/features/dashboard/components/RelativeTime': { RelativeTime: icon }, '@/features/lib/phone': { formatPhone: String },
    '../../components/pill': { pillClass: () => '', labelize: String }, '../lib/queue-integrity': integrity,
    '../actions/waitlist': { getWaitlistQueue: async () => queue, joinWaitlist: () => new Promise(resolve => { finish = resolve }) },
  }, { setInterval() {}, confirm: message => { prompts.push(message); return answers.shift() ?? false }, window: { location } })
  const all = (node = (index = 0, WaitlistClient({ initialQueue: queue }))) => Array.isArray(node) ? node.flatMap(child => all(child)) : node?.props ? [node, ...all(node.props.children ?? null)] : []
  const field = label => all(all().find(node => node.type === 'label' && [node.props.children].flat()[0] === label)).find(node => ['input', 'select', 'textarea'].includes(node.type)).props
  return {
    prompts, page: () => location.href,
    type: (label, value) => field(label).onChange({ target: { value } }),
    draft: () => FIELDS.map(label => field(label).value),
    /** On a phone the form is hidden until opened. */
    formOpen: () => all().find(node => node.props.id === 'add-walk-in').props.className.startsWith('block'),
    book: () => all().find(node => node.type === 'button' && [node.props.children].flat().includes('Book')).props.onClick(),
    add: () => all().find(node => node.type === 'form').props.onSubmit({ preventDefault() {} }),
    async answer(result) { finish(result); await new Promise(setImmediate) },
  }
}

test('Book asks before losing a walk-in being typed; staying keeps every detail and shows the form', () => {
  const page = desk()
  const typed = ['Lee', '5550199', 'cut', 'any', 'morning', 'Fringe only']
  FIELDS.forEach((label, i) => page.type(label, typed[i]))
  assert.equal(page.formOpen(), false)
  page.book()
  assert.deepEqual(page.prompts, ['Leave without adding Lee to the waitlist?\n\nThe details typed in Add walk-in will be lost.'])
  assert.equal(page.page(), 'waitlist')
  assert.deepEqual(page.draft(), typed)
  assert.equal(page.formOpen(), true)
})

test('choosing to leave opens the same booking as before, asked once', () => {
  const page = desk([true])
  page.type('Client name', 'Lee')
  page.book()
  assert.equal(page.page(), BOOKING)
  assert.equal(page.prompts.length, 1)
})

test('any single detail counts, and one without a name is still described', () => {
  for (const [label, value] of [['Phone', '555'], ['Service', 'cut'], ['Preferred stylist', 'kim'], ['Preferred time', 'evening'], ['Notes', 'Fringe']]) {
    const page = desk()
    page.type(label, value)
    page.book()
    assert.match(page.prompts[0] ?? '', /adding the new walk-in to/, label)
    assert.equal(page.page(), 'waitlist', label)
  }
})

test('an empty, blank or cleared form books straight away', () => {
  for (const values of [[], ['  '], ['Lee', '']]) {
    const page = desk()
    values.forEach(value => page.type('Client name', value))
    page.book()
    assert.deepEqual(page.prompts, [])
    assert.equal(page.page(), BOOKING)
  }
})

test('while a walk-in is being added the prompt says so; once added, Book asks nothing', async () => {
  const page = desk()
  page.type('Client name', 'Lee')
  page.type('Service', 'cut')
  page.add()
  page.book()
  assert.deepEqual(page.prompts, ['Lee is still being added to the waitlist. Leave before it is confirmed?'])
  await page.answer({ success: true })
  page.book()
  assert.equal(page.prompts.length, 1)
  assert.equal(page.page(), BOOKING)
})

test('a refused add is still an unfinished walk-in', async () => {
  const page = desk()
  page.type('Client name', 'Lee')
  page.type('Service', 'cut')
  page.add()
  await page.answer({ success: false, error: 'Already waiting.' })
  page.book()
  assert.match(page.prompts[0], /^Leave without adding Lee/)
  assert.equal(page.page(), 'waitlist')
})
