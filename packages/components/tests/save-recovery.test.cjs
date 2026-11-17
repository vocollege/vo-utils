const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),assert=require('node:assert/strict');
const {test,afterEach}=require('node:test');
const workspace=path.resolve(__dirname,'../../../..');
const base=process.env.VO_TEST_CONSUMER || path.join(workspace,'vo-validig');
const req=require('node:module').createRequire(path.join(base,'package.json'));
const adminRequire=require('node:module').createRequire(path.join(workspace,'vo-admin/package.json'));
const {JSDOM}=adminRequire('jsdom');
const dom=new JSDOM('<div id="root"></div>',{url:'http://localhost/'});
Object.assign(global,{window:dom.window,document:dom.window.document,navigator:dom.window.navigator,HTMLElement:dom.window.HTMLElement,FileList:dom.window.FileList,Blob:dom.window.Blob});
const React=req('react'),{createRoot}=req('react-dom/client'),act=React.act || req('react-dom/test-utils').act;
const A=req('@apollo/client');global.IS_REACT_ACT_ENVIRONMENT=true;
let toolbar,editor,root,client,saved,requests,toasts,cancelled,completed,background,queryConfig,setAutosave,setReadOnly,setTabs,editorMounts,autosaveStatus;
const UI=p=>React.createElement('div',null,p.children);
const TestEditor=p=>{editor=p;React.useEffect(()=>{editorMounts++;},[]);return null;};
const pure=require('../../app/dist/modules/DocumentSync/DocumentSync');
let stored=new Map();
class Store {async list(k){return [...stored.values()].filter(x=>x.document===k)}async put(d){stored.set(d.key,JSON.parse(JSON.stringify(d)))}async remove(k){stored.delete(k)}}
const app={...pure,IndexedDraftStore:Store,VoAuth:{currentUser:{id:1}},VoConfig:{get:{API_BASE_URL:'test',API_GRAPHQL:'graphql'}}};
const mutation=A.gql`mutation Save($id: ID, $input: TaskInput!) { updateTask(id:$id,input:$input) { id answer } }`;
const query=A.gql`query Read($id: ID) { task(id:$id) { id answer } }`;
app.fakeQuery=query;app.fakeMutation=mutation;
const loaded={};
function load(file){file=path.resolve(__dirname,'../dist/Form',file);if(loaded[file])return loaded[file];const out={exports:{}};vm.runInNewContext(fs.readFileSync(file,'utf8'),{module:out,exports:out.exports,require:resolve,window,console,setTimeout,clearTimeout,AbortController});return loaded[file]=out.exports}
function resolve(n){
 if(['react','react-hook-form','dayjs','clsx','graphql'].includes(n))return req(n);
 if(n==='@apollo/client')return {...A,useLazyQuery:(document,options)=>{queryConfig={document,...options};return [()=>{},{called:false,loading:false}]}};
 if(n==='@mui/material')return {Paper:UI,Grid:UI,Typography:UI,Box:UI,Stack:UI,Alert:UI,Button:UI};
 if(n==='@mui/styles/makeStyles')return ()=>()=>({});
 if(n==='./styles')return {useStyles:()=>({})};
 if(n==='./state')return {reducer:(s,a)=>a.field?{...s,[a.field]:a.value}:{...s,...a.item}};
 if(n==='./FormToolbar')return p=>{toolbar=p;return null};
 if(n==='../Editor')return TestEditor;
 if(n==='react-router-dom')return {useParams:()=>({})};
 if(n==='react-toastify')return {toast:{success:m=>toasts.push(['success',m]),error:m=>toasts.push(['error',m])}};
 if(n.endsWith('/VoHelpers'))return {getError:e=>({message:e.message})};
 if(n==='@vocollege/app')return app;
 if(n==='@vocollege/theme')return {};
 if(n.endsWith('/I18n'))return require('../../app/dist/modules/Services/I18n').default;
 if(n==='./AutosaveStatus')return p=>{autosaveStatus=p;return React.createElement(load('AutosaveStatus.js').default,p)};
 if(['./useFormAutosave','./documentOperations'].includes(n))return load(n+'.js');
 return UI;
}
const Form=load('Form.js').default;
function ToggleAutosave(props){const [enabled,setEnabled]=React.useState(props.autosave);const [readOnly,updateReadOnly]=React.useState(props.autosaveReadOnlyDrafts);setReadOnly=updateReadOnly;const [tabs,updateTabs]=React.useState(props.tabs);setTabs=updateTabs;setAutosave=setEnabled;return React.createElement(Form,{...props,autosave:enabled,autosaveReadOnlyDrafts:readOnly,tabs});}
const tick=async(ms=10)=>act(async()=>{await new Promise(r=>setTimeout(r,ms))});
async function mount(extra={}){editorMounts=0;saved='original';requests=[];toasts=[];cancelled=0;completed=0;background=0;stored=new Map();
 client=new A.ApolloClient({cache:new A.InMemoryCache(),link:new A.ApolloLink(op=>new A.Observable(o=>{
 const input=op.variables.input;requests.push({input,metadata:op.variables._documentSync,
 ok(){saved=input.answer;o.next({data:{updateTask:{__typename:'Task',id:7,answer:saved,documentRevision:String(requests.length),documentSaveId:op.variables._documentSync?.requestId}}});o.complete()},fail(error){o.error(error)},rejectGraphql(){o.next({errors:[{message:"Unauthorized"}]});o.complete()}});
 }))});
 root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(ToggleAutosave,{client,autosave:true,autosaveKey:'task7',autosaveInterval:10000,urlParams:{id:7},initialState:{id:7,answer:saved},initialData:{task:{id:7,answer:saved,documentRevision:'0'}},tabs:[{key:'task',fields:[{name:'answer',type:'editor',validation:{required:'required'}}]}],operations:{category:'task',get:query,create:mutation,update:mutation},labels:{updated:'Saved',created:'Saved'},onComplete:()=>{completed++},onAutosaveComplete:()=>{background++},onCancel:()=>{cancelled++},...extra})));
 await tick();
}
async function edit(text){await act(async()=>editor.onChange(text));await tick()}
// Manual save waits for the server; don't await that promise before delivering a response.
async function save(){await act(async()=>{void toolbar.onSave()});await tick()}
async function finish(){await act(async()=>root.unmount());client.stop();await tick()}
test('old acknowledgement followed immediately by Cancel cannot drop latest text',async()=>{
 await mount();await edit('first');await save();await edit('latest');
 await act(async()=>requests[0].ok());await act(async()=>{void toolbar.onCancel()});await tick();
 assert.equal(cancelled,0);assert.equal(requests.length,2);assert.equal(requests[1].input.answer,'latest');
 assert.equal(editor.value,'latest');await act(async()=>requests[1].ok());await tick();assert.equal(cancelled,1);assert.equal(saved,'latest');await finish();
});
test('lost response reuses the same request before sending newer text',async()=>{
 await mount();await edit('first');await save();await act(async()=>requests[0].fail(Error('offline')));await tick();
 await edit('latest');await save();assert.equal(requests.length,2);assert.deepEqual(requests[1].metadata,requests[0].metadata);assert.equal(requests[1].input.answer,'first');
 await act(async()=>requests[1].ok());await tick();assert.equal(requests[2].input.answer,'latest');await act(async()=>requests[2].ok());await tick();assert.equal(saved,'latest');await finish();
});
test('background autosave does not invoke the normal completion/navigation callback',async()=>{
 await mount({autosaveInterval:20});await edit('background');await tick(35);assert.equal(requests.length,1);await act(async()=>requests[0].ok());await tick();assert.equal(completed,0);assert.equal(background,1);await finish();
});
test('Cancel immediately after typing sends the latest field value',async()=>{
 await mount();await act(async()=>editor.onChange('instant'));await act(async()=>{void toolbar.onCancel()});await tick();
 assert.equal(requests[0].input.answer,'instant');assert.equal(cancelled,0);await act(async()=>requests[0].ok());await tick();assert.equal(cancelled,1);await finish();
});
test('forms without autosave retain ordinary mutation and completion behaviour',async()=>{
 await mount({autosave:false});await edit('manual');await save();assert.equal(requests[0].metadata,undefined);await act(async()=>requests[0].ok());await tick();assert.equal(completed,1);assert.equal(background,0);await finish();
});

afterEach(async()=>{if(root){await act(async()=>root.unmount());root=null;}client?.stop();});

const selective = {
 autosaveFields:['answer'], autosaveInterval:20,
 initialState:{id:7,answer:'original',completed:false},
 initialData:{task:{id:7,answer:'original',completed:false,documentRevision:'0'}},
 tabs:[{key:'task',fields:[{name:'answer',type:'editor'},{name:'completed',type:'hidden'}]}],
};
async function completeTask(){await act(async()=>toolbar.triggerChange({name:'completed',getNewValue:()=>true}));await tick()}
test('completion does not trigger autosave; answer triggers a full model save',async()=>{
 await mount(selective);await completeTask();await tick(40);assert.equal(requests.length,0);
 await edit('answer only');await tick(40);assert.equal(requests.length,1);
 assert.deepEqual(requests[0].input,{answer:'answer only',completed:true});
 await act(async()=>requests[0].ok());await tick();
 await save();assert.equal(requests.length,1);assert.equal(completed,1);await finish();
});
test('Cancel flushes the full snapshot triggered by answer',async()=>{
 await mount({...selective,autosaveInterval:10000});await completeTask();await edit('cancel answer');
 await act(async()=>{void toolbar.onCancel()});await tick();
 assert.deepEqual(requests[0].input,{answer:'cancel answer',completed:true});
 await act(async()=>requests[0].ok());await tick();assert.equal(cancelled,1);await finish();
});
test('empty autosaveFields disables background changes but permits full manual save',async()=>{
 await mount({...selective,autosaveFields:[]});await edit('manual only');await completeTask();await tick(40);
 assert.equal(requests.length,0);await save();assert.equal(requests[0].input.answer,'manual only');
 assert.equal(requests[0].input.completed,true);await act(async()=>requests[0].ok());await tick();await finish();
});
test('reconnect retries the full immutable snapshot before sending newer changes',async()=>{
 await mount({...selective,autosaveInterval:10000});await completeTask();await edit('first offline');
 await act(async()=>{void toolbar.onCancel()});await tick();
 await act(async()=>requests[0].fail(Error('offline')));await tick();await edit('latest offline');
 await act(async()=>window.dispatchEvent(new window.Event('online')));await tick();
 assert.deepEqual(requests[1].metadata,requests[0].metadata);
 assert.deepEqual(requests[1].input,{answer:'first offline',completed:true});
 await act(async()=>requests[1].ok());await tick();
 assert.deepEqual(requests[2].input,{answer:'latest offline',completed:true});
 await act(async()=>requests[2].ok());await tick();await finish();
});
test('omitting autosaveFields still autosaves every field',async()=>{
 await mount({...selective,autosaveFields:undefined});await completeTask();await tick(40);
 assert.equal(requests[0].input.completed,true);assert.equal(requests[0].input.answer,'original');
 await act(async()=>requests[0].ok());await tick();await finish();
});

test('manual Save includes a non-triggering change without editing the answer',async()=>{
 await mount(selective);await completeTask();await tick(40);assert.equal(requests.length,0);
 await save();assert.deepEqual(requests[0].input,{answer:'original',completed:true});
 await act(async()=>requests[0].ok());await tick();assert.equal(completed,1);await finish();
});
test('answer-triggered autosave preserves the complete task object including required title',async()=>{
 const task={id:'326',title:'Task title'};
 await mount({...selective,initialState:{...selective.initialState,task},
 initialData:{task:{...selective.initialData.task,task}},
 tabs:[{key:'task',fields:[...selective.tabs[0].fields,{name:'task',type:'hidden'}]}]});
 await edit('new answer');await tick(40);assert.deepEqual(requests[0].input.task,task);
 await act(async()=>requests[0].ok());await tick();await finish();
});

test('locking after a confirmed save disables sync without replacing the watched query or fetch policy',async()=>{
 await mount();await edit('confirmed answer');await save();await act(async()=>requests[0].ok());await tick();
 const before=queryConfig;
 await act(async()=>setAutosave(false));await tick();
 assert.equal(queryConfig.document,before.document);
 assert.equal(queryConfig.fetchPolicy,before.fetchPolicy);
 assert.equal(queryConfig.nextFetchPolicy,before.nextFetchPolicy);
 assert.equal(editor.value,'confirmed answer');
 await finish();
});

test('inserting the locked warning does not remount the answer editor',async()=>{
 await mount();const mounts=editorMounts;
 await act(async()=>{setAutosave(false);setTabs([{key:'task',fields:[
 {name:'locked',type:'info',label:'Locked'},
 {name:'answer',type:'editor',params:{disabled:true}}
 ]}]);});await tick();
 assert.equal(editorMounts,mounts);assert.equal(editor.disabled,true);
 await finish();
});

for (const isNew of [false,true]) {
 test(`autosave enabled after initial render saves ${isNew ? 'a new' : 'an existing'} answer`,async()=>{
  await mount({autosave:false,...(isNew ? {initialData:undefined,urlParams:{id:'create'},initialState:{id:0,answer:''}} : {})});
  await act(async()=>setAutosave(true));await tick();
  assert.ok(!document.body.textContent.includes('Förbereder autosparning'));
  await edit('answer after switching tasks');await save();
  assert.equal(requests.length,1);assert.equal(requests[0].input.answer,'answer after switching tasks');
  await act(async()=>requests[0].ok());await tick();assert.equal(completed,1);await finish();
 });
}
test('late autosave activation also persists drafts and saves automatically',async()=>{
 await mount({autosave:false,autosaveInterval:20,initialData:undefined,urlParams:{id:'create'},initialState:{id:0,answer:''}});
 await act(async()=>setAutosave(true));await tick();await edit('protected draft');
 assert.ok([...stored.values()].some(d=>d.value.answer==='protected draft'));
 await tick(40);assert.equal(requests.length,1);assert.equal(requests[0].input.answer,'protected draft');
 await act(async()=>requests[0].ok());await tick();assert.equal(background,1);await finish();
});
test('a locked answer with autosave disabled never starts draft storage or background saves',async()=>{
 await mount({autosave:false,autosaveInterval:20,tabs:[{key:'task',fields:[
  {name:'answer',type:'editor',params:{disabled:true}}
 ]}]});
 await tick(40);
 assert.equal(editor.disabled,true);
 assert.equal(stored.size,0);
 assert.equal(requests.length,0);
 assert.ok(!document.body.textContent.includes('Förbereder autosparning'));
 await finish();
});


test('failed save can explicitly close with a confirmed local draft, without claiming server success',async()=>{
 await mount();await edit('must remain locally');await save();
 await act(async()=>requests[0].rejectGraphql());await tick();
 assert.equal(autosaveStatus.state.status,'error');assert.equal(autosaveStatus.state.localSaved,true);
 assert.equal(cancelled,0);assert.equal(toasts.some(x=>x[0]==='success'),false);
 await act(async()=>autosaveStatus.leave());assert.equal(cancelled,1);
 assert.ok([...stored.values()].some(d=>d.value.answer==='must remain locally'));
});
test('explicit draft exit cannot close while the server save is in progress',async()=>{
 await mount();await edit('pending');await save();
 await act(async()=>autosaveStatus.leave());assert.equal(cancelled,0);
 await act(async()=>requests[0].ok());await tick();await finish();
});


test('final manual save freezes the actual editor and ignores late input until acknowledgement',async()=>{
 const receipts=[];
 await mount({...selective,autosaveInterval:10000,disableWhileSaving:true,onSaveReceipt:r=>receipts.push(r)});
 await edit('final answer');await completeTask();await save();
 assert.equal(editor.disabled,true);assert.equal(toolbar.loading,true);
 await edit('late text that must not enter the locked snapshot');
 assert.equal(editor.value,'final answer');
 await act(async()=>requests[0].ok());await tick();
 assert.equal(requests.length,1);assert.equal(requests[0].input.completed,true);
 assert.equal(saved,'final answer');assert.equal(receipts.length,1);assert.equal(completed,1);
});
test('each receipt is delivered even if a later queued request fails',async()=>{
 const receipts=[];
 await mount({onSaveReceipt:r=>receipts.push(r)});await edit('first');await save();await edit('later');
 await act(async()=>requests[0].ok());await tick();
 assert.equal(receipts.length,1);assert.equal(requests.length,2);
 await act(async()=>requests[1].rejectGraphql());await tick();
 assert.equal(receipts.length,1);assert.equal(completed,0);assert.equal(toasts.length,0);
});
test('manual final save waits for previous autosave then sends the frozen full model',async()=>{
 const receipts=[];
 await mount({...selective,disableWhileSaving:true,onSaveReceipt:r=>receipts.push(r)});
 await edit('before completion');await tick(40);assert.equal(requests.length,1);
 await completeTask();await save();assert.equal(editor.disabled,true);
 await act(async()=>requests[0].ok());await tick();
 assert.equal(requests.length,2);assert.equal(requests[0].input.completed,false);assert.equal(requests[1].input.completed,true);
 await act(async()=>requests[1].ok());await tick();
 assert.equal(receipts.length,2);assert.equal(completed,1);
});
test('failed explicit save releases editor and preserves the draft',async()=>{
 await mount({disableWhileSaving:true});await edit('retained');await save();
 await act(async()=>requests[0].rejectGraphql());await tick();
 assert.equal(editor.disabled,undefined);assert.equal(toolbar.loading,false);
 assert.ok([...stored.values()].some(d=>d.value.answer==='retained'));
});
test('non-triggering completion displays manual changes rather than a saved confirmation',async()=>{
 await mount(selective);await completeTask();
 assert.equal(autosaveStatus.manualChanges,true);
 assert.ok(document.body.textContent.includes('kräver att du klickar på Spara'));
 assert.ok(!document.body.textContent.includes('Sparat på servern'));
 await save();await act(async()=>requests[0].ok());await tick();assert.equal(autosaveStatus.manualChanges,false);
});
test('locked drafts remain readable without starting sync, restoring, deleting or sending',async()=>{
 await mount();await edit('visible locked draft');await save();await act(async()=>requests[0].rejectGraphql());await tick();
 const before=JSON.stringify([...stored.values()]);
 await act(async()=>{setAutosave(false);setReadOnly(true)});await tick();
 assert.equal(autosaveStatus.readOnly,true);assert.equal(autosaveStatus.state.drafts.length,1);
 assert.ok(document.body.textContent.includes('visible locked draft'));
 assert.ok(!document.body.textContent.includes('Återställ detta utkast'));
 assert.ok(!document.body.textContent.includes('Behåll serverns version'));
 await tick(40);assert.equal(requests.length,1);assert.equal(JSON.stringify([...stored.values()]),before);
});


test('editor disabling follows actual form values rather than parent component state',async()=>{
 await mount({...selective,autosaveInterval:10000,tabs:[{key:'task',fields:[
  {name:'answer',type:'editor',disabledWhen:v=>!!v.completed},{name:'completed',type:'hidden'}
 ]}]});
 assert.equal(editor.disabled,false);await completeTask();assert.equal(editor.disabled,true);
 await edit('must not replace answer');assert.equal(editor.value,'original');
 await act(async()=>toolbar.triggerChange({name:'completed',getNewValue:()=>false}));await tick();
 assert.equal(editor.disabled,false);await edit('editable again');assert.equal(editor.value,'editable again');
});

test('restoring a completed draft disables the editor before its scheduled autosave',async()=>{
 await mount({...selective,autosaveInterval:10000,tabs:[{key:'task',fields:[
  {name:'answer',type:'editor',disabledWhen:v=>!!v.completed},{name:'completed',type:'hidden'}
 ]}]});
 await edit('recovered final text');await completeTask();await save();
 await act(async()=>requests[0].rejectGraphql());await tick();
 await act(async()=>setAutosave(false));await tick();
 await act(async()=>toolbar.triggerChange({name:'completed',getNewValue:()=>false}));await tick();
 assert.equal(editor.disabled,false);
 await act(async()=>setAutosave(true));await tick();
 assert.equal(autosaveStatus.state.status,'recovery');
 const key=autosaveStatus.state.drafts[0].key;
 await act(async()=>autosaveStatus.restore(key));await tick();
 assert.equal(editor.disabled,true);assert.equal(editor.value,'recovered final text');
 await edit('must not enter restored completed draft');assert.equal(editor.value,'recovered final text');
 assert.equal(requests.length,1);
});

test('explicit save lock blocks dirty form callbacks including submit',async()=>{
 await mount({autosave:false,toolbarProps:{options:{saveButton:{disabled:true}}}});
 await edit('dirty from tab or editor');assert.equal(toolbar.options.saveButton.disabled,true);
 await save();await act(async()=>{void toolbar.onSubmit()});await tick();
 assert.equal(requests.length,0);assert.equal(toasts.length,0);await finish();
});
