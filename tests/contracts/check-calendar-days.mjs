import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
const code = ts.transpileModule(readFileSync('src/lib/calendarDays.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText
const exports = {}; new Function('exports',code)(exports)
const day=exports.calendarDayStatus, markerKind=exports.sessionMarkerKind, today='2026-10-30'
assert.equal(day('2026-10-31',{},today),'future')
assert.equal(day('2026-10-29',{},today),'unrecorded')
assert.equal(day('2026-10-29',{rest:true},today),'rest')
assert.equal(day(today,{strength:true,rest:true},today),'strength')
assert.equal(day(today,{aerobic:true},today),'aerobic')
assert.equal(day(today,{strength:true,aerobic:true},today),'mixed')
assert.equal(markerKind({trainingType:'AEROBIC',aerobic:false,exercises:[],startTime:123}),'aerobic')
assert.equal(markerKind({trainingType:'STRENGTH',aerobic:true,exercises:[],startTime:123}),'strength')
assert.equal(markerKind({trainingType:'REST',aerobic:true,exercises:[],startTime:123}),'rest')
assert.equal(markerKind({aerobic:true,exercises:[],startTime:123}),'aerobic')
assert.equal(markerKind({exercises:[],startTime:undefined}),'rest')

// 角标契约：有氧日不能因为同日还有力量就丢掉有氧角标（2026-11-02 回归）。
const marks=exports.calendarMarks, markClass=exports.CALENDAR_MARK_CLASS
assert.deepEqual(marks('mixed'),['aerobic','mixed-strength'])
assert.deepEqual(marks('aerobic'),['aerobic'])
assert.deepEqual(marks('strength'),[])
assert.deepEqual(marks('rest'),['rest'])
assert.deepEqual(marks('unrecorded'),['empty'])
assert.deepEqual(marks('future'),[])

// 每个角标都要在样式表里有可见规则，否则标记存在但看不见。
const css=readFileSync('src/index.css','utf8')
const rule=name=>{const start=css.indexOf(`.${name}`);if(start<0)return '';const open=css.indexOf('{',start),close=css.indexOf('}',open);return open<0||close<0?'':css.slice(open+1,close)}
for(const [mark,name] of Object.entries(markClass)) assert.ok(rule(name).trim().length>0,`${mark} 角标缺少可见样式`)
assert.match(rule(markClass.aerobic),/border-top:\s*13px solid var\(--color-aerobic\)/)
assert.match(rule(markClass['mixed-strength']),/border-bottom:\s*10px solid var\(--color-strength\)/)
const stats=readFileSync('src/pages/Stats.tsx','utf8')
assert.match(stats,/calendarMarks\(status\)/)
assert.match(stats,/CALENDAR_MARK_CLASS/)
console.log('Calendar: 6 state checks + 5 marker checks + 6 mark/CSS checks passed')
