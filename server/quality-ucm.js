import {loadUcmMappings} from './ucm-mapping.js';
import {qualityCallCache,requestQualityCalls} from './quality-ucm-jobs.js';
import {ammanDateKey} from './ucm-core.js';
// Quality sees only call metadata for the employee/day of the selected evaluation.
export function createQualityUcmHandler({authenticate,json}){
  return async function(request,env){
    const origin=request.headers.get('Origin')||'*',headers={'Cache-Control':'no-store'};
    const reply=(body,status=200)=>json(body,status,headers,origin);
    const user=await authenticate(request,env);
    if(!user)return reply({message:'Valid login required'},401);
    if(!['admin','trainer','quality'].includes(String(user.role).trim().toLowerCase()))return reply({message:'Quality access required'},403);
    let body;try{body=await request.json()}catch{return reply({message:'Invalid request'},400)}
    if(!body||typeof body.evaluation_id!=='string'||!['list','link','preview'].includes(body.action))return reply({message:'Invalid request'},400);
    const db=env.trainer_kb,evaluation=await db.prepare('SELECT id,agent_username,call_date,created_at,source_type FROM quality_calls WHERE id=?').bind(body.evaluation_id).first();
    if(!evaluation)return reply({message:'Evaluation not found'},404);
    const day=String(evaluation.call_date||evaluation.created_at||'').slice(0,10);
    if(!evaluation.agent_username||!/^\d{4}-\d{2}-\d{2}$/.test(day))return reply({message:'Select an employee and date first'},400);
    const start=new Date(`${day}T00:00:00+03:00`),end=new Date(start.getTime()+86400000);
    if(!Number.isFinite(start.getTime()))return reply({message:'Invalid call date'},400);
    if(day>ammanDateKey()||Date.now()-start.getTime()>2*366*86400000)return reply({message:'Choose today or a date in the last two years'},400);
    let extensions=[],cached=null;
    if(env.trainer_kb_files){
      const people=await loadUcmMappings(db);extensions=people.mappings.filter(row=>row.username===evaluation.agent_username).map(row=>row.extension);
      cached=await qualityCallCache(env,evaluation.agent_username,day);
      if(cached)cached=cached.filter(call=>extensions.includes(call.agent_extension));
    }
    const extensionFilter=extensions.length?` OR ((username IS NULL OR username='') AND agent_extension IN (${extensions.map(()=>'?').join(',')}))`:'';
    const scope=[evaluation.agent_username,...extensions,start.toISOString(),end.toISOString()];
    const fields='external_id,session_id,agent_extension,queue_name,started_at,answered_at,ended_at,talk_seconds,wait_seconds';
    let filter=`(username=?${extensionFilter}) AND started_at>=? AND started_at<? AND answered=1`;
    if(body.action==='list'){
      const offset=Number(body.offset||0);if(!Number.isSafeInteger(offset)||offset<0||offset>10000)return reply({message:'Invalid page'},400);
      if(cached)return reply({calls:cached.slice(offset,offset+50),has_more:cached.length>offset+50});
      const result=await db.prepare(`SELECT ${fields} FROM ucm_cdr WHERE ${filter} ORDER BY started_at DESC,external_id LIMIT 51 OFFSET ?`).bind(...scope,offset).all();
      const rows=result.results||[];
      if(!rows.length&&env.trainer_kb_files){
        if(!extensions.length)return reply({message:'No UCM extension is linked to this employee. Add the correct extension in Admin UCM mapping.'},409);
        const job=await requestQualityCalls(env,evaluation.agent_username,day,extensions);
        return reply({...job,message:job.status==='busy'?'Another UCM request is loading. Try again shortly.':'Requesting calls directly from UCM. Waiting for the company connector.'},job.code||202);
      }
      return reply({calls:rows.slice(0,50),has_more:rows.length>50});
    }
    if(evaluation.source_type!=='manual_reference')return reply({message:'Only manual evaluations can be linked here'},403);
    if(typeof body.source_call_id!=='string'||!body.source_call_id||body.source_call_id.length>1000)return reply({message:'Select a call'},400);
    const call=cached?.find(row=>row.external_id===body.source_call_id)||await db.prepare(`SELECT ${fields} FROM ucm_cdr WHERE ${filter} AND external_id=?`).bind(...scope,body.source_call_id).first();
    if(!call)return reply({message:'Call does not match this employee and date'},400);
    if(body.action==='preview')return reply({call});
    await db.prepare('UPDATE quality_calls SET source_call_id=?,agent_extension=?,queue_name=?,call_started_at=?,answered_at=?,ended_at=?,talk_seconds=?,wait_seconds=?,updated_at=? WHERE id=? AND agent_username=? AND source_type=? AND coalesce(call_date,substr(created_at,1,10))=?').bind(call.external_id,call.agent_extension,call.queue_name,call.started_at,call.answered_at,call.ended_at,call.talk_seconds,call.wait_seconds,new Date().toISOString(),evaluation.id,evaluation.agent_username,'manual_reference',day).run();
    return reply({linked:true,call});
  };
}
