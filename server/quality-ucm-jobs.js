import {reserveDayRequest,finishDayRequest,busyDayRequest} from './ucm-request-lock.js';
const prefix='ucm/quality-calls/v1/',ttl=15*60000;
const key=(username,day)=>prefix+encodeURIComponent(username)+'/'+day+'.json';
async function read(bucket,username,day){const object=await bucket.get(key(username,day));if(!object)return null;const value=await object.json();if(value.expires_at>Date.now())return value;await bucket.delete(key(username,day));return null}
export async function refreshQualityCalls(env,username,day){const job=await read(env.trainer_kb_files,username,day);if(job?.status==='complete')await env.trainer_kb_files.delete(key(username,day))}
export async function qualityCallCache(env,username,day){const job=await read(env.trainer_kb_files,username,day);return job?.status==='complete'?job.calls:null}
export async function requestQualityCalls(env,username,day,extensions){
 const bucket=env.trainer_kb_files,existing=await read(bucket,username,day);
 if(existing?.status==='complete')return {status:'complete',calls:existing.calls};
 if(existing&&['pending','running'].includes(existing.status))return {status:existing.status};
 const request_id='quality-'+crypto.randomUUID(),job={request_id,kind:'quality',username,day,extensions,status:'pending',expires_at:Date.now()+ttl};
 if(!await reserveDayRequest(env.trainer_kb,{request_id,owner:username,day}))return {...busyDayRequest,status:'busy'};
 try{await bucket.put(key(username,day),JSON.stringify(job))}catch(error){await finishDayRequest(env.trainer_kb,request_id);throw error}
 return {status:'pending'};
}
export async function claimQualityCalls(env,slot){
 const job=await read(env.trainer_kb_files,slot.owner,slot.day);
 if(!job||job.request_id!==slot.request_id||job.status!=='pending'){await finishDayRequest(env.trainer_kb,slot.request_id);return null}
 job.status='running';await env.trainer_kb_files.put(key(job.username,job.day),JSON.stringify(job));
 return {kind:'quality',request_id:job.request_id,day:job.day,username:job.username,extensions:job.extensions};
}
export async function completeQualityCalls(env,input){
 if(typeof input.username!=='string'||input.username.length>100)return {message:'Invalid employee',code:400};
 const job=await read(env.trainer_kb_files,input.username,input.day);
 if(!job||job.request_id!==input.request_id)return {message:'Quality request expired',code:409};
 if(job.status==='complete')return {ok:true,duplicate:true};
 if(job.status!=='running')return {message:'Claim quality request first',code:409};
 if(input.action==='failed'){job.status='failed';job.expires_at=Date.now()+60000}
 else if(input.action==='complete'){
  if(!Array.isArray(input.calls)||input.calls.length>5000)return {message:'Invalid quality calls',code:400};
  const fields=['external_id','session_id','agent_extension','queue_name','call_name','started_at','answered_at','ended_at','talk_seconds','wait_seconds'];
  const seen=new Set(),calls=[];
  for(const row of input.calls){
   const started=Date.parse(row.started_at),date=Number.isFinite(started)?new Date(started+10800000).toISOString().slice(0,10):'';
   if(row.call_name!=null&&(typeof row.call_name!=='string'||row.call_name.length>300||/[\x00-\x1f]/.test(row.call_name)))return {message:'Invalid call name',code:400};
   if(date!==job.day||!job.extensions.includes(row.agent_extension)||typeof row.external_id!=='string'||!row.external_id||row.external_id.length>1000||typeof row.session_id!=='string'||row.session_id.length>1000||row.queue_name!=null&&(typeof row.queue_name!=='string'||row.queue_name.length>100)||!Number.isFinite(Date.parse(row.ended_at))||!Number.isFinite(row.talk_seconds)||row.talk_seconds<0||!Number.isFinite(row.wait_seconds)||row.wait_seconds<0)return {message:'Quality call outside requested scope',code:400};
   if(seen.has(row.external_id))continue;seen.add(row.external_id);calls.push(Object.fromEntries(fields.map(field=>[field,row[field]??null])));
  }
  job.calls=calls.sort((a,b)=>b.started_at.localeCompare(a.started_at));job.status='complete';job.expires_at=Date.now()+ttl;
 }else return {message:'Invalid quality action',code:400};
 await env.trainer_kb_files.put(key(job.username,job.day),JSON.stringify(job));await finishDayRequest(env.trainer_kb,job.request_id);return {ok:true};
}

export async function cleanupQualityCalls(bucket){
 if(!bucket)return;let cursor;
 do{const page=await bucket.list({prefix,limit:1000,...(cursor?{cursor}:{})});for(const object of page.objects){const item=await bucket.get(object.key);if(item&&(await item.json()).expires_at<=Date.now())await bucket.delete(object.key)}cursor=page.truncated?page.cursor:null}while(cursor);
}
