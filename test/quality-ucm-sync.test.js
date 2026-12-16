import test from 'node:test';
import assert from 'node:assert/strict';
import {createQualityCalls} from '../connector/ucm-quality-calls.mjs';
import {startDaySync} from '../connector/ucm-day-sync.mjs';
import {completeQualityCalls,qualityCallCache,requestQualityCalls,claimQualityCalls} from '../server/quality-ucm-jobs.js';
const day='2026-10-22';
const raw={session:'session',uniqueid:'leg',start:day+' 08:00:00',end:day+' 08:01:00',dstchannel_ext:'116',disposition:'ANSWERED',billsec:60,src:'private-number',password:'secret'};
test('quality metadata excludes other employees, unanswered calls, wrong days and private fields',()=>{
 const out=createQualityCalls(day,['116']);out.add([raw,raw,{...raw,session:'other',dstchannel_ext:'117'},{...raw,session:'miss',disposition:'NO ANSWER',billsec:0},{...raw,session:'yesterday',start:'2026-10-21 08:00:00'}]);
 const calls=out.finish();assert.equal(calls.length,1);assert.equal(calls[0].agent_extension,'116');assert.equal(calls[0].started_at,'2026-10-22T05:00:00.000Z');assert.ok(!JSON.stringify(calls).includes('private-number'));assert.ok(!JSON.stringify(calls).includes('secret'));
});
test('connector returns quality details only for quality jobs and leaves summary behavior intact',async()=>{
 const sent=[];const sync=startDaySync({UCM_WS_URL:'wss://fixture:8089',CLOUDFLARE_QUEUE_ENDPOINT:'https://receiver.invalid',UCM_INGEST_USERNAME:'fixture',UCM_INGEST_PASSWORD:'fixture'},{intervalMs:1e6,client:{cdrPage:async()=>[raw]},log:()=>{},fetcher:async(url,opts)=>{const body=JSON.parse(opts.body);sent.push(body);return {ok:true,json:async()=>body.action==='claim'?{job:{kind:'quality',day,request_id:'quality-fixture',username:'116',extensions:['116']}}:{ok:true}}}});
 try{await sync.tick();const result=sent.find(b=>b.action==='complete');assert.equal(result.calls.length,1);assert.equal(result.summary,undefined);assert.equal(result.calls[0].agent_extension,'116')}finally{sync.stop()}
});
test('quality jobs validate connector results, isolate caches and release only matching locks',async()=>{
 const objects=new Map(),releases=[];let reserved=false;
 const env={trainer_kb_files:{get:async key=>objects.has(key)?{json:async()=>JSON.parse(objects.get(key))}:null,put:async(key,value)=>objects.set(key,value)},trainer_kb:{prepare:sql=>({bind(...values){this.values=values;return this},first:async()=>{if(sql.startsWith('INSERT')){if(reserved)return null;reserved=true;return {value:'reserved'}}return null},run:async()=>{releases.push(sql);reserved=false}})}};
 assert.equal((await requestQualityCalls(env,'116',day,['116'])).status,'pending');
 const job=JSON.parse([...objects.values()][0]);
 assert.equal(await qualityCallCache(env,'117',day),null);
 assert.equal((await claimQualityCalls(env,{owner:'116',day,request_id:job.request_id})).kind,'quality');
 const out=createQualityCalls(day,['116']);out.add([raw]);
 const bad=await completeQualityCalls(env,{...job,action:'complete',calls:[{...out.finish()[0],agent_extension:'117'}]});assert.equal(bad.code,400);assert.equal(releases.length,0);
 assert.equal((await completeQualityCalls(env,{...job,action:'complete',calls:out.finish()})).ok,true);assert.equal((await qualityCallCache(env,'116',day)).length,1);assert.equal(releases.length,1);
});

test('quality metadata carries the recording filename instead of a repeated session label',()=>{
 const parser=createQualityCalls(day,['116']);parser.add([{...raw,session:'s',recordfiles:'2026-10/auto-123-116-456.wav',password:'secret'}]);
 assert.equal(parser.finish()[0].call_name,'auto-123-116-456.wav');assert.ok(!JSON.stringify(parser.finish()).includes('secret'));
});
