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
const api = load('src/lib/trendBitmap.ts', { './date': date })
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).toISOString()
const strength = (key, extra = {}) => ({ date: at(...key.split('-').map(Number)), finished: true, duration: 600, exercises: [{ exerciseId: 'x', sets: [] }], startTime: 1, ...extra })
const aerobic = (key, extra = {}) => ({ ...strength(key), aerobic: true, exercises: [], ...extra })
const rest = (key, extra = {}) => ({ ...strength(key), trainingType: 'REST', exercises: [], startTime: undefined, ...extra })

const now = new Date(2026, 10, 18, 10)
const sessions = [
  strength('2026-11-16'),
  { ...strength('2026-11-17'), finished: false },
  rest('2026-11-17'),
  strength('2026-11-18'),
  aerobic('2026-11-18'),
  strength('2026-11-25'),
  strength('2026-10-03'),
]

const week = api.buildTrend(sessions, '1w', now)
assert.equal(week.sections.length, 1)
assert.equal(week.sections[0].days.length, 7)
assert.equal(week.sections[0].days[0].key, '2026-11-16')
assert.equal(week.sections[0].days[6].key, '2026-11-22')
assert.equal(week.trainingDays, 2)
assert.equal(week.strengthDays, 2)
assert.equal(week.aerobicDays, 1)
assert.equal(week.restDays, 1)
assert.equal(week.sections[0].days[1].rest, true)
assert.equal(week.sections[0].days[2].strength && week.sections[0].days[2].aerobic, true)

const month = api.buildTrend(sessions, '1m', now)
assert.equal(month.sections.length, 1)
assert.equal(month.sections[0].label, '11月')
assert.equal(month.sections[0].days.length, 30)
assert.equal(month.sections[0].days[0].day, 1)
assert.equal(month.sections[0].days[29].day, 30)
assert.equal(month.sections[0].days[30 - 1].future, true)
assert.equal(month.sections[0].days.find(day => day.day === 19).future, true)
assert.equal(month.sections[0].days.find(day => day.day === 18).future, false)
assert.equal(month.sections[0].days.find(day => day.day === 25).strength, false)
assert.equal(month.trainingDays, 2)

const quarter = api.buildTrend(sessions, '3m', now)
assert.equal(quarter.sections.map(section => section.label).join(','), '9月,10月,11月')
assert.equal(quarter.sections[0].days.length, 30)
assert.equal(quarter.sections[1].days.length, 31)
assert.equal(quarter.sections[2].days.length, 30)
assert.equal(quarter.sections[1].days.find(day => day.day === 3).strength, true)
assert.equal(quarter.trainingDays, 3)

// 往回翻页：1周、1月、3月都能看历史周期，offset 0 才是当前。
assert.equal(api.buildTrend(sessions, '1w', now).period.current, true)
assert.equal(api.buildTrend(sessions, '1w', now).period.label, '本周')
const lastWeek = api.buildTrend(sessions, '1w', now, 1)
assert.equal(lastWeek.sections[0].days[0].key, '2026-11-09')
assert.equal(lastWeek.sections[0].days[6].key, '2026-11-15')
assert.equal(lastWeek.sections[0].label, '11/9–11/15')
assert.equal(lastWeek.period.label, '11/9–11/15')
assert.equal(lastWeek.period.current, false)
assert.equal(lastWeek.trainingDays, 0)

const lastMonth = api.buildTrend(sessions, '1m', now, 1)
assert.equal(lastMonth.sections[0].label, '10月')
assert.equal(lastMonth.sections[0].days.length, 31)
assert.equal(lastMonth.sections[0].days.find(day => day.day === 3).strength, true)
assert.equal(lastMonth.trainingDays, 1)
assert.equal(lastMonth.period.label, '10月')
assert.equal(lastMonth.period.current, false)
assert.equal(api.buildTrend(sessions, '1m', now, 2).sections[0].label, '9月')

const previousQuarter = api.buildTrend(sessions, '3m', now, 1)
assert.equal(previousQuarter.sections.map(section => section.label).join(','), '6月,7月,8月')
assert.equal(previousQuarter.trainingDays, 0)
assert.equal(previousQuarter.period.label, '6月–8月')

// 跨年也要显示年份，不能把去年的月份写成今年的。
const january = new Date(2026, 0, 15, 10)
assert.equal(api.buildTrend([], '3m', january).sections.map(section => section.label).join(','), '2025年11月,2025年12月,1月')
assert.equal(api.buildTrend([], '3m', january, 1).sections.map(section => section.label).join(','), '2025年8月,2025年9月,2025年10月')
assert.equal(api.buildTrend([], '3m', january, 1).period.label, '2025年8月–10月')

// 跨年的周也要能翻页，标签显示两边的月/日。
const monday = new Date(2026, 0, 5, 10)
assert.equal(api.buildTrend([], '1w', monday, 1).sections[0].days[0].key, '2025-12-29')
assert.equal(api.buildTrend([], '1w', monday, 1).sections[0].days[6].key, '2026-01-04')
assert.equal(api.buildTrend([], '1w', monday, 1).period.label, '12/29–1/4')
assert.equal(api.buildTrend([], '1w', monday, 0).period.current, true)

assert.equal(api.sessionKind({ trainingType: 'REST', aerobic: true, exercises: [], startTime: 1 }), 'rest')
assert.equal(api.sessionKind({ aerobic: true, exercises: [], startTime: undefined }), 'aerobic')
assert.equal(api.sessionKind({ exercises: [], startTime: undefined }), 'strength')
assert.equal(api.sessionKind({ exercises: [], startTime: 1 }), 'strength')
assert.equal(api.sessionKind({ trainingType: 'STRENGTH', aerobic: true, exercises: [], startTime: 1 }), 'strength')

const snapshot = JSON.stringify(sessions)
api.buildTrend(sessions, '3m', now)
assert.equal(JSON.stringify(sessions), snapshot)
assert.equal(api.trendDayLabels(undefined).join('/'), '未记录')
assert.equal(api.trendDayLabels({ key: '2026-11-19', day: 19, weekday: 4, strength: false, aerobic: false, rest: false, future: true }).join('/'), '未来')
assert.equal(api.trendDayLabels({ key: '2026-11-18', day: 18, weekday: 3, strength: true, aerobic: true, rest: false, future: false }).join('/'), '力训/有氧')

console.log('PASS: natural week/month/quarter ranges, type aggregation, future dimming, rest-only and deduped training days')
