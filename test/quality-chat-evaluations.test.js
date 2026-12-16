import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {createQualityChatHandler} from '../server/quality-chat-evaluations.js';

function setup(t){
  const sql=new DatabaseSync(':memory:');
  t.after(()=>sql.close());
  sql.exec("CREATE TABLE trainer_users(username TEXT,full_name TEXT,role TEXT,active INTEGER); INSERT INTO trainer_users VALUES ('101','Active Agent','agent',1),('102','Inactive','agent',0),('admin','Admin','admin',1);");
  sql.exec(readFileSync(new URL('../migrations/0027_quality_chat_evaluations.sql',import.meta.url),'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0028_quality_chat_delay_minutes.sql',import.meta.url),'utf8'));
  const db={prepare(statement){
    return {bind(...params){
      return {first:()=>sql.prepare(statement).get(...params),all:()=>({results:sql.prepare(statement).all(...params)})};
    },all:()=>({results:sql.prepare(statement).all()})};
  }};
  const handler=createQualityChatHandler({
    authenticate:request=>{
      const role=request.headers.get('x-test-role');
      return role?{role,username:role==='quality'?'reviewer':role}:null;
    },
    json:(payload,status,headers)=>Response.json(payload,{status,headers})
  });
  return (role,params={},body,method=body?'POST':'GET')=>{
    const url=new URL('https://example.test/functions/v1/quality-chat-evaluations?'+new URLSearchParams(params));
    return handler(new Request(url,{
      method,
      headers:role?{'x-test-role':role}:{},
      body:body?JSON.stringify(body):undefined
    }),{trainer_kb:db},url);
  };
}

const evaluation={
  ticket_number:'TKT-1',employee_username:'101',opened_at:'2026-12-05T23:58:00',
  first_response_at:'2026-12-06T00:00:00',contact_category:'Driver',mistake:'2 minutes',
  mistake_type:'Delay',customer_suggestions:'Customer note',notes:'Evaluator note'
};

test('Quality saves a chat evaluation with its employee and evaluator and rejects duplicate tickets',async t=>{
  const send=setup(t);
  assert.equal((await send('quality',{},evaluation)).status,201);
  assert.equal((await send('trainer',{}, {...evaluation,ticket_number:'tkt-1'})).status,409);
  assert.equal((await send('quality',{}, {...evaluation,ticket_number:'TKT-2',first_response_at:'2026-12-05T23:57'})).status,400);
  assert.equal((await send('quality',{}, {...evaluation,ticket_number:'TKT-2',employee_username:'102'})).status,400);
  const {evaluations}=await (await send('quality')).json();
  assert.equal(evaluations.length,1);
  assert.equal(evaluations[0].employee_name,'Active Agent');
  assert.equal(evaluations[0].evaluator_username,'reviewer');
  assert.equal(evaluations[0].first_response_at,'2026-12-06T00:00:00');
});

test('Admin exports both inclusive opening dates and other roles cannot export',async t=>{
  const send=setup(t);
  for(const [ticket,time] of [['A','2026-12-05T00:00:00'],['B','2026-12-12T23:59:59'],['C','2026-12-13T00:00:00']]){
    assert.equal((await send('quality',{}, {...evaluation,ticket_number:ticket,opened_at:time,first_response_at:''})).status,201);
  }
  const filter={action:'export',from:'2026-12-05',to:'2026-12-12'};
  assert.equal((await send(null,filter)).status,401);
  assert.equal((await send('agent')).status,403);
  assert.equal((await send('quality',filter)).status,403);
  assert.equal((await send('admin',{...filter,to:'2026-02-30'})).status,400);
  const result=await send('admin',filter);
  assert.equal(result.headers.get('Cache-Control'),'no-store');
  const {evaluations}=await result.json();
  assert.deepEqual(evaluations.map(row=>row.ticket_number),['B','A']);
});

test('delay accepts whole minutes, including zero, and leaves legacy evaluations blank',async t=>{
  const send=setup(t);
  assert.equal((await send('quality',{},evaluation)).status,201);
  assert.equal((await send('quality',{},{...evaluation,ticket_number:'45',delay_minutes:45})).status,201);
  assert.equal((await send('quality',{},{...evaluation,ticket_number:'zero',delay_minutes:0})).status,201);
  for(const value of [-1,1.5,'45']){
    assert.equal((await send('quality',{},{...evaluation,ticket_number:'invalid',delay_minutes:value})).status,400);
  }
  const {evaluations}=await (await send('admin',{action:'export',from:'2026-12-05',to:'2026-12-05'})).json();
  assert.deepEqual(evaluations.map(row=>row.delay_minutes),[0,45,null]);
});

test('the original evaluator can edit dates and the administrator can delete',async t=>{
  const send=setup(t);
  const {id}=await (await send('quality',{},evaluation)).json();
  const replacement={...evaluation,opened_at:'2026-12-12',first_response_at:'',delay_minutes:45};
  assert.equal((await send('trainer',{id},replacement,'PATCH')).status,403);
  assert.equal((await send('trainer',{id},undefined,'DELETE')).status,403);
  assert.equal((await send('quality',{id},replacement,'PATCH')).status,200);
  const {evaluations}=await (await send('admin',{action:'export',from:'2026-12-12',to:'2026-12-12'})).json();
  assert.equal(evaluations[0].opened_at,'2026-12-12T00:00:00');
  assert.equal(evaluations[0].delay_minutes,45);
  assert.equal(evaluations[0].evaluator_username,'reviewer');
  const {id:otherId}=await (await send('quality',{},{...evaluation,ticket_number:'TKT-2'})).json();
  assert.equal((await send('admin',{id},{...replacement,ticket_number:'tkt-2'},'PATCH')).status,409);
  assert.equal((await send('quality',{id:otherId},undefined,'DELETE')).status,200);
  assert.equal((await send('admin',{id},undefined,'DELETE')).status,200);
  assert.equal((await send('quality',{id},undefined,'DELETE')).status,404);
});
