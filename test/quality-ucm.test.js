import test from 'node:test';
import assert from 'node:assert/strict';
import {createQualityUcmHandler} from '../server/quality-ucm.js';
function setup(role='quality',callFound=true){
 const queries=[],call={external_id:'cdr1',session_id:'session1',agent_extension:'110',started_at:'2026-10-21T22:00:00Z',ended_at:'2026-10-21T22:01:00Z',talk_seconds:60};
 const env={trainer_kb:{prepare(sql){const q={sql};queries.push(q);return {bind(...values){q.values=values;return this},first:async()=>sql.includes('FROM quality_calls')?{id:'one',agent_username:'agent',call_date:'2026-10-22',source_type:'manual_reference'}:callFound?call:null,all:async()=>({results:[call]}),run:async()=>({meta:{changes:1}})}}}};
 const handler=createQualityUcmHandler({authenticate:async()=>role?{role}:null,json:(body,status,headers)=>({body,status,headers})});
 const request=body=>handler(new Request('https://example.com',{method:'POST',body:JSON.stringify(body)}),env);
 return {queries,request};
}
test('quality call lookup rejects unauthenticated and agent users before querying',async()=>{
 for(const [role,status] of [[null,401],['agent',403]]){const t=setup(role);assert.equal((await t.request({action:'list',evaluation_id:'one'})).status,status);assert.equal(t.queries.length,0)}
});
test('lookup scopes metadata to employee and Amman day and does not expose raw CDR',async()=>{
 const t=setup(),result=await t.request({action:'list',evaluation_id:'one'});assert.equal(result.status,200);
 const q=t.queries[1];assert.match(q.sql,/username=\?\) AND started_at>=\? AND started_at<\? AND answered=1/);assert.doesNotMatch(q.sql,/raw_json|source_number|destination_number/);
 assert.deepEqual(q.values,['agent','2026-10-21T21:00:00.000Z','2026-10-22T21:00:00.000Z',0]);assert.equal(result.headers['Cache-Control'],'no-store');
});
test('link validates call scope before changing evaluation and preserves manual source type',async()=>{
 const denied=setup('quality',false);assert.equal((await denied.request({action:'link',evaluation_id:'one',source_call_id:'other'})).status,400);assert.equal(denied.queries.length,2);
 const allowed=setup();assert.equal((await allowed.request({action:'link',evaluation_id:'one',source_call_id:'cdr1'})).status,200);
 assert.deepEqual(allowed.queries[1].values,['agent','2026-10-21T21:00:00.000Z','2026-10-22T21:00:00.000Z','cdr1']);
 assert.match(allowed.queries[2].sql,/SET source_call_id=/);assert.doesNotMatch(allowed.queries[2].sql,/SET source_type=/);
});
test('invalid pagination does not query CDR',async()=>{
 const t=setup();assert.equal((await t.request({action:'list',evaluation_id:'one',offset:-1})).status,400);assert.equal(t.queries.length,1);
});

test('preview validates employee/day and never writes or links the evaluation',async()=>{
 const t=setup();const result=await t.request({action:'preview',evaluation_id:'one',source_call_id:'cdr1'});
 assert.equal(result.status,200);assert.equal(result.body.call.external_id,'cdr1');assert.equal(t.queries.length,2);assert.equal(t.queries.some(q=>q.sql.startsWith('UPDATE')),false);
 const denied=setup('quality',false);assert.equal((await denied.request({action:'preview',evaluation_id:'one',source_call_id:'other'})).status,400);
});
