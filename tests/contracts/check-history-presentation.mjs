import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
function load(path){const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports});return module.exports}
const {historySwipeOffset,snapHistorySwipe}=load('src/lib/historySwipe.ts')
assert.equal(historySwipeOffset(-120,3),-80);assert.equal(historySwipeOffset(120,3),80);assert.equal(historySwipeOffset(10,80),0);assert.equal(snapHistorySwipe(-55),-80);assert.equal(snapHistorySwipe(25),0)
const {templateBodyPart}=load('src/lib/templateBodyPart.ts')
const definitions=[{id:'c',bodyPart:'胸'},{id:'b',bodyPart:'背'},{id:'a1',bodyPart:'二头'},{id:'a2',bodyPart:'三头'}]
assert.equal(templateBodyPart({items:[{exerciseId:'c'},{exerciseId:'c'},{exerciseId:'b'}]},definitions),'胸')
assert.equal(templateBodyPart({items:[{exerciseId:'a1'},{exerciseId:'a2'},{exerciseId:'c'}]},definitions),'手臂')
assert.equal(templateBodyPart({items:[]},definitions),null)
console.log('PASS: left/right/vertical gesture decisions and shared body-part template icon selection')
