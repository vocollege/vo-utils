const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),ts=require('typescript');
function load(storage,locks){
 const mod={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(path.join(__dirname,'../src/modules/RefreshLock.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
 vm.runInNewContext(code,{module:mod,exports:mod.exports,window:{localStorage:storage},navigator:{locks},setTimeout,clearTimeout,AbortController,Date,Math});
 return mod.exports.withRefreshLock;
}
test('HTTP fallback serializes independent tabs and releases the lease on failure',async()=>{
 const items=new Map();const storage={getItem:k=>items.get(k)||null,setItem:(k,v)=>items.set(k,v),removeItem:k=>items.delete(k)};
 const a=load(storage),b=load(storage);let active=0,max=0;
 const action=async()=>{active++;max=Math.max(max,active);await new Promise(r=>setTimeout(r,80));active--;};
 await Promise.all([a('refresh',action),b('refresh',action)]);assert.equal(max,1);assert.equal(items.size,0);
 await assert.rejects(a('refresh',async()=>{throw Error('offline')}));assert.equal(items.size,0);
});
test('stale HTTP lease can be recovered, unavailable storage does not block renewal',async()=>{
 let value=JSON.stringify({owner:'closed tab',expires:0});const storage={getItem:()=>value,setItem:(k,v)=>value=v,removeItem:()=>value=null};
 assert.equal(await load(storage)('refresh',async()=>42),42);assert.equal(value,null);
 assert.equal(await load({getItem(){throw Error('blocked')}})('refresh',async()=>43),43);
});
