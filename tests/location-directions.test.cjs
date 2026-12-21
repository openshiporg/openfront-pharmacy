const test = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const modules = { 'react/jsx-runtime': require('react/jsx-runtime'), 'next/link': { default: 'a' } };
function load(fileName) {
  const { outputText, diagnostics } = ts.transpileModule(require('node:fs').readFileSync(fileName, 'utf8'), {
    fileName, reportDiagnostics: true,
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  assert.deepEqual(diagnostics, []);
  const out = {};
  Function('exports', 'require', outputText)(out, key => modules[key] || {});
  return out;
}
const money = modules['../../../../lib/money'] = load('features/storefront/lib/money.ts');
const Footer = load('features/storefront/modules/layout/templates/footer/index.tsx').default;
function links(address) {
  const location = address === undefined ? null : { name: 'Central', address, phone: '555-0101' };
  const brand = { displayName: 'Community', supportEmail: 'help@example.org' };
  function visit(node) {
    if (Array.isArray(node)) return node.flatMap(visit);
    if (!node?.props) return [];
    return node.type === 'a' ? [node.props] : visit(node.props.children);
  }
  return visit(Footer({ brand, location }));
}
const routes = address => links(address).filter(link => /^https?:/.test(link.href));
for (const address of [
  { line1: '10 Main St', line2: 'Suite 2', city: 'Austin', region: 'TX', postalCode: '78701' },
  { line1: '20 Café & Oak #3?x=+1', city: 'Montréal', region: 'QC' },
  { line1: '5 High St', postalCode: '01234', unrelated: 'excluded' },
]) {
  test(`map pin opens directions to ${address.line1} only`, () => {
    const actions = routes(address);
    assert.equal(actions.length, 1);
    const [action] = actions;
    const url = new URL(action.href);
    assert.equal(url.origin + url.pathname, 'https://www.google.com/maps/dir/');
    assert.deepEqual([...url.searchParams], [['api', '1'], ['destination', money.formatAddress(address)]]);
    assert.equal(url.hash, '');
    assert.match(action.rel, /noreferrer/);
    assert.match(action['aria-label'], /directions/i);
  });
}
test('no location, blank or malformed addresses have no directions link', () => {
  for (const address of [undefined, null, {}, { line1: '   ', city: 'Austin' }, { line1: 12, city: 'Austin' }]) assert.deepEqual(routes(address), []);
});
test('a city or street alone is not a destination', () => {
  for (const address of [{ city: 'Austin' }, { line1: 'Main Street' }, { line1: 'Main Street', postalCode: ' ' }]) assert.deepEqual(routes(address), []);
});
test('contact links remain available', () => {
  const hrefs = links({ line1: '10 Main St', city: 'Austin' }).map(link => link.href);
  assert.ok(hrefs.includes('tel:555-0101'));
  assert.ok(hrefs.includes('mailto:help@example.org'));
});
