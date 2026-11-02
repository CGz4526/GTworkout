import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
const module={exports:{}}
vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/exerciseSelection.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports})
const {exerciseParts,selectExercises,exerciseUsage,sortExercisesByUsage,usageOf,EMPTY_USAGE}=module.exports
const source=[{id:'c2',name:'哑铃卧推',bodyPart:'胸'},{id:'x',name:'Cable划船',bodyPart:'背'},{id:'c1',name:'杠铃卧推',bodyPart:'胸'},{id:'custom',name:'康复动作',bodyPart:'康复'},{id:'c0',name:'杠铃卧推',bodyPart:'胸'}]
const before=JSON.stringify(source)
assert.deepEqual(Array.from(exerciseParts(source)),['胸','背','肩','腿','二头','三头','核心','康复'])
assert.equal(selectExercises(source,'胸',' 卧推 ').length,3)
assert.equal(selectExercises(source,'背','卧推').length,0)
assert.equal(selectExercises(source,'',' cable ')[0].id,'x')
assert.deepEqual(Array.from(selectExercises(source,'胸','杠铃'),item=>item.id),['c0','c1'])
assert.equal(selectExercises(source,'康复','')[0].id,'custom')
assert.equal(JSON.stringify(source),before)
assert.equal(exerciseParts([]).length,7)

// 使用频次排序：练得多的排前面，没用过的按名称兜底。
const record = (id, name) => ({ exerciseId: id, exerciseName: name, sets: [{ completed: true }] })
const session = (entries, extra = {}) => ({ date: '2026-10-01T02:00:00.000Z', finished: true, exercises: entries, ...extra })
const sessions = [
  session([record('c1', '杠铃卧推'), record('c2', '哑铃卧推')]),
  session([record('c1', '杠铃卧推')]),
  session([record('c1', '杠铃卧推'), record('c1', '杠铃卧推')]), // 同一场重复出现只算一次
  { ...session([record('x', 'Cable划船')]), finished: false }, // 未完成不算
  session([record('x', 'Cable划船')], { trainingType: 'REST' }), // 休息日不算
]
const usage = exerciseUsage(sessions)
assert.equal(usageOf({ id: 'c1', name: '杠铃卧推', bodyPart: '胸' }, usage), 3)
assert.equal(usageOf({ id: 'c2', name: '哑铃卧推', bodyPart: '胸' }, usage), 1)
assert.equal(usageOf({ id: 'x', name: 'Cable划船', bodyPart: '背' }, usage), 0)
assert.equal(usageOf({ id: 'c1', name: '杠铃卧推', bodyPart: '胸' }, EMPTY_USAGE), 0)

// 旧记录只存动作名时也能命中。
const legacy = exerciseUsage([session([{ exerciseId: 'renamed-id', exerciseName: '哑铃卧推' }])])
assert.equal(usageOf({ id: 'c2', name: '哑铃卧推', bodyPart: '胸' }, legacy), 1)

assert.deepEqual(Array.from(selectExercises(source, '胸', '', usage), item => item.id), ['c0', 'c1', 'c2'])
assert.deepEqual(Array.from(sortExercisesByUsage(source, usage).slice(0, 3), item => item.id), ['c0', 'c1', 'c2'])
assert.equal(sortExercisesByUsage(source, usage).length, source.length)
assert.equal(JSON.stringify(source), before, '排序不能改动输入')
assert.equal(selectExercises(source, '背', '', usage)[0].id, 'x')

console.log('Exercise selection: scoped search, all parts, custom categories, usage ordering, stable tiebreak and immutable input passed')
