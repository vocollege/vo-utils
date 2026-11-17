const {test}=require('node:test');
const assert=require('node:assert/strict');
const {DocumentSync}=require('../dist/modules/DocumentSync/DocumentSync');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const copy=x=>JSON.parse(JSON.stringify(x));
class MemoryStore {
 constructor(){this.records=new Map()}
 async list(doc){return [...this.records.values()].filter(d=>d.document===doc).map(copy)}
 async put(d){this.records.set(d.key,copy(d))}
 async remove(k){this.records.delete(k)}
}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
async function setup(overrides={}) {
 const store=overrides.store||new MemoryStore(),requests=[];
 const sync=new DocumentSync({document:'user1/task1',value:{answer:'original'},revision:'0',recordId:7,store,interval:10000,
 send:req=>{const d=deferred();requests.push({req,...d});return d.promise},...overrides});
 await sync.initialize();return {sync,store,requests};
}
function ok(request,revision='1'){request.resolve({id:request.req.id,recordId:7,revision,result:{answer:request.req.value.answer}})}
test('an old acknowledgement does not clean a newer edit; flush waits for latest snapshot',async()=>{
 const {sync,requests}=await setup();sync.change({answer:'first'});const done=sync.flush();await sleep(0);
 sync.change({answer:'latest'});ok(requests[0]);await sleep(0);
 assert.equal(sync.state.dirty,true);assert.equal(requests.length,2);assert.equal(requests[1].req.value.answer,'latest');assert.equal(requests[1].req.revision,'1');
 ok(requests[1],'2');await done;assert.equal(sync.state.dirty,false);assert.equal(sync.state.status,'saved');sync.dispose();
});
test('lost acknowledgement retries exactly the same id, version and snapshot',async()=>{
 const {sync,requests}=await setup();sync.change({answer:'first'});const done=sync.flush();await sleep(0);
 requests[0].reject(Error('connection lost'));await assert.rejects(done);sync.change({answer:'newer'});
 const retry=sync.retry();await sleep(0);assert.deepEqual(requests[1].req,requests[0].req);
 ok(requests[1]);await sleep(0);assert.equal(requests[2].req.value.answer,'newer');ok(requests[2],'2');await retry;sync.dispose();
});
test('reload preserves pending request and latest text, then offers explicit recovery',async()=>{
 const {sync,store,requests}=await setup();sync.change({answer:'offline'});const done=sync.flush();await sleep(0);requests[0].reject(Error('offline'));await assert.rejects(done);sync.dispose();
 const again=await setup({store});assert.equal(again.sync.state.status,'recovery');assert.equal(again.requests.length,0);
 await again.sync.restore(again.sync.state.drafts[0].key);assert.equal(again.sync.value.answer,'offline');const saved=again.sync.flush();await sleep(0);
 assert.equal(again.requests[0].req.id,requests[0].req.id);ok(again.requests[0]);await saved;again.sync.dispose();
});
test('conflict preserves the draft, blocks retry and never overwrites server revision',async()=>{
 const {sync,requests,store}=await setup();sync.change({answer:'mine'});const done=sync.flush();await sleep(0);
 requests[0].reject({message:'conflict',graphQLErrors:[{extensions:{reason:'DOCUMENT_CONFLICT'}}]});await assert.rejects(done);
 assert.equal(sync.state.status,'conflict');await assert.rejects(sync.flush());assert.equal((await store.list('user1/task1'))[0].value.answer,'mine');sync.dispose();
});
test('two editors never replace each other local drafts',async()=>{
 const store=new MemoryStore();const a=await setup({store});const b=await setup({store});a.sync.change({answer:'a'});b.sync.change({answer:'b'});await sleep(0);
 assert.equal((await store.list('user1/task1')).length,2);a.sync.dispose();b.sync.dispose();
});
test('constant typing cannot starve autosave past maxWait',async()=>{
 const requests=[];const {sync}=await setup({interval:100,maxWait:30,send:async req=>{requests.push(req);return {id:req.id,revision:String(requests.length),recordId:7}}});
 for(let i=0;i<12;i++){sync.change({answer:String(i)});await sleep(5)}
 assert(requests.length>=1);await sync.flush();assert.equal(requests.at(-1).value.answer,'11');sync.dispose();
});
test('storage failure does not falsely claim local durability and still allows server save',async()=>{
 const store={list:async()=>{throw Error('denied')},put:async()=>{throw Error('quota')},remove:async()=>{}};
 const {sync,requests}=await setup({store});sync.change({answer:'keep'});const done=sync.flush();await sleep(0);assert.equal(sync.state.localSaved,false);assert.equal(sync.state.storageError,true);ok(requests[0]);await done;assert.equal(sync.state.status,'saved');sync.dispose();
});
test('account change prevents sending a previous user draft',async()=>{
 const {sync,requests}=await setup({canSend:()=>false});sync.change({answer:'private'});await assert.rejects(sync.flush());assert.equal(requests.length,0);sync.dispose();
});

test('a recovered known conflict uses the freshly loaded revision only after explicit recovery',async()=>{
 const a=await setup();a.sync.change({answer:'my draft'});const old=a.sync.flush();await sleep(0);
 a.requests[0].reject({message:'conflict',graphQLErrors:[{extensions:{reason:'DOCUMENT_CONFLICT'}}]});await assert.rejects(old);await assert.rejects(a.sync.retry());a.sync.dispose();
 const b=await setup({store:a.store,revision:'12',value:{answer:'server version'}});
 assert.equal(b.sync.state.status,'recovery');assert.equal(b.requests.length,0);
 await b.sync.restore(b.sync.state.drafts[0].key);const done=b.sync.flush();await sleep(0);
 assert.equal(b.requests[0].req.revision,'12');assert.equal(b.requests[0].req.value.answer,'my draft');ok(b.requests[0],'13');await done;b.sync.dispose();
});
test('manual create with valid defaults is not silently skipped',async()=>{
 const {sync,requests}=await setup({recordId:null,revision:null});const done=sync.flush('save');await sleep(0);assert.equal(requests.length,1);ok(requests[0],'0');await done;sync.dispose();
});
test('prepared mutation variables stay identical across an uncertain retry',async()=>{
 let transform='first';const {sync,requests}=await setup({prepare:value=>({input:{...value,transform}})});
 sync.change({answer:'text'});const old=sync.flush();await sleep(0);requests[0].reject(Error('lost'));await assert.rejects(old);transform='second';
 const next=sync.retry();await sleep(0);assert.equal(requests[1].req.payload.input.transform,'first');ok(requests[1]);await next;sync.dispose();
});

for (const rejected of [false,true]) test(`explicit recovery rebases ${rejected?'rejected':'unsent'} draft on first attempt`,async()=>{
 const a=await setup();a.sync.change({answer:'my draft'});await sleep(0);
 if(rejected){const done=a.sync.flush();await sleep(0);a.requests[0].reject({message:'Unauthorized',graphQLErrors:[{message:'Unauthorized'}]});await assert.rejects(done);}
 a.sync.dispose();
 const b=await setup({store:a.store,revision:'12',value:{answer:'server version'}});
 assert.equal(b.requests.length,0);await b.sync.restore(b.sync.state.drafts[0].key);
 const done=b.sync.flush();await sleep(0);assert.equal(b.requests[0].req.revision,'12');assert.equal(b.requests[0].req.value.answer,'my draft');
 ok(b.requests[0],'13');await done;assert.equal(b.sync.state.status,'saved');b.sync.dispose();
});
test('ambiguous recovered request keeps original revision even when loaded server is newer',async()=>{
 const a=await setup();a.sync.change({answer:'pending'});const done=a.sync.flush();await sleep(0);a.requests[0].reject(Error('offline'));await assert.rejects(done);a.sync.dispose();
 const b=await setup({store:a.store,revision:'12'});await b.sync.restore(b.sync.state.drafts[0].key);const retry=b.sync.flush();await sleep(0);
 assert.deepEqual(b.requests[0].req,a.requests[0].req);ok(b.requests[0]);await retry;b.sync.dispose();
});
test('recovered draft still conflicts if server changes after the displayed revision',async()=>{
 const a=await setup();a.sync.change({answer:'draft'});await sleep(0);a.sync.dispose();
 const b=await setup({store:a.store,revision:'12'});await b.sync.restore(b.sync.state.drafts[0].key);const done=b.sync.flush();await sleep(0);
 b.requests[0].reject({conflict:true,message:'newer revision'});await assert.rejects(done);assert.equal(b.sync.state.status,'conflict');assert.equal(b.sync.value.answer,'draft');await assert.rejects(b.sync.retry());b.sync.dispose();
});
