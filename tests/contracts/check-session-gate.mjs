import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

function load(path, dependencies = {}) {
  const module = { exports: {} }
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, {
    module, exports: module.exports,
    require: name => {
      assert.ok(name in dependencies, `Unexpected import ${name}`)
      return dependencies[name]
    },
  })
  return module.exports
}

const set = load('src/lib/set.ts', { '../types': {} })
const { isTooShortToRecord, MIN_SESSION_SECONDS } = load('src/lib/session.ts', { './set': set, '../types': {} })

// 力量训练不足 1 分钟属于误触，直接丢弃；0 表示「时长未知」，允许保存。
assert.equal(MIN_SESSION_SECONDS, 60)
assert.equal(isTooShortToRecord(59), true)
assert.equal(isTooShortToRecord(60), false)
assert.equal(isTooShortToRecord(0), false)

// 有氧豁免：几十秒的爬楼、短跑也要能存，用户之后再改时长。
assert.equal(isTooShortToRecord(59, { aerobic: true }), false)
assert.equal(isTooShortToRecord(1, { aerobic: true }), false)
assert.equal(isTooShortToRecord(0, { aerobic: true }), false)
assert.equal(isTooShortToRecord(600, { aerobic: true }), false)

console.log('Session gate: strength <1min rejected, unknown duration allowed, aerobic short records saved')
