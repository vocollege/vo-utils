const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ts=require('typescript');
const {ApolloLink,Observable,gql}=require('@apollo/client');
const src=path.resolve(__dirname,'../src');
const flush=async()=>{for(let i=0;i<25;i++)await Promise.resolve()};
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject}};
function setup(sharedCookie, locks){
 const timers=new Map();let serial=0;
 const setTimeout=(fn,ms)=>{const id=++serial;timers.set(id,{fn,ms});return id};
 const clearTimeout=id=>timers.delete(id);
 const cookie=sharedCookie || {refresh:'r0',access:'a0'},posts=[],gets=[],redirects=[];
 const axios=Object.assign(config=>Promise.resolve({config}),{defaults:{headers:{common:{}}},interceptors:{request:{use(fn){this.fn=fn}},response:{use(ok,fail){this.fail=fail}}},
 post(url,body,options){const d=deferred();posts.push({url,body,options,...d});return d.promise},get(url,options){const d=deferred();gets.push({url,options,...d});return d.promise}});
 const config={get:{AUTH_STORAGE_REFRESH_TOKEN:'refresh',AUTH_STORAGE_ACCESS_TOKEN:'access',AUTH_STORAGE_EXPIRE_TOKEN:'expiry',AUTH_DOMAIN:'localhost'}};
 function Base(){};Base.prototype.checkConfig=()=>{};Object.defineProperty(Base.prototype,'getUrl',{get(){return 'http://localhost/oauth'}});
 const mocks={axios,'crypto-js':{},'@casl/ability':{Ability:class{}},'js-cookie':{get:k=>k===undefined?{...cookie}:cookie[k],set:(k,v)=>cookie[k]=v,remove:k=>delete cookie[k]}};
 const cache={};
 function load(rel){const file=path.resolve(src,rel);if(cache[file])return cache[file].exports;
  const mod={exports:{}};cache[file]=mod;
  const requireMock=n=>{
   if(n in mocks)return mocks[n];
   if(n.endsWith('/VoBase'))return {default:Base,__esModule:true};
   if(n.endsWith('/VoConfig'))return {default:config,__esModule:true};
   if(n.endsWith('/VoGroups'))return {default:{getCurrent:()=>null},__esModule:true};
   if(n.endsWith('/VoRouter'))return {default:{redirectToLogout:()=>redirects.push(true)},__esModule:true};
   if(n.endsWith('/VoHelpers'))return {localStorage:{get(){},remove(){}}};
   if(n.endsWith('/VoApi'))return load('modules/VoApi/VoApi.ts');
   if(n==='apollo-upload-client/createUploadLink.mjs')return ()=>{};
   if(n.startsWith('.'))return load(path.relative(src,path.resolve(path.dirname(file),n+'.ts')));
   return require(n);
  };
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,esModuleInterop:true}}).outputText,
   {module:mod,exports:mod.exports,require:requireMock,console,navigator:{locks},AbortController,setTimeout,clearTimeout,Date,window:{location:{pathname:'/task'}}},{filename:file});return mod.exports;
 }
 const auth=load('modules/VoAuth.ts').default;
 return {auth,load,axios,cookie,posts,gets,redirects,timers,async expire(ms){for(const [id,t] of [...timers])if(t.ms===ms){timers.delete(id);t.fn()}await flush()}};
}
test('concurrent refreshes share one request; late 401 reuses new token',async()=>{
 const x=setup();const pending=Array.from({length:12},()=>x.auth.refreshToken('a0'));assert(pending.every(p=>p===pending[0]));await flush();assert.equal(x.posts.length,1);
 x.posts[0].resolve({data:{access_token:'a1',refresh_token:'r1',expires_in:1800}});await Promise.all(pending);
 assert.equal((await x.auth.refreshToken('a0')).access_token,'a1');assert.equal(x.posts.length,1);
});
test('refresh timeout rejects every waiter, aborts transport and ignores late success',async()=>{
 const x=setup();const a=x.auth.refreshToken(),b=x.auth.refreshToken();const results=Promise.allSettled([a,b]);await flush();await x.expire(15000);
 assert((await results).every(r=>r.status==='rejected'&&r.reason.code==='REQUEST_TIMEOUT'));assert(x.posts[0].options.signal.aborted);
 x.posts[0].resolve({data:{access_token:'late',refresh_token:'late'}});await flush();assert.equal(x.cookie.access,'a0');
 const retry=x.auth.refreshToken();await flush();assert.equal(x.posts.length,2);x.posts[1].resolve({data:{access_token:'a2',refresh_token:'r2',expires_in:1800}});await retry;
});
test('logout failure settles, clears session, cancels timer and permits redirect',async()=>{
 const x=setup();x.auth.setSession({access_token:'a1',refresh_token:'r1',expires_in:1800});const a=x.auth.logout(),b=x.auth.logout();assert.equal(a,b);const result=Promise.allSettled([a,b]);await flush();x.gets[0].reject(Error('offline'));assert((await result).every(r=>r.status==='rejected'));assert.equal(x.cookie.access,undefined);assert.equal(x.timers.size,0);
 const done=x.auth.handleAuthFailure({code:'AUTH_SESSION_EXPIRED'});await flush();await x.expire(10000);await done;assert.equal(x.redirects.length,1);
});
test('a refresh cannot resurrect a logged-out session',async()=>{
 const x=setup();const refresh=x.auth.refreshToken();const checked=assert.rejects(refresh,{code:'AUTH_SESSION_EXPIRED'});await flush();const logout=x.auth.logout();await flush();x.gets[0].resolve({});await logout;x.posts[0].resolve({data:{access_token:'late',refresh_token:'late'}});await checked;assert.equal(x.cookie.access,undefined);
});
test('Axios retries concurrent 401s once via shared refresh; never renews validation/logout/token failures',async()=>{
 const x=setup();x.load('interceptor.ts');const fail=x.axios.interceptors.response.fail;
 const errors=Array.from({length:3},()=>({config:{url:'/api/user',headers:{Authorization:'Bearer a0'}},response:{status:401}}));
 const promises=errors.map(fail);await flush();assert.equal(x.posts.length,1);x.posts[0].resolve({data:{access_token:'a1',refresh_token:'r1',expires_in:1800}});await Promise.all(promises);
 for(const [url,status] of [['/api/save',400],['/api/save',403],['/oauth/token',400],['/api/logout',401]])await assert.rejects(fail({config:{url},response:{status}}));assert.equal(x.posts.length,1);
});
test('GraphQL refresh failure ends the observable; cancelled operations never retry',async()=>{
 const x=setup();const {errorLink,authLink}=x.load('modules/VoApi/GraphClient.ts').default.getGraphClientLinks();let requests=0,errors=0;
 const link=ApolloLink.from([errorLink,authLink,new ApolloLink(()=>new Observable(o=>{requests++;o.next({errors:[{message:'Unauthenticated.'}]});o.complete()}))]);
 ApolloLink.execute(link,{query:gql`query Q { test }`}).subscribe({error(){errors++}});await flush();x.posts[0].reject(Error('offline'));await flush();assert.equal(errors,1);assert.equal(x.redirects.length,0);
 const sub=ApolloLink.execute(link,{query:gql`query Q { test }`}).subscribe({error(){errors++}});await flush();sub.unsubscribe();x.posts[1].resolve({data:{access_token:'a1',refresh_token:'r1',expires_in:1800}});await flush();assert.equal(requests,2);
});
test('GraphQL deadline aborts and marks uncertain mutations; ignores late responses',async()=>{
 const x=setup();const {requestTimeoutLink}=x.load('modules/VoApi/RequestTimeoutLink.ts');let signal,source,errors=[],values=[];
 const link=ApolloLink.from([requestTimeoutLink(20),new ApolloLink(op=>new Observable(o=>{source=o;signal=op.getContext().fetchOptions.signal}))]);
 ApolloLink.execute(link,{query:gql`mutation M { save }`}).subscribe({next:v=>values.push(v),error:e=>errors.push(e)});await x.expire(20);
 assert.equal(errors.length,1);assert.equal(errors[0].resultUncertain,true);assert(signal.aborted);source.next({data:{save:true}});assert.equal(values.length,0);assert.equal(x.timers.size,0);
});
test('successful requests remove deadlines; subscriptions and opt-out are not timed',async()=>{
 const x=setup();const {requestTimeoutLink}=x.load('modules/VoApi/RequestTimeoutLink.ts');
 const link=ApolloLink.from([requestTimeoutLink(20),new ApolloLink(()=>new Observable(o=>{o.next({data:{test:true}});o.complete()}))]);
 for(const query of [gql`query Q { test }`,gql`subscription S { test }`])ApolloLink.execute(link,{query}).subscribe({});await flush();assert.equal(x.timers.size,0);
});
test('terminal session failure reaches all callers and redirects only once',async()=>{
 const x=setup();const {errorLink,authLink}=x.load('modules/VoApi/GraphClient.ts').default.getGraphClientLinks();let errors=0;
 const link=ApolloLink.from([errorLink,authLink,new ApolloLink(()=>new Observable(o=>{o.next({errors:[{message:'Unauthenticated.'}]});o.complete()}))]);
 for(let i=0;i<3;i++)ApolloLink.execute(link,{query:gql`query Q { test }`}).subscribe({error(){errors++}});
 await flush();assert.equal(x.posts.length,1);x.posts[0].reject({response:{status:400,data:{error:'invalid_grant'}}});await flush();assert.equal(errors,3);assert.equal(x.gets.length,1);
 x.gets[0].reject(Error('logout failed'));await flush();assert.equal(x.redirects.length,1);assert.equal(x.cookie.access,undefined);
});
test('request timeout override and caller cancellation preserve cancellation semantics',async()=>{
 const x=setup();const {requestTimeoutLink}=x.load('modules/VoApi/RequestTimeoutLink.ts');let errors=0;
 const link=ApolloLink.from([requestTimeoutLink(20),new ApolloLink(()=>new Observable(()=>{}))]);
 const sub=ApolloLink.execute(link,{query:gql`query Q { test }`,context:{requestTimeoutMs:0}}).subscribe({});assert.equal(x.timers.size,0);sub.unsubscribe();
 const controller=new AbortController();ApolloLink.execute(link,{query:gql`query Q { test }`,context:{fetchOptions:{signal:controller.signal}}}).subscribe({error(e){assert.equal(e.name,'AbortError');errors++}});controller.abort();await flush();assert.equal(errors,1);assert.equal(x.timers.size,0);
});

test('page reload preserves expiry and schedules renewal without extending expiry',async()=>{
 const x=setup();x.auth.user={id:1};x.auth.loadUser=async()=>x.auth.user;x.auth.setSession({access_token:'a1',refresh_token:'r1',expires_in:1800});
 const expiry=x.cookie.expiry;x.timers.clear();await x.auth.check(false,true);
 assert.equal(x.cookie.expiry,expiry);assert.equal(x.timers.size,1);
});
test('two tabs serialize renewal and the waiting tab reuses shared cookies',async()=>{
 let tail=Promise.resolve();const locks={request(name,opts,fn){const p=tail.then(fn);tail=p.catch(()=>{});return p}};
 const cookie={access:'a0',refresh:'r0'};const a=setup(cookie,locks),b=setup(cookie,locks);
 const pa=a.auth.refreshToken(),pb=b.auth.refreshToken();await flush();assert.equal(a.posts.length,1);assert.equal(b.posts.length,0);
 a.posts[0].resolve({data:{access_token:'a1',refresh_token:'r1',expires_in:1800}});await Promise.all([pa,pb]);
 assert.equal(b.posts.length,0);assert.equal(cookie.access,'a1');assert.equal(b.axios.defaults.headers.common.Authorization,'Bearer a1');
});
test('old tab refresh denial cannot clear a newer shared session',async()=>{
 const x=setup();const pending=x.auth.refreshToken();await flush();x.cookie.access='a2';x.cookie.refresh='r2';
 x.posts[0].reject({response:{status:400,data:{error:'invalid_grant'}}});assert.equal((await pending).access_token,'a2');assert.equal(x.gets.length,0);
});
