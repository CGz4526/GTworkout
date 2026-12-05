import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

let queries = 0
let result
const identity = { user: { id: 'A' }, ready: true, checking: false, message: '' }
const module = { exports: {} }
const mocks = {
  react: { createContext: value => ({ value }), useContext: context => context.value, useMemo: fn => fn(), useRef: () => ({ current: null }), useEffect: () => {} },
  'dexie-react-hooks': { useLiveQuery: () => { queries++; return result } },
  './accountContext': { useAccount: () => identity },
  './accountTraining': { ensureAccountRestDays: async () => 0 }, './accountResources': {},
}
vm.runInNewContext(ts.transpileModule(readFileSync('src/data/useWorkspace.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, { module, exports: module.exports, require: key => mocks[key] })
const { useWorkspace, useWorkspaceSnapshot, WorkspaceContext } = module.exports
const data = { sessions: [{ id: 'synthetic-A' }], exercises: [], exerciseDefinitions: [], templates: [], weights: [], issue: '' }
result = { account: 'A', data }
WorkspaceContext.value = useWorkspaceSnapshot('A')
const baseline = queries
assert.equal(useWorkspace().sessions[0].id, 'synthetic-A')
assert.equal(useWorkspace().sessions, data.sessions)
assert.equal(useWorkspace().loading, false)
assert.equal(queries, baseline, 'page and nested consumers must reuse the provider snapshot without mounting new IndexedDB queries')
const other = useWorkspaceSnapshot('B')
assert.equal(other.loaded, false)
assert.equal(other.data.sessions.length, 0, 'a delayed A result must not fill B')
const guest = useWorkspaceSnapshot(undefined)
assert.equal(guest.loaded, true)
assert.equal(guest.data.sessions.length, 0, 'logout immediately removes the previous account snapshot')
console.log('Workspace sharing: consumer reuse, stable data references, loading state, cross-account late-result fence and logout clearing passed')
