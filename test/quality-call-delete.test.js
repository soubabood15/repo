import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const worker=fs.readFileSync(new URL('../worker.js',import.meta.url),'utf8');
const rest=worker.slice(worker.indexOf('async function rest('),worker.indexOf('async function requireAdmin('));
async function remove(role,query,admin=false){
  const deleted=[];
  const ctx=vm.createContext({TABLES:new Set(['quality_calls']),UCM_ADMIN_TABLES:new Set(),columnsFor:async()=>new Set(),whereFrom:()=>({sql:' WHERE id=? AND source_type=?',values:['one','manual_reference']}),verifyWrite:async()=>true,requireAdmin:async()=>admin,currentAccount:async()=>({account:{id:'user'}}),json:(body,status)=>({body,status})});
  vm.runInContext(rest,ctx);
  const env={trainer_kb:{prepare:sql=>({bind:()=>({first:async()=>role?{role}:null,run:async()=>deleted.push(sql)})})}};
  const request=new Request('https://example.com/?'+query,{method:'DELETE'});
  const result=await ctx.rest(request,env,new URL(request.url),'quality_calls');
  return {result,deleted};
}
test('only active quality and trainer roles can delete one manual call',async()=>{
  for(const role of ['quality','trainer']){
    const {result,deleted}=await remove(role,'id=eq.one&source_type=eq.manual_reference');
    assert.equal(result.status,200);assert.equal(deleted.length,1);
  }
  for(const [role,query] of [['agent','id=eq.one&source_type=eq.manual_reference'],[null,'id=eq.one&source_type=eq.manual_reference'],['quality','id=eq.one'],['trainer','source_type=eq.manual_reference'],['quality','id=in.(one,two)&source_type=eq.manual_reference'],['quality','id=eq.one&source_type=eq.ucm']]){
    const {result,deleted}=await remove(role,query);assert.equal(result.status,403);assert.equal(deleted.length,0);
  }
});
test('admin bulk deletion remains available',async()=>{
  const {result,deleted}=await remove('admin','id=in.(one,two)',true);assert.equal(result.status,200);assert.equal(deleted.length,1);
});
test('quality page scripts parse and login starts hidden',()=>{
  const html=fs.readFileSync(new URL('../quality_calls.html',import.meta.url),'utf8');
  for(const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi))if(match[1].trim())new vm.Script(match[1]);
  assert.match(html,/#login\{display:none\}/);
});
test('new calls have separate name and project fields',()=>{
  const html=fs.readFileSync(new URL('../quality_calls.html',import.meta.url),'utf8');
  assert.match(html,/<select id="newEvaluationProject" required>/);
  assert.doesNotMatch(html,/projectFilter/);
  assert.match(html,/<input id="newEvaluationTitle"/);
  assert.ok(html.includes("title=$('newEvaluationTitle').value.trim()"));
  assert.match(html,/project_id:project,title/);
});
test('saving a pending call adds one successor; saving it again adds none',async()=>{
  const html=fs.readFileSync(new URL('../quality_calls.html',import.meta.url),'utf8');
  const source=html.slice(html.indexOf('function qualityNextTitle('),html.indexOf('function confirmQualityDelete('));
  const row={id:'one',title:'Call 1',source_type:'manual_reference',status:'pending',agent_username:'agent',agent_name:'Agent',call_date:'2026-10-22',project_id:'saraya'};
  const inserted=[],nodes={msg:{},filter:{}},button={disabled:false};
  const ctx=vm.createContext({rows:[row],profile:{username:'quality'},qualityCallDate:r=>r.call_date,$:id=>nodes[id],qualityCriterionValue:()=>0,qualityScoresNotify:null,loadCalls:async()=>{},qualityDb:()=>({from:()=>{
    let operation='';return {update(){operation='update';return this},select(){return this},eq(){return this},insert(payload){operation='insert';inserted.push(payload);return this},then(resolve){resolve({data:operation==='insert'?[{id:'two'}]:[],error:null})}}}})});
  vm.runInContext(source,ctx);
  const card={dataset:{id:'one'},querySelector:selector=>selector==='[data-save]'?button:{value:''}};
  await ctx.saveEvaluation(card);assert.equal(inserted.length,1);assert.equal(inserted[0].title,'Call 2');assert.equal(inserted[0].project_id,'saraya');assert.equal(inserted[0].agent_username,'agent');
  await ctx.saveEvaluation(card);assert.equal(inserted.length,1);
});
test('finishing deletes only fetched pending manual calls with status guards',async()=>{
  const html=fs.readFileSync(new URL('../quality_calls.html',import.meta.url),'utf8');
  const source=html.slice(html.indexOf('async function finishQualityAgent('),html.indexOf('async function saveEvaluation('));
  const queries=[],row={id:'one',agent_username:'agent',call_date:'2026-10-22'};
  const ctx=vm.createContext({rows:[row],qualityCallDate:r=>r.call_date,$:()=>({}),qualityScoresNotify:null,qualityAnimate:async()=>{},loadCalls:async()=>{},qualityDb:()=>({from:()=>{const q={filters:[]};queries.push(q);return {select(){q.type='select';return this},delete(){q.type='delete';return this},eq(k,v){q.filters.push([k,v]);return this},then(resolve){resolve({data:q.type==='select'?[{id:'pending'}]:[],error:null})}}}})});
  vm.runInContext(source,ctx);
  await ctx.finishQualityAgent({dataset:{id:'one'},closest:()=>({querySelectorAll:()=>[]})});
  assert.deepEqual(queries[0].filters,[['agent_username','agent'],['call_date','2026-10-22'],['source_type','manual_reference'],['status','pending']]);
  assert.deepEqual(queries[1].filters,[['id','pending'],['source_type','manual_reference'],['status','pending']]);
});
