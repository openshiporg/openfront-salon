// From repo root: node --test tests/public-category-filter.test.cjs
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const { buildSchema, parse, validate, valueFromASTUntyped } = require('graphql')
const schema = buildSchema(fs.readFileSync('schema.graphql', 'utf8'))
const fileName = 'features/storefront/lib/data/services.ts'
const { outputText, diagnostics } = ts.transpileModule(fs.readFileSync(fileName, 'utf8'), {
  fileName, reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
assert.deepEqual(diagnostics, [])
const service = (id, extra) => ({ id, name: id, status: 'active', requiresConsultation: false, requiresPatchTest: false, ...extra })
const group = (id, services, isVisible = true) => ({ id, name: id, services, isVisible })

// Apply the actual public query's predicates before its limits to ordered fixture rows.
function matches(row, where = {}) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'equals') return row === value
    if (key === 'some') return row.some(child => matches(child, value))
    return matches(row[key], value)
  })
}
const args = node => Object.fromEntries(node.arguments.map(arg => [arg.name.value, valueFromASTUntyped(arg.value)]))
async function menu(rows, uncategorizedServices = []) {
  let document
  const modules = {
    react: { cache: fn => fn }, 'graphql-request': { gql: (parts, ...values) => String.raw({ raw: parts }, ...values) },
    '../config': { salonClient: { async request(source) {
      document = parse(source)
      const query = document.definitions.find(def => def.kind === 'OperationDefinition')
      const parent = query.selectionSet.selections.find(node => node.name.value === 'serviceCategories')
      const child = parent.selectionSet.selections.find(node => node.name.value === 'services')
      const outer = args(parent), inner = args(child)
      return {
        serviceCategories: rows.filter(row => matches(row, outer.where)).slice(0, outer.take).map(row => ({
          ...row, services: row.services.filter(item => matches(item, inner.where)).slice(0, inner.take),
        })), uncategorizedServices,
      }
    } } },
  }
  const api = {}
  Function('exports', 'require', outputText)(api, id => modules[id] ?? {})
  const result = await api.getServicesGroupedByCategory()
  assert.deepEqual(validate(schema, document).map(error => error.message), [])
  return result.map(category => [category.id, category.services.map(item => item.id)])
}

test('a category hidden from the storefront cannot appear in the grouped menu', async () => {
  assert.deepEqual(await menu([group('hidden', [service('a')], false), group('visible', [service('b')])]), [['visible', ['b']]])
})
for (const [label, items, visible] of [
  ['hidden', [service('hidden')], false], ['empty', [], true],
  ['inactive', [service('old', { status: 'inactive' })], true],
  ['consultation', [service('consult', { requiresConsultation: true })], true],
  ['patch test', [service('patch', { requiresPatchTest: true })], true],
]) {
  test(`${label} categories do not consume the 20 visible menu positions`, async () => {
    const rows = Array.from({ length: 20 }, (_, i) => group(`A${i}`, items, visible))
    rows.push(group('Z', [service('cut')]))
    assert.deepEqual(await menu(rows), [['Z', ['cut']]])
  })
}
test('mixed category still uses the existing child filters and uncategorized tail', async () => {
  const rows = [group('mixed', [service('a'), service('b', { requiresConsultation: true }), service('c')])]
  assert.deepEqual(await menu(rows, [service('d')]), [['mixed', ['a', 'c']], ['signature-services', ['d']]])
})
test('both existing category and service bounds remain intact', async () => {
  const rows = Array.from({ length: 21 }, (_, i) => group(`group${i}`, Array.from({ length: 101 }, (_, n) => service(`${i}-${n}`))))
  const result = await menu(rows)
  assert.equal(result.length, 20); assert.equal(result[19][1].length, 100)
})
