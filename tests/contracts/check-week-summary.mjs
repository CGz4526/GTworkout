import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

function load(path, dependencies = {}) {
  const module = { exports: {} }
  const code = ts.transpileModule(readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  vm.runInNewContext(code, {
    module, exports: module.exports, Date,
    require: name => {
      assert.ok(name in dependencies, `Unexpected import ${name}`)
      return dependencies[name]
    },
  })
  return module.exports
}

const date = load('src/lib/date.ts')
const { currentWeek, isRestSession, weekTraining } = load('src/lib/week.ts', { './date': date })
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString()
const session = (date, other = {}) => ({ date, finished: true, duration: 600, exercises: [{ exerciseId: 'synthetic', sets: [] }], ...other })

const monday = new Date(2026, 10, 2, 10)
const week = currentWeek(monday)
assert.equal(week.length, 7)
assert.equal(week[0].key, '2026-11-02')
assert.equal(week[6].key, '2026-11-08')
assert.equal(week[0].label, '一')
assert.equal(week[0].today, true)
assert.equal(week[6].future, true)
assert.equal(week.filter(day => day.today).length, 1)

assert.equal(isRestSession(session(at(2026, 11, 2), { trainingType: 'REST', exercises: [] })), true)
assert.equal(isRestSession(session(at(2026, 11, 2), { exercises: [], startTime: undefined })), true)
assert.equal(isRestSession(session(at(2026, 11, 2), { exercises: [], startTime: 123 })), false)
assert.equal(isRestSession(session(at(2026, 11, 2), { aerobic: true, exercises: [] })), false)

const records = [
  session(at(2026, 11, 2, 9), { duration: 1800 }),
  session(at(2026, 11, 2, 18), { duration: 1200, aerobic: true }),
  session(at(2026, 11, 3), { trainingType: 'REST', duration: 0, exercises: [] }),
  session(at(2026, 11, 4), { duration: 600 }),
  session(at(2026, 11, 1), { duration: 900 }),
  session(at(2026, 11, 2, 20), { finished: false }),
  { date: 'invalid', finished: true, duration: 100, exercises: [] },
]
const before = JSON.stringify(records)
const result = weekTraining(records, monday)
assert.equal(result.trainedDays, 1)
assert.equal(result.count, 2)
assert.equal(result.duration, 3000)
assert.equal(result.days[0].trained, true)
assert.equal(result.days[1].trained, false)
assert.equal(JSON.stringify(records), before)

const sunday = new Date(2026, 10, 8, 23)
const sundayResult = weekTraining([session(at(2026, 11, 8, 8), { duration: 420 })], sunday)
assert.equal(sundayResult.trainedDays, 1)
assert.equal(sundayResult.days[6].today, true)
assert.equal(sundayResult.days[6].future, false)
assert.equal(sundayResult.days[0].key, '2026-11-02')

const futureOnly = weekTraining([session(at(2026, 11, 4), { duration: 600 })], monday)
assert.equal(futureOnly.trainedDays, 0)
assert.equal(futureOnly.count, 0)
assert.equal(futureOnly.duration, 0)

// 往回翻周：上一周（10/26–11/1）单独统计，右箭头只在当前周可用。
assert.equal(result.label, '本周')
assert.equal(result.current, true)
const previous = weekTraining(records, monday, 1)
assert.deepEqual(Array.from(previous.days, day => day.key), ['2026-10-26', '2026-10-27', '2026-10-28', '2026-10-29', '2026-10-30', '2026-10-31', '2026-11-01'])
assert.equal(previous.label, '10/26–11/1')
assert.equal(previous.current, false)
assert.equal(previous.trainedDays, 1)
assert.equal(previous.count, 1)
assert.equal(previous.duration, 900)
assert.equal(previous.days[6].trained, true)
assert.equal(previous.days[6].today, false)
assert.equal(previous.days.some(day => day.future), false)
const older = weekTraining(records, monday, 2)
assert.equal(older.label, '10/19–10/25')
assert.equal(older.trainedDays, 0)
assert.equal(older.count, 0)
assert.equal(currentWeek(monday, 2)[0].key, '2026-10-19')

console.log('PASS: week starts Monday, rest/unfinished/future/outside-week excluded, week paging by offset, same-day count preserved, input unchanged')
