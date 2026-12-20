const { test } = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
const path = require('node:path')
const file = path.join(process.cwd(), 'features/storefront/components/LocationPicker.tsx')
const compiled = ts.transpileModule(require('node:fs').readFileSync(file, 'utf8'), {
  fileName: file, reportDiagnostics: true,
  compilerOptions: { jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
})
assert.deepEqual(compiled.diagnostics, [])
const site = (id, name = id) => ({ id, name })
const page = (locations, cursor = null) => ({ success: true, data: { locations, hasMoreLocations: !!cursor, nextLocationCursor: cursor } })

// Drive the actual public JSX handlers with deferred page reads. Never select a store.
function picker(overrides = {}) {
  const props = { location: site('home'), locations: [site('home'), site('east')], hasMore: true, nextCursor: 'first', ...overrides }
  let state = [], index, key, nodes, transition
  const requests = []
  const hooks = {
    useState(initial) {
      const i = index++, values = state
      if (!(i in values)) values[i] = initial
      return [values[i], value => { values[i] = typeof value === 'function' ? value(values[i]) : value }]
    },
    useRef: current => hooks.useState({ current })[0],
    useTransition: () => [false, task => { transition = task() }],
  }
  const modules = {
    react: hooks, 'react/jsx-runtime': require('react/jsx-runtime'), 'next/navigation': { useRouter: () => ({}) },
    'lucide-react': { MapPin: 'pin', Search: 'icon' }, '@/components/ui/input': { Input: 'input' },
    '../lib/money': { formatAddress: () => '' }, './rx-ui': {},
    '../lib/data/catalog': { getLocationsPage: query => new Promise((resolve, reject) => requests.push({ query, resolve, reject })) },
  }
  const exports = {}
  Function('exports', 'require', compiled.outputText)(exports, id => modules[id])
  function visit(node) {
    if (Array.isArray(node)) return node.forEach(visit)
    if (!node?.props) return
    nodes.push(node)
    visit(node.props.children)
  }
  function render(change) {
    Object.assign(props, change); nodes = []; index = 0
    let tree = exports.LocationPicker(props)
    if (typeof tree?.type === 'function') {
      if (key !== tree.key) { state = []; key = tree.key }
      tree = tree.type(tree.props)
    }
    visit(tree)
  }
  render()
  const more = () => nodes.find(n => n.type === 'button' && n.props.type === 'button')
  function pending() {
    const request = requests.at(-1), done = transition
    return { query: request.query, async finish(result) {
      if (result instanceof Error) request.reject(result)
      else request.resolve(result)
      await done; render()
    } }
  }
  function edit(value) { nodes.find(n => n.type === 'input').props.onChange({ target: { value } }); render() }
  return { edit, more, render,
    options: () => nodes.filter(n => n.type === 'option').map(n => n.props.children),
    empty: () => nodes.some(n => n.props.children === 'No locations match this search.'),
    alert: () => nodes.some(n => n.props.role === 'alert'),
    locked: () => nodes.find(n => n.type === 'select').props.disabled,
    find(value) { edit(value); nodes.find(n => n.type === 'form').props.onSubmit({ preventDefault() {} }); return pending() },
    next() { more().props.onClick(); return pending() },
  }
}

test('editing a query hides previous options and the previous cursor', async () => {
  const p = picker(); await p.find('north').finish(page([site('north')], 'north2'))
  p.edit('south'); assert.deepEqual(p.options(), ['home']); assert.ok(!p.more())
  p.edit(' north '); assert.deepEqual(p.options(), ['home', 'north']); assert.ok(p.more())
})
test('no-match message belongs only to the applied search', async () => {
  const p = picker(); await p.find('absent').finish(page([])); assert.ok(p.empty())
  p.edit('other'); assert.ok(!p.empty())
})
test('a late first response cannot replace the newer results or cursor', async () => {
  const p = picker(), old = p.find('east'), current = p.find('west')
  await current.finish(page([site('west')], 'w2')); await old.finish(page([site('east')]))
  assert.deepEqual(p.options(), ['home', 'west'])
  const next = p.next(); assert.deepEqual(next.query, { search: 'west', after: 'w2' })
  await next.finish(page([site('west'), site('west2')]))
  assert.deepEqual(p.options(), ['home', 'west', 'west2']); assert.ok(!p.more())
})
test('an obsolete continuation cannot append or erase the next search cursor', async () => {
  const p = picker(), old = p.next()
  await p.find('new').finish(page([site('new')], 'new2')); await old.finish(page([site('stale')]))
  assert.deepEqual(p.options(), ['home', 'new']); assert.ok(p.more())
})
test('edit and return invalidates even a late failure for the same term', async () => {
  const p = picker(), old = p.find('east'); p.edit('west'); p.edit('east')
  await old.finish({ success: false }); assert.ok(!p.alert())
})
test('transport failure can retry with a fresh search and retains selection lock', async () => {
  const p = picker({ lockedReason: 'Locked' }); await p.find('east').finish(new Error('offline'))
  assert.ok(p.alert()); assert.ok(p.locked()); await p.find('east').finish(page([site('east')]))
  assert.ok(!p.alert()); assert.ok(p.locked()); assert.deepEqual(p.options(), ['home', 'east'])
})
test('refreshed first page replaces cached labels and pagination at the same location', async () => {
  const p = picker(), old = p.next()
  p.render({ locations: [site('home'), site('east', 'Renamed')], hasMore: false, nextCursor: null })
  await old.finish(page([site('removed')], 'obsolete'))
  assert.deepEqual(p.options(), ['home', 'Renamed']); assert.ok(!p.more())
})
test('active location label and cursor are current after a refresh', async () => {
  const p = picker(); p.render({ location: site('home', 'Current'), nextCursor: 'updated' })
  assert.deepEqual(p.options(), ['Current', 'east']); const next = p.next()
  assert.deepEqual(next.query, { search: null, after: 'updated' }); await next.finish(page([site('later')]))
  assert.deepEqual(p.options(), ['Current', 'east', 'later'])
})
