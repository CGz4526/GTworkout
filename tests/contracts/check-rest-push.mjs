import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import ts from 'typescript'
import {readFileSync} from 'node:fs'
function load(path,deps){const module={exports:{}};vm.runInNewContext(ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,crypto,Date,Map,JSON,Uint8Array,navigator:{},window:{},Notification:{},require:name=>{if(!(name in deps))throw new Error(`Unexpected ${name}`);return deps[name]}},{filename:path});return module.exports}
class CloudError extends Error {constructor(status){super('synthetic failure');this.status=status}}
const account=crypto.randomUUID(),session=crypto.randomUUID(),device=crypto.randomUUID()
const database=new Dexie(`push-contract-${crypto.randomUUID()}`);database.version(1).stores({meta:'key',sessions:'id'})
let version=0,failOnce=false,accepted,identity=true;const requests=[]
const api=load('src/api/restPush.ts',{'./cloud':{CloudError},'./cloudSession':{cloudSessionTicket:()=>1,isCloudSessionCurrent:()=>identity},'../data/accountTraining':{accountDatabase:()=>database,deviceId:async()=>device},'./workouts':{liveRead:async()=>({version}),liveWrite:async(path,method,raw)=>{const body=JSON.parse(raw);requests.push(body);if(accepted?.mutationId===body.mutationId)return{version};if(body.expectedVersion!==version)throw new CloudError(409);version++;accepted=body;if(failOnce){failOnce=false;throw new Error('lost response')}return{version}}}})
try{
 await database.meta.put({key:'rest-push-enabled',value:'true'})
 const end=Date.now()+60000
 await Promise.all([api.updateRestPush(account,session,end),api.updateRestPush(account,session,end+30000),api.updateRestPush(account,session,undefined)])
 assert.deepEqual(requests.map(r=>r.expectedVersion),[0,1,2]);assert.equal(requests.at(-1).endsAt,null)
 failOnce=true
 await assert.rejects(api.updateRestPush(account,session,end));const frozen=requests.at(-1)
 await api.updateRestPush(account,session,end+15000)
 assert.deepEqual(requests.at(-2),frozen);assert.equal(requests.at(-1).expectedVersion,4)
 assert.equal(await api.restPushOwnsAlert(account,session,end+15000),true)
 await database.meta.put({key:'rest-push-issue',value:'failed'});assert.equal(await api.restPushOwnsAlert(account,session,end+15000),false)
 identity=false;const count=requests.length;await api.updateRestPush(account,session,end);assert.equal(requests.length,count)
 console.log('PASS: real push client serializes rest updates/cancellation, freezes lost-response mutations, and fences account changes')
}finally{database.close();await database.delete()}

const handlers={},shown=[],delivered=new Map();let valid=true
const cache={match:async key=>delivered.has(String(key))?new Response(delivered.get(String(key))):undefined,put:async(key,response)=>delivered.set(String(key),await response.text()),keys:async()=>[...delivered.keys()],delete:async key=>delivered.delete(String(key))}
const worker={registration:{scope:'https://synthetic.example/',showNotification:async(title,options)=>shown.push({title,options}),getNotifications:async()=>[]},addEventListener:(name,fn)=>{handlers[name]=fn},clients:{matchAll:async()=>[]}}
vm.runInNewContext(readFileSync('public/rest-push-worker.js','utf8'),{self:worker,URL,Date,Number,Response,caches:{open:async()=>cache},AbortController,setTimeout,clearTimeout,fetch:async()=>({ok:true,json:async()=>({valid})})})
async function push(value){let done;handlers.push({data:{text:()=>JSON.stringify(value),json:()=>value},waitUntil:promise=>{done=promise}});await done}
const payload={id:crypto.randomUUID(),sessionId:crypto.randomUUID(),version:2,expiresAt:Date.now()+20000}
await push(payload);assert.equal(shown.length,1);assert.equal(shown[0].title,'休息结束');assert.equal(shown[0].options.silent,undefined)
await Promise.all([push(payload),push(payload)]);assert.equal(shown.length,1)
valid=false;await push(payload);assert.equal(shown.length,1)
await push({...payload,expiresAt:Date.now()-1});assert.equal(shown.length,1)
await push({...payload,sessionId:'https://evil.example/'});assert.equal(shown.length,1)
await push({test:true,expiresAt:Date.now()+20000});assert.equal(shown.length,2)
console.log('PASS: actual worker shows generic notifications and rejects expired/cancelled/invalid messages; test notifications remain distinct')

console.log('PASS: repeated/concurrent delivery of the same id/version stays deduplicated even after notification dismissal')

let localNotifications=0
const feedbackModule={exports:{}}
vm.runInNewContext(ts.transpileModule(readFileSync('src/lib/feedback.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
 module:feedbackModule,exports:feedbackModule.exports,window:{},navigator:{},Notification:class{static permission='granted';constructor(){localNotifications++}},
})
feedbackModule.exports.alertRestDone({systemNotification:false});assert.equal(localNotifications,0)
feedbackModule.exports.alertRestDone();assert.equal(localNotifications,1)
console.log('PASS: confirmed push suppresses only the local system notification; fallback can still notify')
