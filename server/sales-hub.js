import {fields, stages, salesPhases, prospectCategories} from '../assets/js/sales-fields.js';
import {salesAnalytics, salesDay, salesRange, moveDay} from './sales-analytics.js';
import {makeSalesExport} from './sales-export.js';

const root='/functions/v1/sales-hub';
const roles=['admin','employee','client'];
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const jsonType={'Content-Type':'application/json; charset=utf-8'};
const present=row=>({...row,data:JSON.parse(row.data)});
const validDay=value=>dayPattern.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const fail=(status,message)=>{throw Object.assign(new Error(message),{httpStatus:status});};
function string(value, limit=240, required=false){
  if(value==null&&!required)return '';
  if(typeof value!=='string'||value.length>limit||(required&&!value.trim()))fail(422,'A required text field is invalid.');
  return value.trim();
}
function amount(value, max=1e9){
  if(value===''||value==null)return 0;
  if(!['number','string'].includes(typeof value)||!Number.isFinite(Number(value))||Number(value)<0||Number(value)>max)fail(422,'Invalid number.');
  return Number(value);
}
function payload(kind,input){
  if(!input || typeof input!=='object' || Array.isArray(input))fail(422,'Invalid record data.');
  const data={};
  for(const [key,type] of Object.entries(fields[kind])){
    const value=input[key];
    if(value==null||value==='')continue;
    if(Array.isArray(type)){
      if(!type.includes(value))fail(422,'Invalid '+key+'.');
      data[key]=value;
    }else if(type==='number'||type==='percent')data[key]=amount(value,type==='percent'?100:1e9);
    else{
      const clean=string(value,type==='textarea'?4000:500);
      if(type==='date'&&!validDay(clean))fail(422,'Invalid date.');
      if(type==='datetime-local'&&(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)||!validDay(clean.slice(0,10))||!Number.isFinite(Date.parse(clean+'+03:00'))))fail(422,'Invalid date and time.');
      if(type==='email'&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean))fail(422,'Invalid email.');
      if(type==='url'&&!/^https:\/\/[^\s]+$/i.test(clean))fail(422,'Use an HTTPS URL.');
      data[key]=clean;
    }
  }
  const required={tickets:['prospect'],activities:['event'],tasks:['title','due','type'],intelligence:['category','title'],targets:['period','metric','amount'],reports:['period']}[kind]||[];
  if(required.some(key=>data[key]===undefined))fail(422,'Complete the required fields.');
  if(kind==='activities'&&data.event==='work_log'&&(!(data.hours>0)||data.hours>24))fail(422,'Enter working hours between 0 and 24.');
  if(kind==='companies'&&companyLocations(data).some(location=>location.length>150))fail(422,'Each location must be 150 characters or fewer.');
  if(kind==='companies'&&data.contract_start&&data.contract_end&&data.contract_end<data.contract_start)fail(422,'Invalid contract dates.');
  return data;
}
function normalizePhone(value){
  const phone=string(value,60,true).normalize('NFKC').replace(/[٠-٩۰-۹]/g,digit=>String(digit.charCodeAt(0)%16)).replace(/[+().\s-]/g,'');
  if(!/^\d{5,18}$/.test(phone))fail(422,'Enter a valid phone number.');
  return phone;
}
const companyLocations=data=>[...new Set((data.locations||'').split(/\r?\n/).map(value=>value.trim()).filter(Boolean))];
function duplicateKeys(data){
  const normalize=value=>value.normalize('NFKC').toLocaleLowerCase('en').replace(/\s+/g,' ').trim();
  const prospect='prospect:'+normalize(data.prospect);
  const phone=data.phone?.replace(/\D/g,'');
  return {prospect,contact:data.email?'email:'+normalize(data.email):phone?'phone:'+phone:prospect};
}
function dateSelection(params){
  const preset=params.get('period')||'daily';
  if(!['daily','yesterday','weekly','last_week','monthly','last_month','custom','all'].includes(preset))fail(422,'Invalid period.');
  const [from,to]=preset==='custom'?[params.get('from'),params.get('to')]:preset==='all'?['0001-01-01','9999-12-31']:salesRange(preset);
  if(!validDay(from)||!validDay(to)||from>to)fail(422,'Invalid date range.');
  return [from,to,preset];
}
async function readBody(request,maxBytes=32768){
  const reader=request.body?.getReader();
  if(!reader)fail(422,'Request body required.');
  const decoder=new TextDecoder();
  let raw='',size=0;
  for(;;){
    const {value,done}=await reader.read();
    if(done)break;
    size+=value.byteLength;
    if(size>maxBytes){await reader.cancel();fail(413,'Request is too large.');}
    raw+=decoder.decode(value,{stream:true});
  }
  try{
    const body=JSON.parse(raw+decoder.decode());
    if(!body||typeof body!=='object'||Array.isArray(body))throw new Error();
    return body;
  }catch{fail(422,'Invalid JSON body.');}
}

export async function salesHubRoute(request, env, url, authenticate, cors) {
  const headers={...cors(request.headers.get('Origin')||'*'), 'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
  const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...headers,...jsonType}});
  try{
    const db=env.trainer_kb;
    const stmt=(sql,...args)=>args.length?db.prepare(sql).bind(...args):db.prepare(sql);
    const all=async(sql,...args)=>(await stmt(sql,...args).all()).results;
    const auth=await authenticate(request,env);
    if(!auth?.payload.session_id)fail(401,'Sign in through eBook.');
    const now=new Date().toISOString();
    const member=await stmt(`SELECT m.*,t.id AS profile_id FROM sh_members m JOIN auth_sessions s ON s.user_id=m.user_id
      JOIN trainer_users t ON t.auth_user_id=m.user_id AND t.active=1
      WHERE m.user_id=? AND m.active=1 AND s.id=? AND s.expires_at>?`,auth.account.id,auth.payload.session_id,now).first();
    if(!member)fail(403,'Sales Hub access is required.');
    const admin=member.role==='admin', client=member.role==='client', actor=member.user_id;
    const dataEntry=member.role==='employee'&&member.data_entry===1;
    const [kind,id,sub,...extra]=url.pathname.slice(root.length).split('/').slice(1);
    if(extra.length)fail(404,'Page unavailable.');
    const method=request.method, p=url.searchParams;
    const companyScope=admin?'1=1':'c.active=1 AND EXISTS (SELECT 1 FROM sh_assignments a WHERE a.company_id=c.id AND a.user_id=?)';
    const scopeArgs=admin?[]:[actor];
    const companyId=p.get('company')||'';
    const employee=p.get('employee')||'';
    const stage=p.get('stage')||'';
    if(employee&&!admin)fail(403,'Employee filtering requires Sales Hub Admin.');
    if(stage&&!stages.includes(stage))fail(422,'Invalid sales status.');
    const companies=async()=>all(`SELECT c.* FROM sh_companies c WHERE ${companyScope} ORDER BY c.name`,...scopeArgs);
    async function company(value){
      const result=await stmt(`SELECT c.* FROM sh_companies c WHERE c.id=? AND ${companyScope}`,value,...scopeArgs).first();
      if(!result)fail(404,'Company unavailable.');
      return present(result);
    }
    async function assigned(user,value,role='employee'){
      if(!await stmt(`SELECT 1 FROM sh_assignments a JOIN sh_members m ON m.user_id=a.user_id
        JOIN auth_accounts u ON u.id=m.user_id WHERE a.user_id=? AND a.company_id=? AND m.role=? AND m.active=1 AND u.active=1`,user,value,role).first())fail(422,'Select an active employee assigned to this company.');
    }
    function audit(entity,entityId,company,why,previous,current){
      return stmt('INSERT INTO sh_audit(company_id,entity,entity_id,actor_id,at,reason,previous,current) VALUES (?,?,?,?,?,?,?,?)',
        company,entity,entityId,actor,now,why,previous?JSON.stringify(previous):null,current?JSON.stringify(current):null);
    }
    const condition=`JOIN sh_companies c ON c.id=r.company_id WHERE ${companyScope}
      AND (?='' OR r.company_id=?) AND (?='' OR (CASE WHEN r.kind='tickets' THEN r.credited_id ELSE r.owner_id END)=? )`;
    const scope=[...scopeArgs,companyId,companyId,employee,employee];
    async function dashboard(from,to,preset){
      const staffCondition=admin||client?'1=1':`(r.owner_id=? OR r.credited_id=? OR (r.kind='targets' AND r.owner_id=r.creator_id))`;
      const staffArgs=admin||client?[]:[actor,actor];
      const data=await all(`SELECT r.* FROM sh_records r ${condition} AND ${staffCondition}
        AND (r.kind='tickets' OR (r.day BETWEEN ? AND ? AND r.deleted=0))`,...scope,...staffArgs,from,to);
      const timeline=await all(`SELECT a.at,a.current FROM sh_audit a JOIN sh_records r ON r.id=a.entity_id AND a.entity='tickets'
        ${condition} AND ${staffCondition} AND a.at<? ORDER BY a.seq`,...scope,...staffArgs,
        to==='9999-12-31'?'9999-12-31T23:59:59Z':new Date(moveDay(to,1)+'T00:00:00+03:00').toISOString());
      const currencies=new Set((await companies()).filter(row=>!companyId||row.id===companyId).map(row=>row.currency));
      const rows=data.map(present);
      const snapshots=timeline.map(event=>({...JSON.parse(event.current),day:salesDay(new Date(event.at))}));
      const reportPeriod={yesterday:'daily',last_week:'weekly',last_month:'monthly'}[preset]||preset;
      const result=salesAnalytics(rows.filter(row=>row.kind!=='targets'||(preset==='all'||row.data.period===reportPeriod)),snapshots,from,to,currencies.size===1?[...currencies][0]:null,stage);
      if(!admin){
        delete result.employees;
        delete result.companies;
      }
      const lastByTicket=new Map(snapshots.map(snapshot=>[snapshot.id,snapshot]));
      const details=client?[]:rows.flatMap(row=>{
        if(!admin&&row.owner_id!==actor)return [];
        if(stage&&row.ticket_id&&lastByTicket.get(row.ticket_id)?.stage!==stage)return [];
        if(['intelligence','activities'].includes(row.kind))return [row];
        const snapshot=lastByTicket.get(row.id);
        return row.kind==='tickets'&&snapshot&&!snapshot.deleted&&(!stage||snapshot.stage===stage)?[snapshot]:[];
      });
      const notes=rows.filter(row=>row.kind==='reports'&&(preset==='custom'||row.data.period===reportPeriod)).map(row=>{
        if(!client)return row;
        const {summary,recommendations,action_plan,client_decisions,evaluation}=row.data;
        return {company_id:row.company_id,day:row.day,data:{summary,recommendations,action_plan,client_decisions,evaluation}};
      });
      return {...result,from,to,notes,details};
    }

    if(kind==='me'&&!id&&method==='GET'){
      const visible=await companies();
      const reminder=client?null:await stmt(`SELECT COUNT(*) AS total FROM sh_records r JOIN sh_companies c ON c.id=r.company_id
        WHERE ${companyScope} AND r.kind='tasks' AND r.deleted=0 AND r.owner_id=? AND json_extract(r.data,'$.status')='open'
        AND substr(json_extract(r.data,'$.due'),1,10)<=?`,...scopeArgs,actor,salesDay()).first();
      return json({member,reminders:reminder?.total||0,companies:visible.map(row=>admin?present(row):{id:row.id,name:row.name,currency:row.currency,logo:present(row).data.logo})});
    }
    if(companyId)await company(companyId);
    if(dataEntry&&kind!=='call-queue')fail(403,'This account is limited to entering call lists.');
    if(kind==='dashboard'&&!id&&method==='GET'){
      const [from,to,period]=dateSelection(p);
      if(period==='all')fail(422,'Choose a bounded dashboard period.');
      const result=await dashboard(from,to,period);
      const days=Math.round((Date.parse(to)-Date.parse(from))/86400000)+1;
      const compare=['monthly','last_month'].includes(period)?salesRange('last_month',from):[moveDay(from,-days),moveDay(from,-1)];
      const previous=await dashboard(...compare,period);
      return json({...result,previous:{from:previous.from,to:previous.to,totals:previous.totals}});
    }
    if(client)fail(403,'Client access is limited to dashboards and reports.');
    if(kind==='call-queue'){
      if(!id&&method==='GET'){
        const linked=await company(companyId);
        const page=Math.max(1,Math.min(10000,Number.parseInt(p.get('page'),10)||1));
        const query=string(p.get('q'),120).toLowerCase();
        const rows=await all(`SELECT * FROM sh_call_queue WHERE company_id=? AND deleted=0 AND ticket_id IS NULL
          AND (?='' OR instr(lower(phone||' '||prospect||' '||location),?)>0)
          ORDER BY added_at,id LIMIT 51 OFFSET ?`,linked.id,query,query,(page-1)*50);
        const {total}=await stmt('SELECT COUNT(*) AS total FROM sh_call_queue WHERE company_id=? AND deleted=0 AND ticket_id IS NULL',linked.id).first();
        return json({rows:rows.slice(0,50),more:rows.length>50,total,locations:companyLocations(linked.data)});
      }
      const body=await readBody(request,131072);
      const linked=await company(string(body.company_id,100,true));
      if(!linked.active)fail(422,'Select an active company.');
      if(!id&&method==='POST'){
        if(!admin&&!dataEntry)fail(403,'Only data entry and Sales Hub Admin can add queue numbers.');
        if(!Array.isArray(body.entries)||!body.entries.length||body.entries.length>500)fail(422,'Add between 1 and 500 numbers.');
        const locations=companyLocations(linked.data);
        const entries=body.entries.map((entry,index)=>{
          if(!entry||typeof entry!=='object'||Array.isArray(entry))fail(422,'Invalid queue entry.');
          const line=Number.isSafeInteger(entry.row)&&entry.row>=2?entry.row:index+1;
          const location=string(entry.location??body.location,150,true);
          const category=string(entry.category??body.category,50,true);
          if(!locations.includes(location)||!prospectCategories.includes(category))fail(422,`Row ${line}: select a location and category for this company.`);
          let phone;
          try{phone=normalizePhone(entry.phone);}
          catch(error){if(error.httpStatus)fail(error.httpStatus,`Row ${line}: ${error.message}`);throw error;}
          return {id:crypto.randomUUID(),phone,prospect:string(entry.name,180)||phone,location,category};
        });
        const result=await stmt(`INSERT OR IGNORE INTO sh_call_queue(id,company_id,phone,prospect,location,category,added_by,added_at)
          SELECT json_extract(value,'$.id'),?,json_extract(value,'$.phone'),json_extract(value,'$.prospect'),
            json_extract(value,'$.location'),json_extract(value,'$.category'),?,?
          FROM json_each(?) AS incoming WHERE NOT EXISTS (
            SELECT 1 FROM sh_records r WHERE r.company_id=? AND r.kind='tickets' AND r.deleted=0
            AND (r.duplicate_key='phone:'||json_extract(incoming.value,'$.phone') OR json_extract(r.data,'$.phone')=json_extract(incoming.value,'$.phone'))
          )`,linked.id,actor,now,JSON.stringify(entries),linked.id).run();
        return json({added:result.meta.changes,skipped:entries.length-result.meta.changes},201);
      }
      if(!id)fail(405,'Unsupported call queue operation.');
      const queued=await stmt('SELECT * FROM sh_call_queue WHERE id=? AND company_id=? AND deleted=0',id,linked.id).first();
      if(!queued)fail(404,'Queue number unavailable.');
      if(sub==='start'&&method==='POST'){
        if(dataEntry)fail(403,'This account is limited to entering call lists.');
        if(queued.ticket_id&&queued.taken_by!==actor)fail(409,'Another employee already took this number.');
        const ticketId=queued.ticket_id||crypto.randomUUID(), activityId=queued.activity_id||crypto.randomUUID(), day=salesDay();
        const ticketData={prospect:queued.prospect,phone:queued.phone,location:queued.location,industry:queued.category,channel:'Phone'};
        const keys=duplicateKeys(ticketData);
        if(!queued.ticket_id)await db.batch([
          stmt(`INSERT INTO sh_records(id,kind,company_id,creator_id,creator_name,credited_id,owner_id,day,stage,duplicate_key,duplicate_keys,
            data,created_at,updated_at,updated_by,reason)
            SELECT ?,'tickets',company_id,?,?,?,?,?,'New Lead',?,?,?,?,?,?,? FROM sh_call_queue
            WHERE id=? AND company_id=? AND deleted=0 AND ticket_id IS NULL`,ticketId,actor,member.name,actor,actor,day,
            keys[linked.data.duplicates||'contact']??null,JSON.stringify(keys),JSON.stringify(ticketData),now,now,actor,'Started from call queue',id,linked.id),
          stmt(`INSERT INTO sh_records(id,kind,company_id,creator_id,creator_name,credited_id,owner_id,ticket_id,day,data,created_at,updated_at,updated_by,reason)
            SELECT ?,'activities',company_id,?,?,?,?,id,?,'{"event":"call_pending"}',?,?,?,'Quick call started'
            FROM sh_records WHERE id=?`,activityId,actor,member.name,actor,actor,day,now,now,actor,ticketId),
          stmt(`UPDATE sh_call_queue SET ticket_id=?,activity_id=?,taken_by=?,taken_at=? WHERE id=? AND company_id=?
            AND ticket_id IS NULL AND EXISTS(SELECT 1 FROM sh_records WHERE id=?)`,ticketId,activityId,actor,now,id,linked.id,ticketId)
        ]);
        const ticket=await stmt('SELECT * FROM sh_records WHERE id=? AND deleted=0',ticketId).first();
        const activity=await stmt('SELECT * FROM sh_records WHERE id=? AND deleted=0',activityId).first();
        if(!ticket||!activity||(!admin&&ticket.owner_id!==actor))fail(409,'This number is no longer available.');
        return json({ticket:present(ticket),activity:present(activity)});
      }
      if(sub||!['PATCH','DELETE'].includes(method)||(!admin&&!dataEntry))fail(403,'You cannot change this queue number.');
      if(queued.ticket_id)fail(409,'This number has already been taken.');
      let updated;
      if(method==='DELETE')updated=await stmt('UPDATE sh_call_queue SET deleted=1 WHERE id=? AND ticket_id IS NULL AND deleted=0',id).run();
      else{
        const phone=normalizePhone(body.phone), location=string(body.location,150,true), category=string(body.category,50,true);
        if(!companyLocations(linked.data).includes(location)||!prospectCategories.includes(category))fail(422,'Choose a company location and business category.');
        updated=await stmt(`UPDATE sh_call_queue SET phone=?,prospect=?,location=?,category=?
          WHERE id=? AND ticket_id IS NULL AND deleted=0`,phone,string(body.name,180)||phone,location,category,id).run();
      }
      if(!updated.meta.changes)fail(409,'This number is no longer available.');
      return json({ok:true});
    }
    if(kind==='queue-performance'&&!id&&method==='GET'){
      if(!admin)fail(403,'Sales Hub Admin access is required.');
      const [from,to]=dateSelection(p);
      const rows=await all(`SELECT q.id,q.phone,q.prospect,q.location,q.category,q.taken_at,q.taken_by,
        q.company_id,t.id AS ticket_id,t.stage,t.value,c.currency,a.data AS activity_data
        FROM sh_call_queue q JOIN sh_companies c ON c.id=q.company_id
        LEFT JOIN sh_records t ON t.id=q.ticket_id AND t.deleted=0
        LEFT JOIN sh_records a ON a.id=q.activity_id AND a.deleted=0
        WHERE q.taken_by IS NOT NULL AND date(q.taken_at,'+3 hours') BETWEEN ? AND ?
          AND (?='' OR q.company_id=?) AND (?='' OR q.taken_by=?)
        ORDER BY q.taken_at DESC LIMIT 501`,from,to,companyId,companyId,employee,employee);
      const totals=await all(`SELECT q.taken_by,q.company_id,c.currency,COUNT(*) AS taken,
        SUM(CASE WHEN t.stage='Closed Won' THEN 1 ELSE 0 END) AS won,
        SUM(CASE WHEN t.stage='Closed Won' THEN t.value ELSE 0 END) AS won_value
        FROM sh_call_queue q JOIN sh_companies c ON c.id=q.company_id
        LEFT JOIN sh_records t ON t.id=q.ticket_id AND t.deleted=0
        WHERE q.taken_by IS NOT NULL AND date(q.taken_at,'+3 hours') BETWEEN ? AND ?
          AND (?='' OR q.company_id=?) AND (?='' OR q.taken_by=?)
        GROUP BY q.taken_by,q.company_id,c.currency ORDER BY won DESC,taken DESC`,from,to,companyId,companyId,employee,employee);
      const work=await dashboard(from,to,p.get('period')||'daily');
      const activity=await all(`SELECT r.id,r.company_id,r.owner_id,r.ticket_id,r.day,r.created_at,r.data,p.data AS ticket_data
        FROM sh_records r LEFT JOIN sh_records p ON p.id=r.ticket_id AND p.company_id=r.company_id
        WHERE r.kind='activities' AND r.deleted=0 AND r.day BETWEEN ? AND ?
        AND (?='' OR r.company_id=?) AND (?='' OR r.owner_id=?)
        ORDER BY r.day DESC,r.created_at DESC LIMIT 501`,from,to,companyId,companyId,employee,employee);
      return json({totals,rows:rows.slice(0,500).map(({activity_data,...row})=>({...row,outcome:activity_data?JSON.parse(activity_data).event:null})),
        employees:work.employees,currency:work.currency,
        activity:activity.slice(0,500).map(({ticket_data,...row})=>({...present(row),prospect:ticket_data?JSON.parse(ticket_data).prospect:''})),
        more:rows.length>500,more_activity:activity.length>500});

    }
    if(kind==='call-ticket'&&!id&&method==='POST'){
      const body=await readBody(request);
      const linkedCompany=await company(string(body.company_id,100,true));
      const phone=normalizePhone(body.phone);
      const replacements=[['+',''],[' ',''],['-',''],['(',''],[')',''],['.',''],
        ...Array.from('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹',(digit,index)=>[digit,String(index%10)])];
      const phoneField=replacements.reduce((expression)=>`replace(${expression},?,?)`,"json_extract(data,'$.phone')");
      const owner=admin?'':' AND owner_id=?';
      const existing=await stmt(`SELECT * FROM sh_records WHERE company_id=? AND kind='tickets' AND deleted=0
        AND ${phoneField}=?${owner} ORDER BY updated_at DESC LIMIT 1`,linkedCompany.id,...replacements.flat(),phone,...(admin?[]:[actor])).first();
      return json({ticket:existing?present(existing):null,phone});
    }
    if(kind==='pipeline'&&!id&&method==='GET'){
      const search=string(p.get('q'),150);
      const phase=p.get('phase');
      if(phase&&!Object.hasOwn(salesPhases,phase))fail(422,'Invalid pipeline phase.');
      const visibility=admin?'1=1':'r.owner_id=?';
      const qualified=`${condition} AND ${visibility} AND r.kind='tickets' AND r.deleted=0
        AND (?='' OR instr(lower(r.data||' '||r.id),lower(?))>0)`;
      const args=[...scope,...(admin?[]:[actor]),search,search];
      const stats=await all(`SELECT r.stage,c.currency,COUNT(*) AS count,SUM(r.value) AS value FROM sh_records r ${qualified}
        GROUP BY r.stage,c.currency`,...args);
      const phaseForStage=Object.keys(salesPhases).find(key=>salesPhases[key].includes(stage));
      const active=phaseForStage||phase||Object.keys(salesPhases).find(key=>stats.some(row=>salesPhases[key].includes(row.stage)))||'outreach';
      const visibleStages=stage?[stage]:salesPhases[active];
      const page=Math.max(1,Math.min(10000,Number.parseInt(p.get('page'),10)||1));
      const rows=await all(`SELECT r.*,c.currency FROM sh_records r ${qualified}
        AND r.stage IN (${visibleStages.map(()=>'?').join(',')}) ORDER BY r.updated_at DESC,r.id LIMIT 51 OFFSET ?`,
        ...args,...visibleStages,(page-1)*50);
      return json({phase:active,stages:visibleStages,stats,rows:rows.slice(0,50).map(present),more:rows.length>50,page});
    }
    if(['companies','members','assignments','audit','export','targets','reports'].includes(kind)&&!admin)fail(403,'Sales Hub Admin access is required.');
    if(kind==='audit'&&!id&&method==='GET'){
      const before=Math.min(Number(p.get('before'))||Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER);
      return json(await all("SELECT * FROM sh_audit WHERE seq<? AND (?='' OR company_id=?) ORDER BY seq DESC LIMIT 100",before,companyId,companyId));
    }
    if(kind==='export'&&!id&&method==='POST'){
      const body=await readBody(request);
      const why=string(body.reason,500,true);
      const [from,to,period]=dateSelection(p);
      const types=body.types??['tickets','activities','dashboard','pipeline','tasks','intelligence','targets','reports'];
      if(!Array.isArray(types)||!types.length||types.some(type=>!['tickets','activities','dashboard','pipeline','tasks','intelligence','targets','reports'].includes(type)))fail(422,'Invalid export selection.');
      const rows=await all(`SELECT r.* FROM sh_records r ${condition} AND r.day BETWEEN ? AND ?
        AND (?='' OR r.stage=? OR r.kind<>'tickets') ORDER BY r.day DESC,r.id LIMIT 10001`,...scope,from,to,stage,stage);
      if(rows.length>10000)fail(422,'Narrow the export to 10,000 records or fewer.');
      const groups={};
      for(const type of types.filter(key=>!['dashboard','pipeline'].includes(key))){
        groups[type]=rows.filter(row=>row.kind===type).map(row=>{
          const {data,...record}=present(row);
          delete record.duplicate_key;
          delete record.duplicate_keys;
          return {...record,...data};
        });
      }
      if(types.includes('dashboard')||types.includes('pipeline')){
        const result=await dashboard(from,to,period);
        if(types.includes('dashboard'))groups.KPIs=Object.entries(result.totals).map(([metric,actual])=>({metric,actual,target:result.targets[metric],achievement:result.achievement[metric],currency:result.currency}));
        if(types.includes('pipeline'))groups.Pipeline=Object.entries(result.pipeline).map(([stage,summary])=>({stage,...summary,currency:result.currency}));
      }
      if(!['csv','xlsx','pdf'].includes(body.format))fail(422,'Invalid export format.');
      const file=makeSalesExport(body.format,groups,{from,to,company:companyId?(await company(companyId)).name:'All companies'});
      await audit('export',crypto.randomUUID(),companyId||null,why,null,{from,to,types,stage,employee,format:body.format}).run();
      return new Response(file.data,{headers:{...headers,'Content-Type':file.type,'Content-Disposition':`attachment; filename="sales-hub.${body.format}"`}});
    }
    if(kind==='companies'&&!sub){
      if(method==='GET'&&!id)return json((await companies()).map(present));
      if(!['POST','PATCH','DELETE'].includes(method)||(method==='POST')===Boolean(id))fail(405,'Unsupported company operation.');
      const body=await readBody(request), why=string(body.reason,500,true);
      const old=id?await company(id):null;
      const data=method==='DELETE'?old.data:payload('companies',body.data);
      const name=method==='DELETE'?old.name:string(body.name,180,true);
      const currency=method==='DELETE'?old.currency:string(body.currency||'JOD',3,true).toUpperCase();
      if(!/^[A-Z]{3}$/.test(currency))fail(422,'Enter a three-letter currency code.');
      const active=method==='DELETE'?0:body.active==null?(old?.active??1):body.active===false?0:1;
      const key=id||crypto.randomUUID();
      if(old&&old.currency!==currency&&await stmt('SELECT 1 FROM sh_records WHERE company_id=? LIMIT 1',key).first())fail(409,'Currency cannot change after company records are created.');
      const duplicateChanges=[];
      if(old&&(old.data.duplicates||'contact')!==(data.duplicates||'contact')){
        duplicateChanges.push(
          stmt("UPDATE sh_records SET duplicate_key=NULL WHERE company_id=? AND kind='tickets' AND deleted=0",key),
          stmt(`UPDATE sh_records SET duplicate_key=json_extract(duplicate_keys,?)
            WHERE company_id=? AND kind='tickets' AND deleted=0`,'$.'+(data.duplicates||'contact'),key)
        );
      }
      await db.batch([
        stmt(`INSERT INTO sh_companies(id,name,currency,active,data) VALUES(?,?,?,?,?)
          ON CONFLICT(id) DO UPDATE SET name=excluded.name,currency=excluded.currency,active=excluded.active,data=excluded.data`,key,name,currency,active,JSON.stringify(data)),
        ...duplicateChanges,
        audit(kind,key,key,why,old,{id:key,name,currency,active,data})
      ]);
      return json({id:key});
    }
    if(kind==='members'&&!sub){
      if(!id&&method==='GET')return json(await all(`SELECT m.*,u.email,
        (SELECT json_group_array(a.company_id) FROM sh_assignments a WHERE a.user_id=m.user_id) AS assignments
        FROM sh_members m JOIN auth_accounts u ON u.id=m.user_id ORDER BY m.name`));
      if(!['POST','PATCH','DELETE'].includes(method)||(method==='POST')===Boolean(id))fail(405,'Unsupported member operation.');
      const body=await readBody(request), why=string(body.reason,500,true);
      const user=id?await stmt('SELECT id,email FROM auth_accounts WHERE id=?',id).first():
        await stmt('SELECT u.id,u.email FROM auth_accounts u JOIN trainer_users t ON t.auth_user_id=u.id AND t.active=1 WHERE u.email=? AND u.active=1',string(body.email,240,true).toLowerCase()).first();
      if(!user)fail(404,'An existing active eBook account is required.');
      const old=await stmt('SELECT * FROM sh_members WHERE user_id=?',user.id).first();
      if(id&&!old)fail(404,'Member unavailable.');
      if(!id&&old)fail(409,'Member already exists.');
      const role=method==='DELETE'?old.role:body.role;
      const name=method==='DELETE'?old.name:string(body.name,180,true);
      const active=method==='DELETE'?0:body.active==null?(old?.active??1):body.active===false?0:1;
      if(!roles.includes(role))fail(422,'Invalid Sales Hub role.');
      if(user.id===actor&&(role!=='admin'||!active))fail(409,'Another admin must change your access.');
      const data_entry=role==='employee'?(method==='DELETE'||body.data_entry==null?(old?.data_entry||0):Number(body.data_entry===true)):0;
      const assignmentChanges=[];
      let assignedCompany=null, previousCompanies=[];
      if(role==='client'&&method!=='DELETE'){
        const profile=await stmt('SELECT role FROM trainer_users WHERE auth_user_id=? AND active=1',user.id).first();
        if(profile?.role!=='agent')fail(422,'Create a dedicated Agent account in eBook for this client.');
        previousCompanies=(await all('SELECT company_id FROM sh_assignments WHERE user_id=?',user.id)).map(row=>row.company_id);
        assignedCompany=string(body.client_company_id??(previousCompanies.length===1?previousCompanies[0]:''),100,true);
        const selected=await company(assignedCompany);
        if(!selected.active)fail(422,'Choose an active company for this client.');
        assignmentChanges.push(stmt('DELETE FROM sh_assignments WHERE user_id=?',user.id));
      }
      await db.batch([
        ...assignmentChanges,
        stmt(`INSERT INTO sh_members(user_id,name,role,active,data_entry) VALUES(?,?,?,?,?)
          ON CONFLICT(user_id) DO UPDATE SET name=excluded.name,role=excluded.role,active=excluded.active,data_entry=excluded.data_entry`,user.id,name,role,active,data_entry),
        ...(assignedCompany?[stmt('INSERT INTO sh_assignments(user_id,company_id) VALUES(?,?)',user.id,assignedCompany)]:[]),
        audit(kind,user.id,assignedCompany,why,old?{...old,...(assignedCompany?{company_ids:previousCompanies}:{})}:null,
          {user_id:user.id,name,role,active,data_entry,...(assignedCompany?{company_id:assignedCompany}:{})})
      ]);
      return json({id:user.id});
    }
    if(kind==='assignments'&&id&&!sub&&method==='PATCH'){
      const body=await readBody(request), why=string(body.reason,500,true);
      const person=await stmt('SELECT * FROM sh_members WHERE user_id=?',id).first();
      if(person?.role!=='employee'||!person.active)fail(422,'Select an active Sales Hub employee.');
      if(!Array.isArray(body.company_ids))fail(422,'Select companies for this employee.');
      const selected=[...new Set(body.company_ids.map(value=>string(value,100,true)))].sort();
      const before=(await all('SELECT company_id FROM sh_assignments WHERE user_id=? ORDER BY company_id',id)).map(row=>row.company_id);
      const selectedJson=JSON.stringify(selected);
      const available=await all(`SELECT id FROM sh_companies WHERE id IN (SELECT value FROM json_each(?))
        AND (active=1 OR id IN (SELECT company_id FROM sh_assignments WHERE user_id=?))`,selectedJson,id);
      if(available.length!==selected.length)fail(422,'Choose active companies for new assignments.');
      if(JSON.stringify(before)!==selectedJson)await db.batch([
        stmt('DELETE FROM sh_assignments WHERE user_id=? AND company_id NOT IN (SELECT value FROM json_each(?))',id,selectedJson),
        stmt('INSERT OR IGNORE INTO sh_assignments(user_id,company_id) SELECT ?,value FROM json_each(?)',id,selectedJson),
        audit(kind,id,null,why,{company_ids:before},{company_ids:selected})
      ]);
      return json({company_ids:selected});
    }
    if(kind==='assignments'&&id&&sub&&['POST','DELETE'].includes(method)){
      const body=await readBody(request),why=string(body.reason,500,true);
      await company(sub);
      const person=await stmt('SELECT * FROM sh_members WHERE user_id=?',id).first();
      if(!person||method==='POST'&&(!person.active||person.role==='admin'))fail(422,'Select an active employee or client.');
      const old=await stmt('SELECT * FROM sh_assignments WHERE user_id=? AND company_id=?',id,sub).first();
      const assignment={user_id:id,company_id:sub};
      if(method==='POST'&&person.role==='client'&&await stmt('SELECT 1 FROM sh_assignments WHERE user_id=? AND company_id<>?',id,sub).first())fail(409,'A client account can access one company.');
      await db.batch([
        stmt(method==='POST'?'INSERT OR IGNORE INTO sh_assignments(user_id,company_id) VALUES(?,?)':'DELETE FROM sh_assignments WHERE user_id=? AND company_id=?',id,sub),
        audit(kind,id,sub,why,old,method==='POST'?assignment:null)
      ]);
      return json({ok:true});
    }
    if(!Object.hasOwn(fields,kind)||kind==='companies')fail(404,'Page unavailable.');
    if(method==='GET'&&!id){
      const page=Math.max(1,Math.min(10000,Number.parseInt(p.get('page'),10)||1));
      const search=string(p.get('q'),150).toLowerCase();
      const dueFrom=p.get('due_from'),dueTo=p.get('due_to');
      if((dueFrom||dueTo)&&(kind!=='tasks'||!validDay(dueFrom)||!validDay(dueTo)||dueFrom>dueTo))fail(422,'Invalid task calendar dates.');
      const [from,to]=p.has('period')?dateSelection(p):['0001-01-01','9999-12-31'];
      const ownerFilter=admin?'1=1':'r.owner_id=?';
      const rows=await all(`SELECT r.* FROM sh_records r ${condition} AND ${ownerFilter} AND r.kind=? AND r.deleted=0
        AND r.day BETWEEN ? AND ? AND (?='' OR r.stage=?) AND (?='' OR instr(lower(r.data||' '||r.id),?)>0)
        AND (? IS NULL OR substr(json_extract(r.data,'$.due'),1,10) BETWEEN ? AND ?)
        ORDER BY r.created_at DESC,r.id LIMIT 51 OFFSET ?`,...scope,...(admin?[]:[actor]),kind,from,to,stage,stage,search,search,dueFrom,dueFrom,dueTo,(page-1)*50);
      return json({rows:rows.slice(0,50).map(present),more:rows.length>50,page});
    }
    let old=null;
    if(id){
      const row=await stmt(`SELECT r.* FROM sh_records r ${condition} AND r.kind=? AND r.id=? AND r.deleted=0`,...scope,kind,id).first();
      if(!row||(!admin&&row.owner_id!==actor))fail(404,'Record unavailable.');
      old=present(row);
    }
    if(method==='GET'&&old&&(!sub||sub==='timeline'&&kind==='tickets')){
      if(!sub)return json(old);
      const history=await all(`SELECT entity,entity_id,actor_id,at,reason,previous,current FROM sh_audit
        WHERE entity_id=? OR entity_id IN (SELECT id FROM sh_records WHERE ticket_id=?) ORDER BY seq DESC LIMIT 200`,id,id);
      return json(history.map(entry=>{
        const before=entry.previous?JSON.parse(entry.previous):null, after=entry.current?JSON.parse(entry.current):null;
        if(admin)return {...entry,previous:before,current:after};
        return {entity:entry.entity,at:entry.at,previous:before?.stage,current:after?.stage,activity:after?.data?.event};
      }));
    }
    if(sub||!['POST','PATCH','DELETE'].includes(method)||(method==='POST')===Boolean(old))fail(405,'Unsupported record operation.');
    if(method==='DELETE'&&!admin&&old.creator_id!==actor)fail(403,'You can only delete your own records.');
    const input=await readBody(request);
    const body=method==='DELETE'?{revision:input.revision,reason:input.reason}:input;
    const why=admin?string(body.reason,500,true):method==='DELETE'?'Employee soft deletion':old?'Employee update':'Employee creation';
    const linkedCompany=await company(old?.company_id||string(body.company_id,100,true));
    const data=method==='DELETE'?old.data:payload(kind,{...old?.data,...body.data});
    if(kind==='tasks')data.status??='open';
    const day=(admin?body.day:null)||old?.day||body.day||salesDay();
    if(!validDay(day))fail(422,'Invalid record date.');
    const status=kind==='tickets'?(body.stage??old?.stage??stages[0]):'';
    if(kind==='tickets'&&!stages.includes(status))fail(422,'Invalid stage.');
    if(['Closed Won','Closed Lost'].includes(status)&&!data.outcome_reason)fail(422,'Record a reason for the deal outcome.');
    const value=kind==='tickets'?amount(body.value??old?.value):0;
    let owner=old?.owner_id||actor, credited=old?.credited_id||actor;
    if(!admin&&['owner_id','credited_id','creator_id','creator_name','updated_by'].some(key=>Object.hasOwn(body,key)))fail(403,'Ticket attribution is assigned by the server.');
    if(admin&&body.owner_id&&body.owner_id!==owner){
      await assigned(body.owner_id,linkedCompany.id);
      owner=body.owner_id;
    }
    if(admin&&kind==='tickets'&&body.credited_id&&body.credited_id!==credited){
      if(!await stmt('SELECT 1 FROM sh_members WHERE user_id=?',body.credited_id).first())fail(422,'Select an existing Sales Hub member.');
      credited=body.credited_id;
    }else if(!old&&kind==='tickets')credited=owner;
    const key=old?.id||crypto.randomUUID();
    const ticket=old?.ticket_id??(!old&&['activities','tasks','intelligence'].includes(kind)?body.ticket_id:null);
    if(ticket&&!old){
      const parent=await stmt("SELECT owner_id FROM sh_records WHERE id=? AND company_id=? AND kind='tickets' AND deleted=0",string(ticket,100,true),linkedCompany.id).first();
      if(!parent||!admin&&parent.owner_id!==actor)fail(404,'Linked ticket unavailable.');
    }
    const keys=kind==='tickets'?duplicateKeys(data):null;
    const duplicateKey=keys?.[linkedCompany.data.duplicates||'contact']??null;
    if(!old){
      await stmt(`INSERT INTO sh_records(id,kind,company_id,creator_id,creator_name,credited_id,owner_id,ticket_id,day,stage,value,
        duplicate_key,duplicate_keys,data,created_at,updated_at,updated_by,reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
        key,kind,linkedCompany.id,actor,member.name,credited,owner,ticket||null,day,status,value,duplicateKey,keys?JSON.stringify(keys):null,JSON.stringify(data),now,now,actor,why).run();
    }else{
      if(Number(body.revision)!==old.revision)fail(409,'Record changed. Reload before saving.');
      const changed=await stmt(`UPDATE sh_records SET credited_id=?,owner_id=?,stage=?,value=?,duplicate_key=?,duplicate_keys=?,data=?,
        updated_at=?,updated_by=?,reason=?,deleted=?,revision=revision+1 WHERE id=? AND revision=?`,
        credited,owner,status,value,duplicateKey,keys?JSON.stringify(keys):null,JSON.stringify(data),now,actor,why,method==='DELETE'?1:0,key,old.revision).run();
      if(!changed.meta.changes)fail(409,'Record changed. Reload before saving.');
    }
    return json({id:key,revision:old?old.revision+1:1,created_at:old?.created_at||now},old?200:201);
  }catch(error){
    if(error.httpStatus)return json({message:error.message},error.httpStatus);
    if(error.message.includes('Sales Hub write access changed'))return json({message:'Sales Hub write access changed. Reload and try again.'},403);
    if(error.message.includes('Client accounts are scoped'))return json({message:'A client account can access one company.'},409);
    if(/UNIQUE constraint failed: sh_call_queue/.test(error.message))return json({message:'This phone number is already in this company’s call list.'},409);
    if(/UNIQUE constraint failed: sh_records.company_id, sh_records.duplicate_key/.test(error.message))return json({message:'A matching lead already exists for this company.'},409);
    console.error('Sales Hub request failed',error.name);
    return json({message:'Sales Hub is temporarily unavailable.'},500);
  }
}
