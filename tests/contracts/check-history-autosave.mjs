import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
const module={exports:{}}
vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/historyAutosave.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports})
const {createHistoryAutosaver}=module.exports
const initial={version:1,revision:1,fingerprint:'original',state:'SYNCED'}
let current={...initial}, allowed=true, writes=[], unblock, fail=false
let gate=Promise.resolve()
const saver=createHistoryAutosaver(initial,{read:async()=>({...current}),current:()=>allowed,state:()=>{},write:async(base,value)=>{await gate;if(fail)throw Error('offline');writes.push(value);current={...base,revision:base.revision+1,fingerprint:value};return {...current}}})
gate=new Promise(resolve=>unblock=resolve)
saver.enqueue('first');const saving=saver.flush();await Promise.resolve();await Promise.resolve();saver.enqueue('second');saver.enqueue('latest');unblock();assert.equal(await saving,true);assert.deepEqual(writes,['first','latest'])
current.version++;saver.enqueue('acknowledged');assert.equal(await saver.flush(),true)
current.fingerprint='other-device';saver.enqueue('stale');assert.equal(await saver.flush(),false);assert.equal(writes.length,3)
current={...saver.base()};allowed=false;assert.equal(await saver.flush(),false);assert.equal(writes.length,3)
allowed=true;fail=true;assert.equal(await saver.flush(),false);fail=false;assert.equal(await saver.flush(),true);assert.equal(writes.at(-1),'stale')
console.log('History autosave: 5 checks passed (serialization, ACK, conflict, identity, retry)')
