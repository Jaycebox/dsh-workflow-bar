/**
 * Smoke test for the browser half.
 *
 * `node --check` is not enough here: the bundle is a script that registers a
 * factory, and the stylesheet is one large template literal. A stray backtick
 * inside that CSS closes the literal early, and the remaining fragment can
 * still parse as valid JavaScript — the file passes a syntax check and then
 * throws at evaluation, so the plugin silently registers nothing.
 *
 * This test evaluates the bundle against stubs and asserts both surfaces.
 * Run it after editing lib/client.js:
 *
 *   node dsh-workflow-bar/test/client-smoke.mjs
 */

import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

const here = path.dirname(fileURLToPath(import.meta.url))
const source = fs.readFileSync(path.join(here, '..', 'lib', 'client.js'), 'utf8')

// The stylesheet literal must close exactly once, with no backtick inside.
const opener = 'const STYLES = `'
const start = source.indexOf(opener)
assert.ok(start >= 0, 'STYLES declaration must exist')
const bodyStart = start + opener.length
const bodyEnd = source.indexOf('`', bodyStart)
assert.ok(bodyEnd > bodyStart, 'STYLES template literal must close')
const css = source.slice(bodyStart, bodyEnd)
assert.ok(!css.includes('`'), 'CSS body must not contain a backtick')
assert.match(css, /\.wfb-list > \.wfb-search \{ width: auto;/u, 'the search width rule must survive')

/** Minimal React stand-in: enough for module evaluation, not for rendering. */
const react = {
  createElement: (type, props,...children) => ({ type, props, children }),
  useState: value => [value, () => {}],
  useEffect: () => {},
  useMemo: run => run(),
  useCallback: fn => fn,
  useRef: value => ({ current: value }),
}

const registrations = []
const injections = []
const effects = []
const decorations = []
let focused = 0
let lastFacade
let loaded

const sandbox = {
  window: {
    __ModuleLoader__: { load: registration => { loaded = registration } },
    addEventListener() {},
    removeEventListener() {},
    confirm: () => true,
  },
  document: {
    getElementById: () => null,
    createElement: () => ({ style: {}, setAttribute() {}, appendChild() {}, removeChild() {} }),
    head: { appendChild() {} },
    body: { appendChild() {}, removeChild() {} },
    addEventListener() {},
    removeEventListener() {},
    visibilityState: 'visible',
    execCommand: () => true,
  },
  navigator: { clipboard: { writeText: async () => {} } },
  console,
  setTimeout,
  clearTimeout,
  // One canned library listing, as the panel's own API would return it.
  fetch: async () => ({
    ok: true,
    status: 200,
    json: async () => ({
      ok: true,
      directory: '~/.dsh/workflows',
      workflows: [
        { name: 'open-bilibili', description: '打开 bilibili', argsHint: '目标', defaultInput: '首页' },
        { name: 'dual-engine-search', description: '双源检索', argsHint: '检索主题' },
      ],
      broken: [],
    }),
  }),
}
vm.createContext(sandbox)
vm.runInContext(source, sandbox, { filename: 'client.js' })

assert.ok(loaded, 'the bundle must register itself with window.__ModuleLoader__.load')
assert.equal(loaded.id, 'dsh-workflow-bar', 'the factory id must equal the package name')

const exported = loaded.factory(() => react)
assert.equal(typeof exported.apply, 'function')
assert.deepEqual([...exported.inject], ['slots'])

/** One session-scope stand-in: `sessions.scope(id)` returns it. */
const sessionScope = { sessionId: 'session-1' }

/** The scope `ctx.inject(['commandUi','sessions','conversation'], …)` hands the plugin. */
const pickerScope = {
  commandUi: {
    decorate(decoration) {
      decorations.push(decoration)
      return () => {}
    },
  },
  sessions: {
    scope(sessionId) {
      return sessionId === 'session-1' ? sessionScope : undefined
    },
  },
  conversation: {
    input: {
      for(actx) {
        assert.equal(actx, sessionScope, 'the facade must be resolved for the picked session')
        lastFacade = {
          drafts: [],
          setDraft(text) { this.drafts.push(text) },
          focus() { focused += 1 },
        }
        return lastFacade
      },
    },
  },
  effect(fn, label) {
    const dispose = fn()
    assert.equal(typeof dispose, 'function', `effect "${label}" must return a disposer`)
    effects.push(label)
    return dispose
  },
}

exported.apply({
  effect(fn, label) {
    const dispose = fn()
    assert.equal(typeof dispose, 'function', `effect "${label}" must return a disposer`)
    effects.push(label)
    return dispose
  },
  slots: {
    inject(name, callback) {
      injections.push(name)
      callback()
      return () => {}
    },
    register(options, component) {
      registrations.push({ options, component })
      return () => {}
    },
  },
  inject(dependencies, callback) {
    // The sandbox owns this array; spread it before comparing across realms.
    assert.deepEqual([...dependencies], ['commandUi', 'sessions', 'conversation'])
    return callback(pickerScope)
  },
  get: () => undefined,
})

assert.deepEqual(injections.sort(), ['main', 'sidebar.panellist'])
assert.equal(effects.length, 2, 'the stylesheet and the picker must each own one effect')
const row = registrations.find(entry => entry.options.name === 'sidebar.panellist')
const panel = registrations.find(entry => entry.options.name === 'main')
assert.ok(row, 'the sidebar row must register')
assert.ok(panel, 'the main panel must register')
assert.equal(row.options.id, 'workflow-bar')
assert.equal(row.options.label, 'Workflow 库')
assert.equal(panel.options.key, 'workflow-bar', 'the row id and the main key must match')
assert.deepEqual(Object.keys(panel.options.inject()), ['close'])
assert.equal(row.component({ size: 18, active: true })?.type, 'svg', 'the row icon must render')

// The `/workflow` picker: one bare-invocation decoration over the Host command.
assert.equal(decorations.length, 1, 'exactly one command decoration')
const picker = decorations[0]
assert.equal(picker.name, 'workflow')
assert.equal(picker.ui.kind, 'popupSelect')
assert.equal(picker.available({ sessionId: 'session-1' }), true)
const options = await picker.ui.options({ sessionId: 'session-1' }, new AbortController().signal)
assert.equal(options.length, 2)
assert.equal(options[0].id, 'open-bilibili')
assert.match(options[0].detail, /默认：首页/u)
assert.match(options[1].detail, /输入：检索主题/u)
await picker.ui.onSelect(options[0], { sessionId: 'session-1' })
assert.equal(lastFacade.drafts.length, 1, 'selecting a row must write exactly one draft')
assert.equal(lastFacade.drafts[0], '/workflow open-bilibili ', 'the draft must be the completed command')
assert.equal(focused, 1, 'selecting a row must hand focus back to the composer')
await assert.rejects(
  async () => picker.ui.onSelect(options[0], { sessionId: 'unknown' }),
  /还没被保留/u,
  'an unresolvable session must report instead of silently doing nothing',
)

console.log('client smoke passed')
