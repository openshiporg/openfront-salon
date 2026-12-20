// From repo root: node --test tests/booking-picker.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const fs = require('node:fs')

function load(fileName, modules = {}) {
  const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(`features/storefront/${fileName}`, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  })
  assert.deepEqual(diagnostics, [])
  const exports = {}
  Function('exports', 'require', outputText)(exports, id => modules[id])
  return exports
}
const dates = load('lib/picker-dates.ts')
const today = '2027-03-14'
const days = Array.from({ length: 7 }, (_, i) => dates.addDaysKey(today, i))
const slot = { startTime: '2027-03-14T14:30:00Z', label: '10:30 AM' }
const fail = async () => { throw new Error('unreadable') }
function reader(getAvailableTimeSlots) {
  return load('lib/data/next-available.ts', { './availability': { getAvailableTimeSlots }, '../picker-dates': dates })
}
const query = { stylistId: 'a', serviceId: 'cut', duration: 30, locationId: 'l' }
test('a failed working day is not a confirmed empty day among days off', async () => {
  const result = await reader(fail).getDaysSlots({ ...query, workDays: [0] }, days)
  assert.equal(result[today], null)
  for (const date of days.slice(1)) assert.deepEqual(result[date], [])
})
test('a mixed week preserves valid times, failures and confirmed empties separately', async () => {
  const result = await reader(async (_, date) => date === today ? [slot] : date === days[1] ? fail() : []).getDaysSlots(query, days)
  assert.deepEqual(result[today], [slot]); assert.equal(result[days[1]], null); assert.deepEqual(result[days[2]], [])
})
test('seven failed reads still reject', () => assert.rejects(reader(fail).getDaysSlots(query, days), /Availability/))

// Render the real JSX and run effects separately to check the first frame after changes.
function picker() {
  const props = { today, locationId: 'l', linkService: true, stylists: ['a', 'b'].map(id => ({ id, name: id, serviceId: 'cut', duration: 30, workDays: [] })) }
  const state = [], requests = []
  let index, nodes, effects
  function changed(i, deps) { return !state[i] || deps.some((item, n) => !Object.is(item, state[i].deps[n])) }
  const hooks = {
    useState(value) {
      const i = index++
      if (!(i in state)) state[i] = value
      return [state[i], next => { state[i] = typeof next === 'function' ? next(state[i]) : next }]
    },
    useMemo(make, deps) {
      const i = index++
      if (changed(i, deps)) state[i] = { deps, value: make() }
      return state[i].value
    },
    useEffect(run, deps) {
      const i = index++
      if (changed(i, deps)) effects.push(() => { state[i]?.cleanup?.(); state[i] = { deps, cleanup: run() } })
    },
  }
  const { BookingPicker } = load('components/BookingPicker.tsx', {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'), 'next/link': { default: 'link' },
    'lucide-react': { ChevronDown: 'down', ChevronLeft: 'left', ChevronRight: 'right' },
    '../lib/picker-dates': dates, '../lib/use-wide': { useWide: () => true },
    '../lib/data/next-available': { getDaysSlots: (args, keys) => new Promise((resolve, reject) => requests.push({ args, keys, resolve, reject })) },
  })
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node?.props) return
    nodes.push(node.props); visit(node.props.children)
  }
  function render(change) {
    index = 0; effects = []; nodes = []
    visit(BookingPicker(Object.assign(props, change)))
    effects.forEach(run => run())
  }
  render()
  return {
    render, requests, days: () => nodes.filter(n => n.className === 'sf-day'),
    times: () => nodes.filter(n => n.className === 'sf-time-pill').map(n => n.href),
    role: role => nodes.some(n => n.role === role),
    next: () => nodes.find(n => n['aria-label'] === 'Next week'),
    shortcut: () => nodes.find(n => n.children === 'Next week'),
    stylist(i) { nodes.filter(n => n.className === 'sf-stylist-pick')[i].onClick(); render() },
    async finish(values, req = requests.at(-1)) {
      if (values instanceof Error) req.reject(values)
      else req.resolve(Object.fromEntries(req.keys.map((date, i) => [date, i in values ? values[i] : []])))
      await new Promise(resolve => setImmediate(resolve)); render()
    },
  }
}
test('unread dates cannot be chosen and mistaken for a fully booked week', () => {
  const p = picker(); assert.ok(p.role('status')); assert.ok(p.days().every(d => d.disabled)); assert.ok(!p.shortcut())
})
test('partial failure without openings does not claim a fully booked week', async () => {
  const p = picker(); await p.finish([null]); assert.ok(p.role('alert')); assert.ok(!p.shortcut())
  assert.match(p.days()[0]['aria-label'], /unavailable/); assert.match(p.days()[1]['aria-label'], /no times/)
})
test('mixed results retain the available handoff and disclose uncertainty', async () => {
  const p = picker(); await p.finish([[slot], null]); assert.ok(p.role('status')); assert.ok(p.days()[1].disabled)
  assert.deepEqual(p.times(), [dates.bookHref({ stylistId: 'a', serviceId: 'cut', date: today, time: slot.startTime })])
})
test('location change hides old times before effects, then supports a fresh day choice', async () => {
  const p = picker(); await p.finish([[slot]]); p.render({ locationId: 'new' })
  assert.deepEqual(p.times(), []); assert.ok(p.role('status')); assert.equal(p.requests.at(-1).args.locationId, 'new')
  await p.finish([[slot], [{ ...slot, startTime: '2027-03-15T14:30:00Z' }]])
  p.days()[1].onClick(); p.render(); assert.match(p.times()[0], /date=2027-03-15/)
})
test('stylist round trip ignores both superseded reads', async () => {
  const p = picker(); p.stylist(1); p.stylist(0); assert.equal(p.requests.length, 3)
  await p.finish([[slot]]); await p.finish(new Error('late'), p.requests[1]); await p.finish([], p.requests[0])
  assert.match(p.times()[0], /stylist=a/); assert.ok(!p.role('alert'))
})
test('empty-week shortcut stops at the same boundary as the header', async () => {
  const p = picker(); await p.finish([])
  for (let i = 0; i < 12; i++) { p.shortcut().onClick(); p.render(); await p.finish([]) }
  assert.ok(p.next().disabled); assert.ok(!p.shortcut()); assert.equal(p.requests.length, 13)
})
