import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { salesHubRoute } from '../server/sales-hub.js';
import { salesDay } from '../server/sales-analytics.js';

function fixture(){
  const sql=new DatabaseSync(':memory:');
  sql.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE auth_accounts(id TEXT PRIMARY KEY,email TEXT,active INTEGER);
    CREATE TABLE auth_sessions(id TEXT PRIMARY KEY,user_id TEXT,expires_at TEXT);
    CREATE TABLE trainer_users(id TEXT PRIMARY KEY,auth_user_id TEXT,active INTEGER);
  `);
  sql.exec(readFileSync(new URL('../migrations/0025_sales_hub.sql',import.meta.url),'utf8'));
  sql.exec(readFileSync(new URL('../migrations/0026_sales_call_queue.sql',import.meta.url),'utf8'));
  for(const [id,role] of [['admin','admin'],['rep','employee'],['second','employee'],['client','client'],['portal-admin',null]]){
    sql.prepare('INSERT INTO auth_accounts VALUES(?,?,1)').run(id,id+'@test.invalid');
    sql.prepare('INSERT INTO auth_sessions VALUES(?,?,?)').run('session-'+id,id,'2099-01-01');
    sql.prepare('INSERT INTO trainer_users VALUES(?,?,1)').run('profile-'+id,id);
    if(role)sql.prepare('INSERT INTO sh_members(user_id,name,role,active) VALUES(?,?,?,1)').run(id,id,role);
  }
  sql.exec(`INSERT INTO sh_companies VALUES('a','A','JOD',1,'{"notes":"private"}'),('b','B','USD',1,'{}');
    INSERT INTO sh_assignments VALUES('rep','a'),('second','b'),('client','a');`);
  const db={
    prepare(query){
      const prepared=sql.prepare(query);
      const wrap=(args=[])=>({
        bind:(...values)=>wrap(values),
        first:()=>prepared.get(...args),
        all:()=>({results:prepared.all(...args)}),
        run:()=>({meta:{changes:prepared.run(...args).changes}})
      });
      return wrap();
    },
    async batch(statements){
      sql.exec('BEGIN');
      try{const results=statements.map(statement=>statement.run());sql.exec('COMMIT');return results;}
      catch(error){sql.exec('ROLLBACK');throw error;}
    }
  };
  const req=(actor,path,method='GET',body)=>{
    const url=new URL('https://test.invalid/functions/v1/sales-hub/'+path);
    return salesHubRoute(new Request(url,{method,body:body?JSON.stringify(body):undefined}),{trainer_kb:db},url,
      async()=>actor?{account:{id:actor},payload:{session_id:'session-'+actor}}:null,()=>({}));
  };
  return {req,sql};
}

test('sales employees can work their own tickets without changing attribution or exporting',async()=>{
  const {req,sql}=fixture();
  const create=await req('rep','tickets','POST',{company_id:'a',data:{prospect:'Sample',email:'sales@test.invalid'}});
  assert.equal(create.status,201);
  const {id}=await create.json();
  let row=await (await req('rep','tickets/'+id)).json();
  assert.equal(row.creator_id,'rep');
  assert.equal(row.creator_name,'rep');
  assert.equal(row.owner_id,'rep');
  assert.equal((await req('rep','tickets/'+id,'PATCH',{revision:1,owner_id:'second'})).status,403);
  assert.equal((await req('rep','tickets/'+id,'PATCH',{revision:1,creator_id:'second'})).status,403);
  assert.equal((await req('rep','export','POST',{})).status,403);
  assert.equal((await req('rep','tickets','POST',{company_id:'b',data:{prospect:'Other tenant'}})).status,404);
  assert.equal((await req('second','tickets/'+id)).status,404);
  assert.equal((await req('rep','tickets','POST',{company_id:'a',data:{prospect:'Duplicate',email:'SALES@test.invalid'}})).status,409);
  assert.equal((await req('rep','tickets/'+id,'PATCH',{revision:1,stage:'Qualified'})).status,200);
  const timeline=await (await req('rep','tickets/'+id+'/timeline')).json();
  assert.equal(timeline[0].current,'Qualified');
  assert.equal(timeline[0].previous,'New Lead');
  row=sql.prepare('SELECT * FROM sh_records WHERE id=?').get(id);
  assert.equal(row.revision,2);
  assert.equal((await req('rep','tickets/'+id,'PATCH',{revision:1,stage:'Contacted'})).status,409);
  assert.equal((await req('rep','tickets/'+id,'DELETE',{revision:1})).status,409);
  assert.equal((await req('rep','tickets/'+id,'DELETE',{revision:2})).status,200);
  assert.equal((await req('rep','tickets/'+id)).status,404);
  assert.equal(sql.prepare('SELECT deleted FROM sh_records WHERE id=?').get(id).deleted,1);
  assert.equal(sql.prepare("SELECT reason FROM sh_audit WHERE entity_id=? ORDER BY seq DESC LIMIT 1").get(id).reason,'Employee soft deletion');
});

test('client isolation applies to dashboard, company details, writes and export',async()=>{
  const {req,sql}=fixture();
  await req('rep','tickets','POST',{company_id:'a',data:{prospect:'Private prospect'}});
  await req('second','tickets','POST',{company_id:'b',data:{prospect:'Other prospect'}});
  const response=await req('client','dashboard?period=daily');
  assert.equal(response.status,200);
  const data=await response.json();
  assert.equal(data.totals.leads,1);
  assert.deepEqual(data.details,[]);
  assert.equal(data.employees,undefined);
  assert.equal((await req('client','dashboard?company=b')).status,404);
  const me=await (await req('client','me')).json();
  assert.deepEqual(me.companies.map(c=>c.id),['a']);
  assert.equal(me.companies[0].notes,undefined);
  assert.equal((await req('client','tickets','POST',{})).status,403);
  assert.equal((await req('client','export','POST',{})).status,403);
  assert.equal((await req(null,'me')).status,401);
  sql.exec("DELETE FROM auth_sessions WHERE user_id='client'");
  assert.equal((await req('client','me')).status,403);
});

test('sales admin changes credit and deactivates users without losing creation history',async()=>{
  const {req,sql}=fixture();
  assert.equal((await req('portal-admin','me')).status,403);
  assert.equal((await req('admin','assignments/second/a','POST',{reason:'Coverage'})).status,200);
  assert.equal((await req('admin','assignments/client/b','POST',{reason:'Wrong company'})).status,409);
  const {id}=await (await req('rep','tickets','POST',{company_id:'a',data:{prospect:'Sample'}})).json();
  assert.equal((await req('admin','tickets/'+id,'PATCH',{revision:1,owner_id:'second',credited_id:'second'})).status,422);
  assert.equal((await req('admin','tickets/'+id,'PATCH',{revision:1,owner_id:'second',credited_id:'second',reason:'Correct the assignment'})).status,200);
  assert.equal((await req('second','tickets/'+id,'DELETE',{revision:2})).status,403);
  assert.equal((await req('admin','members/rep','DELETE',{reason:'Offboarded'})).status,200);
  assert.equal((await req('rep','me')).status,403);
  const row=await (await req('admin','tickets/'+id)).json();
  assert.equal(row.creator_id,'rep');
  assert.equal(row.owner_id,'second');
  assert.equal(row.credited_id,'second');
  const audit=sql.prepare("SELECT * FROM sh_audit WHERE entity_id=? ORDER BY seq DESC").get(id);
  assert.equal(JSON.parse(audit.previous).owner_id,'rep');
  assert.equal(JSON.parse(audit.current).owner_id,'second');
  assert.equal(audit.actor_id,'admin');
  assert.throws(()=>sql.prepare('UPDATE sh_records SET creator_id=? WHERE id=?').run('second',id),/immutable/);
  for(const [format,signature] of [['csv','"Dataset"'],['xlsx','PK'],['pdf','%PDF-1.4']]){
    const response=await req('admin','export?period=all&company=a','POST',{format,reason:'Review',types:['tickets']});
    assert.equal(response.status,200);
    assert.ok((await response.text()).startsWith(signature));
  }
  assert.equal(sql.prepare("SELECT COUNT(*) AS total FROM sh_audit WHERE entity='export'").get().total,3);
});

test('dashboard derives calls, distinct leads, won revenue and matched cohorts',async()=>{
  const {req}=fixture();
  const {id}=await (await req('rep','tickets','POST',{company_id:'a',value:250,data:{prospect:'Sample'}})).json();
  for(const event of ['decision_maker','meeting_booked','meeting_completed','quotation']){
    assert.equal((await req('rep','activities','POST',{company_id:'a',ticket_id:id,data:{event}})).status,201);
  }
  await req('rep','tickets/'+id,'PATCH',{revision:1,stage:'Qualified'});
  await req('rep','tickets/'+id,'PATCH',{revision:2,stage:'Closed Won',data:{outcome_reason:'Accepted'}});
  await req('rep','tickets','POST',{company_id:'a',value:900,data:{prospect:'Open opportunity'}});
  await req('admin','targets','POST',{company_id:'a',day:salesDay(),reason:'Daily quota',data:{metric:'planned_hours',period:'daily',amount:8}});
  const dashboard=await (await req('rep','dashboard?period=daily')).json();
  assert.equal(dashboard.totals.leads,2);
  assert.equal(dashboard.totals.attempts,1);
  assert.equal(dashboard.totals.answered,1);
  assert.equal(dashboard.totals.conversations,1);
  assert.equal(dashboard.totals.decision_makers,1);
  assert.equal(dashboard.totals.revenue,250);
  assert.equal(dashboard.totals.pipeline,900);
  assert.equal(dashboard.totals.planned_hours,8);
  assert.equal(dashboard.rates.qualification,100);
  assert.equal(dashboard.rates.win,100);
});

test('pipeline groups current opportunities and keeps summaries within employee scope',async()=>{
  const {req}=fixture();
  await req('rep','tickets','POST',{company_id:'a',stage:'Quotation Sent',value:850,data:{prospect:'Olive Studio'}});
  await req('second','tickets','POST',{company_id:'b',stage:'New Lead',value:200,data:{prospect:'Other tenant'}});
  const response=await req('rep','pipeline');
  assert.equal(response.status,200);
  const board=await response.json();
  assert.equal(board.phase,'proposal');
  assert.deepEqual(board.rows.map(row=>row.data.prospect),['Olive Studio']);
  assert.deepEqual(board.stats.map(({stage,currency,count,value})=>({stage,currency,count,value})),
    [{stage:'Quotation Sent',currency:'JOD',count:1,value:850}]);
  assert.deepEqual((await (await req('rep','pipeline?phase=outreach')).json()).rows,[]);
  assert.deepEqual((await (await req('rep','pipeline?q=missing')).json()).stats,[]);
  assert.equal((await req('rep','pipeline?company=b')).status,404);
  assert.equal((await req('client','pipeline')).status,403);
});

test('quick calls reopen matching tickets and count corrected outcomes only once',async()=>{
  const {req}=fixture();
  const {id}=await (await req('rep','tickets','POST',{company_id:'a',data:{prospect:'Call lead',phone:'٠٧٩-١٢٣-٤٥٦٧'}})).json();
  const match=await (await req('rep','call-ticket','POST',{company_id:'a',phone:'079 123 4567'})).json();
  assert.equal(match.ticket.id,id);
  assert.equal(match.phone,'0791234567');
  assert.equal((await req('rep','call-ticket','POST',{company_id:'b',phone:'0791234567'})).status,404);
  assert.equal((await req('client','call-ticket','POST',{company_id:'a',phone:'0791234567'})).status,403);
  const created=await req('rep','activities','POST',{company_id:'a',ticket_id:id,data:{event:'call_pending'}});
  assert.equal(created.status,201);
  const call=await created.json();
  assert.ok(Number.isFinite(Date.parse(call.created_at)));
  const pendingDashboard=await (await req('rep','dashboard?period=daily')).json();
  assert.equal(pendingDashboard.totals.attempts,1);
  assert.equal(pendingDashboard.totals.answered,0);
  const updated=await req('rep','activities/'+call.id,'PATCH',{revision:call.revision,data:{event:'not_interested'}});
  assert.equal(updated.status,200);
  const corrected=await updated.json();
  assert.equal(corrected.revision,2);
  assert.equal(corrected.created_at,call.created_at);
  const saved=await (await req('rep','activities/'+call.id)).json();
  assert.equal(saved.company_id,'a');
  assert.equal(saved.created_at,call.created_at);
  const dashboard=await (await req('rep','dashboard?period=daily')).json();
  assert.equal(dashboard.totals.attempts,1);
  assert.equal(dashboard.totals.answered,1);
  assert.equal(dashboard.totals.conversations,1);
});

test('employee assignments support multiple companies while client assignments remain single-company',async()=>{
  const {req}=fixture();
  assert.equal((await req('admin','assignments/rep','PATCH',{company_ids:['a','b'],reason:'Coverage'})).status,200);
  const me=await (await req('rep','me')).json();
  assert.deepEqual(me.companies.map(company=>company.id),['a','b']);
  const call=await req('rep','call-ticket','POST',{company_id:'b',phone:'0791234567'});
  assert.equal(call.status,200);
  assert.equal((await req('admin','assignments/client','PATCH',{company_ids:['a','b'],reason:'Test'})).status,422);
  assert.equal((await req('admin','assignments/rep','PATCH',{company_ids:['b'],reason:'Coverage changed'})).status,200);
  assert.equal((await req('rep','dashboard?company=a')).status,404);
});

test('call queues isolate companies, support bulk entry and atomically credit an employee and a won deal',async()=>{
  const {req,sql}=fixture();
  sql.exec(`UPDATE sh_companies SET data=json_set(data,'$.locations','Amman') WHERE id='a';
    UPDATE sh_companies SET data=json_set(data,'$.locations','Aqaba') WHERE id='b';
    INSERT INTO sh_assignments VALUES('second','a');
    UPDATE sh_members SET data_entry=1 WHERE user_id='second';`);
  const phone='0797654321', entries=[{phone,name:'Sample café'},{phone}];
  const a=await req('second','call-queue','POST',{company_id:'a',location:'Amman',category:'cafe',entries});
  assert.equal(a.status,201);
  assert.deepEqual(await a.json(),{added:1,skipped:1});
  assert.equal((await req('admin','call-queue','POST',{company_id:'b',location:'Aqaba',category:'restaurant',entries})).status,201);
  assert.equal((await req('second','dashboard')).status,403);
  assert.equal((await req('rep','call-queue?company=b')).status,404);
  const available=await (await req('rep','call-queue?company=a')).json();
  assert.equal(available.total,1);
  const id=available.rows[0].id;
  assert.equal((await req('second','call-queue/'+id+'/start','POST',{company_id:'a'})).status,403);
  const take=await req('rep','call-queue/'+id+'/start','POST',{company_id:'a'});
  assert.equal(take.status,200,await take.clone().text());
  const {ticket,activity}=await take.json();
  assert.equal(ticket.data.location,'Amman');
  assert.equal(ticket.owner_id,'rep');
  assert.equal(activity.ticket_id,ticket.id);
  assert.equal((await (await req('rep','call-queue?company=a')).json()).total,0);
  assert.equal((await (await req('admin','call-queue?company=b')).json()).total,1);
  assert.equal((await req('admin','call-queue/'+id+'/start','POST',{company_id:'a'})).status,409);
  assert.equal((await req('rep','tickets/'+ticket.id,'PATCH',{revision:1,stage:'Closed Won',value:55,data:{outcome_reason:'Accepted'}})).status,200);
  const upload=await req('second','call-queue','POST',{company_id:'a',entries:[
    {row:2,phone:'0797654322',name:'Second café',location:'Amman',category:'cafe'},
    {row:3,phone:'0797654323',name:'Second restaurant',location:'Amman',category:'restaurant'}
  ]});
  assert.equal(upload.status,201);
  assert.equal((await upload.json()).added,2);
  assert.equal((await req('second','call-queue','POST',{company_id:'a',entries:[
    {row:2,phone:'0797654324',location:'Amman',category:'cafe'},
    {row:3,phone:'0797654325',location:'Aqaba',category:'restaurant'}
  ]})).status,422);
  const imported=await (await req('rep','call-queue?company=a')).json();
  assert.equal(imported.total,2);
  assert.deepEqual(imported.rows.map(row=>row.category).sort(),['cafe','restaurant']);
  const performance=await (await req('admin','queue-performance?period=daily&company=a')).json();
  assert.equal(performance.totals[0].taken,1);
  assert.equal(performance.totals[0].won,1);
  assert.equal(performance.totals[0].won_value,55);
  assert.equal(performance.employees.rep.attempts,1);
  assert.equal(performance.activity[0].prospect,'Sample café');
});
