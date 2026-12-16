import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root=new URL('../extensions/quality-ucm/',import.meta.url),cdr=fs.readFileSync(new URL('cdr.js',root),'utf8');
async function runCdr(missing=false,duplicateLabelId=false,grandstream=false){
 let submitted=0,completed=0;const timers=[],banners=[];
 class Input{constructor(x,y){this.rect={left:x,right:x+100,top:y,bottom:y+20};this.type='text';this.disabled=false;this._value=''}get value(){return this._value}set value(v){this._value=v}getClientRects(){return [this.rect]}getBoundingClientRect(){return this.rect}focus(){}blur(){}dispatchEvent(){}}
 const label=(text,x,y)=>({textContent:text,tagName:'LABEL',htmlFor:'',childElementCount:0,getClientRects:()=>[1],getBoundingClientRect:()=>({left:x,right:x+75,top:y,bottom:y+20})});
 const labels=[label('Start Time',10,10),label('End Time',450,10),label('Extension',10,100)];
 if(duplicateLabelId)labels[2].htmlFor='shared-id';
 const inputs=[new Input(100,10),new Input(240,10),new Input(550,10),new Input(690,10),new Input(100,100)];
 const defaults=['2026-10-01','00:00','2026-10-22','01:47',''];if(grandstream){inputs.forEach((input,i)=>input.value=defaults[i]);inputs[4].id='ext_number'}
 const makeButton=(name,click)=>({textContent:name,click,getClientRects:()=>[1]});
 const buttons=[makeButton('Filter',()=>submitted++),makeButton('Reset',()=>inputs.forEach((input,i)=>input.value=grandstream?defaults[i]:''))];
 const row={textContent:'2026-10-22 08:15:22',style:{},getClientRects:()=>[1],scrollIntoView(){}};
 const document={getElementById:()=>inputs[0],documentElement:{append:node=>banners.push(node)},createElement:()=>({style:{},setAttribute(){}}),querySelectorAll:selector=>selector==='input'?missing?inputs.slice(0,2):inputs:selector==='label,td,th,span,div'?grandstream?[]:labels:selector==='tbody tr,[role=row]'?submitted?[row]:[]:buttons};
 const ctx=vm.createContext({document,location:{pathname:'/cdr/cdr'},window:{addEventListener(){}},chrome:{runtime:{sendMessage:async m=>m.type==='quality-pending-call'?{ok:true,call:{extension:'116',start:'2026-10-22T05:15:22.000Z',end:'2026-10-22T05:16:11.000Z'}}:(completed++,{ok:true})}},HTMLInputElement:Input,Event,getComputedStyle:()=>({visibility:'visible'}),setTimeout:fn=>(timers.push(fn),timers.length),clearTimeout(){}});
 await vm.runInContext(cdr,ctx);
 for(let i=0;i<70&&timers.length;i++){timers.shift()();await new Promise(resolve=>setImmediate(resolve))}
 return {submitted,completed,inputs,row,banners};
}
test('UCM helper fills Amman date, minute range and extension then highlights one matching row',async()=>{
 const t=await runCdr();assert.equal(t.submitted,1);assert.equal(t.completed,1);assert.deepEqual(t.inputs.map(i=>i.value),['2026-10-22','08:15','2026-10-22','08:17','116']);assert.equal(t.row.style.outline,'3px solid #2563eb');
});
test('UCM helper never submits when required fields cannot be identified',async()=>{
 const t=await runCdr(true);assert.equal(t.submitted,0);assert.equal(t.completed,0);assert.match(t.banners[0].textContent,/No filter was submitted/);
});
test('extension permission model has no fixed private host or access to cookies',()=>{
 const manifest=JSON.parse(fs.readFileSync(new URL('manifest.json',root),'utf8'));
 assert.deepEqual(manifest.permissions,['storage','scripting']);assert.equal(manifest.host_permissions,undefined);assert.deepEqual(manifest.content_scripts[0].matches,['https://soubabood15.github.io/repo/quality_calls.html*']);
 for(const path of ['background.js','bridge.js','cdr.js','popup.js']){const code=fs.readFileSync(new URL(path,root),'utf8');new vm.Script(code);assert.doesNotMatch(code,/192\.168\.|document\.cookie|eval\(/)}
});
test('background rejects untrusted sites and invalid call metadata before opening tabs',async()=>{
 let listener,opened=0;
 const ctx=vm.createContext({URL,chrome:{runtime:{onMessage:{addListener:fn=>listener=fn}},tabs:{onRemoved:{addListener(){}},create:async()=>{opened++;return {id:1}}},storage:{local:{get:async()=>({})}}}});
 vm.runInContext(fs.readFileSync(new URL('background.js',root),'utf8'),ctx);
 const send=(call,url)=>new Promise(resolve=>listener({type:'quality-open-call',call},{url,tab:{id:2}},resolve));
 const call={id:'session1',extension:'116',start:'2026-10-22T05:00:00Z',end:'2026-10-22T05:01:00Z'};
 assert.equal((await send(call,'https://untrusted.example/repo/quality_calls.html')).ok,false);
 assert.equal((await send({...call,extension:'not-extension'},'https://soubabood15.github.io/repo/quality_calls.html')).ok,false);
 assert.equal(opened,0);
});

test('a reused label target cannot make Extension reuse a date field',async()=>{
 const t=await runCdr(false,true);assert.equal(t.submitted,1);assert.equal(t.completed,1);assert.equal(t.inputs[4].value,'116');assert.equal(t.inputs[0].value,'2026-10-22');
});

test('UCM6300 anonymous date inputs and ext_number work without label heuristics',async()=>{
 const t=await runCdr(false,false,true);assert.equal(t.submitted,1);assert.equal(t.completed,1);assert.deepEqual(t.inputs.map(i=>i.value),['2026-10-22','08:15','2026-10-22','08:17','116']);assert.match(t.banners[0].textContent,/1\.0\.2/);
});
