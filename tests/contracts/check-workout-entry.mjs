import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'

const module = { exports: {} }
const code = ts.transpileModule(readFileSync(new URL('../../src/lib/workoutEntry.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText
vm.runInNewContext(code, { module, exports: module.exports })
const { editSetWeight, appendWorkoutSet, removeWorkoutSet, keyboardWeightPreferred, changeWorkoutWeight, previousWorkoutSet, toggleWorkoutSetType, moveItem, workoutSetNumber, hasProtectedTrailingSets } = module.exports
const ordered = [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
assert.deepEqual(Array.from(moveItem(ordered, 1, 0), item => item.id), ['b', 'a', 'c'])
assert.deepEqual(Array.from(moveItem(ordered, 1, 2), item => item.id), ['a', 'c', 'b'])
assert.equal(moveItem(ordered, 0, -1), ordered)
assert.deepEqual(Array.from(ordered, item => item.id), ['a', 'b', 'c'])
console.log('PASS: one-step reorder preserves item identity and boundary state')
const mixedGroups = [{warmup:true,reps:10},{reps:10},{warmup:true,reps:8},{reps:8}]
assert.deepEqual([0,1,2,3].map(i=>workoutSetNumber(mixedGroups,i)), [1,1,2,2])
assert.equal(hasProtectedTrailingSets([{reps:12,completed:false},{reps:12,completed:false}],1,12), false, 'unchanged planned reps do not block batch reduction')
assert.equal(hasProtectedTrailingSets([{reps:12,completed:false},{reps:8,completed:false}],1,12), true, 'changed reps protect a trailing set')
assert.equal(hasProtectedTrailingSets([{reps:12,completed:false},{reps:12,weight:20,completed:false}],1,12), true, 'entered weight protects a trailing set')
console.log('PASS: working and warmup numbering plus planned-rep-aware bulk removal')
const make = sets => ({ id: 'exercise-stable', exerciseId: 'barbell', exerciseName: '杠铃卧推', sets })
const source = make([
  { id: 'warm', warmup: true, reps: 10, completed: false },
  { id: 'work1', reps: 10, completed: false },
  { id: 'work2', weight: 50, reps: 8, completed: false },
  { id: 'work3', reps: 8, completed: false },
  { id: 'done', reps: 8, completed: true },
])
const changed = editSetWeight(source, 0, 20)
assert.deepEqual(Array.from(changed.sets, s => s.weight), [20, 20, 50, 50, undefined])
assert.deepEqual(Array.from(source.sets, s => s.weight), [undefined, undefined, 50, undefined, undefined])
assert.deepEqual(Array.from(changed.sets, s => s.id), ['warm', 'work1', 'work2', 'work3', 'done'])
assert.equal(editSetWeight(changed, 2, undefined).sets[3].weight, 50)
assert.equal(editSetWeight(source, 2, 0).sets[3].weight, 0)
assert.equal(editSetWeight(source, 2, 30).sets[1].weight, undefined)
console.log('PASS: forward-only inheritance preserves explicit weights, zero, completed blanks and stable IDs')

const extraWarmup = appendWorkoutSet(changed, true)
assert.deepEqual(Array.from(extraWarmup.sets.slice(0, 3), s => !!s.warmup), [true, true, false])
assert.equal(extraWarmup.sets[1].weight, 20)
assert.equal(extraWarmup.sets[2].id, 'work1')
const extraWork = appendWorkoutSet(changed, false)
assert.equal(extraWork.sets.at(-1).weight, 50)
assert.equal(extraWork.sets.at(-1).warmup, undefined)
const noWarmups = make([{ weight: 80, reps: 5, completed: false }])
assert.equal(appendWorkoutSet(noWarmups, true).sets[0].weight, undefined, 'never inherit backward from a later heavy working set')
assert.equal(removeWorkoutSet(extraWarmup, 1).sets[1].id, 'work1')
assert.equal(removeWorkoutSet(extraWarmup, 1).sets[0].id, 'warm')
console.log('PASS: warmups precede working sets; addition/removal preserves recorded rows and appropriate inheritance')

for (const name of ['杠铃卧推', '哑铃弯举', '深蹲', '罗马尼亚硬拉', '壶铃摆动', 'Dumbbell row']) assert.equal(keyboardWeightPreferred(name), true)
for (const name of ['绳索下压', '坐姿划船', '卷腹', '史密斯深蹲', '器械卧推']) assert.equal(keyboardWeightPreferred(name), false)
console.log('PASS: free-weight names prefer keyboard; other controls keep wheel defaults')

const empty = make([{id:'one',completed:false},{id:'two',completed:false},{id:'three',completed:false}])
let tracked = changeWorkoutWeight(empty,0,100)
assert.deepEqual(Array.from(tracked.exercise.sets,s=>s.weight),[100,100,100])
tracked = changeWorkoutWeight(tracked.exercise,1,90,tracked.origins)
assert.deepEqual(Array.from(tracked.exercise.sets,s=>s.weight),[100,90,90])
tracked = changeWorkoutWeight(tracked.exercise,1,80,JSON.parse(JSON.stringify(tracked.origins)))
assert.deepEqual(Array.from(tracked.exercise.sets,s=>s.weight),[100,80,80])
tracked = changeWorkoutWeight(tracked.exercise,2,75,tracked.origins)
tracked = changeWorkoutWeight(tracked.exercise,1,70,tracked.origins)
assert.equal(tracked.exercise.sets[2].weight,75,'manual third set is protected')
tracked.exercise.sets[2].completed=true
tracked.origins.three='auto'
assert.equal(changeWorkoutWeight(tracked.exercise,1,60,tracked.origins).exercise.sets[2].weight,75,'completed automatic set is protected')
const recorded = make([{id:'a',weight:100,completed:true},{id:'b',weight:90,completed:true}])
assert.equal(previousWorkoutSet(recorded,false).weight,90)
assert.equal(appendWorkoutSet(recorded,false,'inherit').sets.at(-1).weight,90)
assert.equal(appendWorkoutSet(recorded,false,'blank').sets.at(-1).weight,undefined)
assert.equal(changeWorkoutWeight(make([{id:'a',weight:100,completed:false},{id:'b',completed:false}]),0,90,{b:'blank'}).exercise.sets[1].weight,undefined)
assert.equal(appendWorkoutSet(make([{id:'a',weight:0,completed:true}]),false,'inherit').sets.at(-1).weight,0)
console.log('PASS: auto-filled weights follow repeated edits; manual/completed/new-input groups stay protected; 100/90 appends 90 or blank')

const flaggedSource=make([{id:'first',weight:60,reps:10,rpe:8,completed:true},{id:'middle',weight:40,reps:12,rpe:7,completed:false},{id:'last',weight:55,reps:8,completed:true}])
const flagged=toggleWorkoutSetType(flaggedSource,1)
assert.equal(flagged.sets[1].warmup,true)
assert.equal(JSON.stringify(flagged.sets[1]),JSON.stringify({...flaggedSource.sets[1],warmup:true}))
assert.equal(flaggedSource.sets[1].warmup,undefined)
assert.equal(JSON.stringify(toggleWorkoutSetType(flagged,1).sets[1]),JSON.stringify({...flaggedSource.sets[1],warmup:false}))
assert.deepEqual(Array.from(appendWorkoutSet(flagged,false,'inherit').sets.slice(0,3),s=>s.id),['first','middle','last'])
assert.equal(appendWorkoutSet(flagged,false,'inherit').sets.at(-1).weight,55)
assert.equal(toggleWorkoutSetType(flagged,-1),flagged)
console.log('PASS: per-set warmup toggle preserves all logged values/IDs/order, is reversible, and appending keeps mixed group order')

const quickSource=make([{id:'q1',weight:100,reps:8,completed:true},{id:'q2',weight:90,reps:6,completed:false}])
const quick=appendWorkoutSet(quickSource,false,'inherit')
assert.equal(quick.sets.at(-1).weight,90)
assert.equal(quick.sets.at(-1).reps,6)
assert.equal(quick.sets.at(-1).completed,false)
assert.notEqual(quick.sets.at(-1).warmup,true)
const blankQuick=appendWorkoutSet(make([{id:'blank',reps:12,completed:false}]),false,'inherit')
assert.equal(blankQuick.sets.at(-1).weight,undefined)
assert.equal(blankQuick.sets.at(-1).reps,12)
console.log('PASS: one-click addition inherits actual previous weight/reps, remains unfinished/formal, and tolerates empty weight')
