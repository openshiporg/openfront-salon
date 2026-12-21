// node --test tests/stylist-navigation.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const missing = new Error('not found');
const person = { id: 'lee+1', user: { name: 'Lee' }, specializations: [] };
const props = { params: Promise.resolve({ id: person.id }) };
function screens(response) {
  const modules = {
    react: { cache: fn => fn }, 'react/jsx-runtime': require('react/jsx-runtime'),
    'graphql-request': { gql: String.raw }, '../config': { salonClient: { request: async () => {
      if (response instanceof Error) throw response;
      return response;
    } } },
    'next/link': { default: 'a' }, 'next/navigation': { notFound() { throw missing; } },
    '../lib/data/services': { getCategoryBands: async () => null, getAllServices: async () => ({ status: 'unavailable' }) },
    '../lib/data/brand': { storefrontTitle: async value => value },
    '../components/StylistCard': { stylistTitle: () => '', stylistBand: () => 'ink', StylistCard: 'article' },
  };
  function load(path) {
    const fileName = `features/storefront/${path}`;
    const { outputText, diagnostics } = ts.transpileModule(require('node:fs').readFileSync(fileName, 'utf8'), {
      fileName, reportDiagnostics: true,
      compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    });
    assert.deepEqual(diagnostics.map(d => d.code), []);
    const out = {};
    Function('exports', 'require', 'console', outputText)(out, key => modules[key] || {}, { error() {} });
    return out;
  }
  const data = modules['../lib/data/stylists'] = load('lib/data/stylists.ts');
  const detail = load('screens/StylistDetailPage.tsx');
  return { ...data, ...detail, StylistsPage: load('screens/StylistsPage.tsx').StylistsPage };
}
function links(node) {
  if (Array.isArray(node)) return node.flatMap(links);
  if (!node?.props) return [];
  return node.type === 'a' ? [node.props.href] : links(node.props.children);
}
const failure = new Error('internal diagnostic');
test('failed directory offers retry instead of an empty roster', async () => {
  const view = await screens(failure).StylistsPage();
  assert.doesNotMatch(JSON.stringify(view), /No stylists listed|internal diagnostic/);
  assert.ok(links(view).includes('/team'));
});
test('failed profile offers retry for the same ID and a directory link, not 404', async () => {
  const view = await screens(failure).StylistDetailPage(props);
  assert.doesNotMatch(JSON.stringify(view), /internal diagnostic/);
  assert.deepEqual(links(view).sort(), ['/team', '/team/lee%2B1']);
});
test('transient error does not label a profile missing in metadata', async () => {
  assert.notEqual((await screens(failure).generateMetadata(props)).title, 'Page not found');
});
test('confirmed missing profile remains a 404', async () => {
  const page = screens({ storefrontStylist: null });
  await assert.rejects(page.StylistDetailPage(props), error => error === missing);
  assert.equal((await page.generateMetadata(props)).title, 'Page not found');
});
test('successful empty directory still offers services', async () => {
  const view = await screens({ storefrontStylists: [] }).StylistsPage();
  assert.match(JSON.stringify(view), /No stylists listed/);
  assert.ok(links(view).includes('/services'));
});
test('successful reads retain directory and profile', async () => {
  const page = screens({ storefrontStylists: [person], storefrontStylist: person });
  assert.match(JSON.stringify(await page.StylistsPage()), /Lee/);
  assert.equal((await page.generateMetadata(props)).title, 'Lee');
  assert.ok(links(await page.StylistDetailPage(props)).includes('/team'));
});
test('existing callers keep their failure contracts', async () => {
  const data = screens(failure);
  assert.equal(await data.getStylistById(person.id), null);
  assert.deepEqual(await data.getAllStylists(), []);
});
