import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const page=readFileSync(new URL('../quality_calls.html',import.meta.url),'utf8');

test('restoring eBook access renews a rejected token before entering Quality',async()=>{
  const shared={access_token:'expired',refresh_token:'refresh'};
  const session={user:{id:'quality-user'}};
  const attempts=[];
  const context=vm.createContext({
    localStorage:{getItem:()=>JSON.stringify(shared)},
    db:{auth:{
      setSession:async value=>{attempts.push(value.access_token);return {error:{status:401}}},
      refreshSession:async value=>{attempts.push(value.refresh_token);return {data:{session}}},
    }},
    enter:async value=>attempts.push(value.user.id),
  });
  vm.runInContext(page.slice(page.indexOf('async function enterFromEbookSession()'),page.indexOf('async function login()')),context);
  assert.equal(await context.enterFromEbookSession(),true);
  assert.deepEqual(attempts,['expired','refresh','quality-user']);
});

test('loading all evaluation pages starts UCM preparation as each page arrives',async()=>{
  const calls=Array.from({length:1001},(_,id)=>({id}));
  const requested=[],queued=[],ordered=[];
  const client={from:()=>({
    select(){return this},
    order(field){ordered.push(field);return this},
    async range(start,end){
      requested.push(start);
      if(start)assert.equal(queued.at(-1).at(-1).id,start-1);
      return {data:calls.slice(start,end+1)};
    },
  })};
  const context=vm.createContext({queueQualityUcmCalls:page=>queued.push(page)});
  vm.runInContext(page.slice(page.indexOf('async function fetchQualityCalls('),page.indexOf('function loadCalls()')),context);
  assert.equal((await context.fetchQualityCalls(client)).length,calls.length);
  assert.deepEqual(requested,[0,500,1000]);
  assert.deepEqual(ordered,['created_at','id','created_at','id','created_at','id']);
});

test('the call picker shares in-flight and ready pages with UCM preparation',async()=>{
  const source=readFileSync(new URL('../assets/js/quality-ucm.js',import.meta.url),'utf8');
  const requested=[];
  let complete;
  const context=vm.createContext({
    qualityCallDate:row=>row.call_date,
    qualityUcmApi:body=>{requested.push(body);return new Promise(resolve=>{complete=resolve})}
  });
  vm.runInContext(source.slice(source.indexOf('const qualityUcmWarmQueue='),source.indexOf('function queueQualityUcmCalls(')),context);
  const first={id:'evaluation-1',agent_username:'101',call_date:'2026-12-14'};
  const second={...first,id:'evaluation-2'};
  const request=context.qualityUcmListPage(first);
  assert.equal(context.qualityUcmListPage(second),request);
  assert.equal(requested.length,1);
  const available={calls:[{external_id:'call-1'}],has_more:false};
  complete(available);
  await request;
  assert.equal(await context.qualityUcmListPage(second),available);
  assert.equal(requested.length,1);
});
