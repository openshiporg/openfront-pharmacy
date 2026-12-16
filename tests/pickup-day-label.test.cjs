const test = require('node:test')
const assert = require('node:assert/strict')
const ts = require('typescript')
function transpile(source) {
  const { outputText, diagnostics } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    reportDiagnostics: true,
  })
  assert.deepEqual(diagnostics, [])
  return outputText
}
const source = require('node:fs').readFileSync('features/pharmacy/pickup-slots.ts','utf8')
const pickupDayLabel = Function(transpile(source.replace(/^import type .*$/gm,'').replace(/^export /gm,''))+'\nreturn pickupDayLabel')()
const zone = 'America/New_York'
for (const [now,slot,label] of [
 ['2026-03-08T04:40Z','2026-03-08T15:00Z','Tomorrow'],
 ['2026-03-08T04:40Z','2026-03-09T15:00Z','Mon, Mar 9'],
 ['2026-11-01T04:30Z','2026-11-02T15:00Z','Tomorrow'],
 ['2026-11-01T04:30Z','2026-11-01T15:00Z','Today'],
 ['2026-12-31T22:00Z','2027-01-01T15:00Z','Tomorrow']
 ]) {
  test(now+' to '+slot+' is '+label, () => {
    assert.equal(pickupDayLabel(slot, zone, new Date(now)), label)
  })
}
