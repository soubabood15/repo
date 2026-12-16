import {createQualityUcmHandler} from './quality-ucm.js';
export function createQualityAudioHandler({authenticate,json}){
 return async(request,env,url)=>{
  const origin=request.headers.get('Origin')||'*',reply=(message,status)=>json({message},status,{'Cache-Control':'no-store'},origin);
  if(!env.QUALITY_AUDIO)return reply('Audio relay is not configured',503);
  const stub=env.QUALITY_AUDIO.get(env.QUALITY_AUDIO.idFromName('quality-audio-v1'));
  const path=url.pathname.replace('/functions/v1/quality-audio','');
  if(path){
   const methods={'/stream':'GET','/status':'GET','/cancel':'POST','/upload':'POST'};
   if(methods[path]!==request.method)return reply('Method not allowed',405);
   return stub.fetch(new Request('https://audio'+(path==='/stream'?'/listen':path)+url.search,{method:request.method,headers:request.headers,body:request.method==='POST'?request.body:undefined,duplex:'half'}));
  }
  if(request.method!=='POST')return reply('Method not allowed',405);
  const profile=await authenticate(request,env);if(!profile)return reply('Valid login required',401);
  if(!['admin','quality','trainer'].includes(String(profile.role).toLowerCase()))return reply('Quality access required',403);
  let input;try{input=await request.json()}catch{return reply('Invalid request',400)}
  if(typeof input.evaluation_id!=='string'||!Number.isInteger(input.segment??0)||(input.segment??0)<0||(input.segment??0)>49)return reply('Invalid playback request',400);
  let row;
  if(input.source_call_id){
   const lookup=createQualityUcmHandler({authenticate:async()=>profile,json:(body,status=200)=>new Response(JSON.stringify(body),{status})});
   const result=await lookup(new Request(request.url,{method:'POST',headers:request.headers,body:JSON.stringify({action:'preview',evaluation_id:input.evaluation_id,source_call_id:input.source_call_id})}),env);
   if(!result.ok)return reply('Call does not match this employee and date',400);
   const {call}=await result.json();row={source_call_id:call.external_id,agent_extension:call.agent_extension,call_started_at:call.started_at,ended_at:call.ended_at};
  }else row=await env.trainer_kb.prepare('SELECT source_call_id,agent_extension,call_started_at,ended_at FROM quality_calls WHERE id=?').bind(input.evaluation_id).first();
  if(!row?.source_call_id||!/^\d{2,10}$/.test(row.agent_extension||'')||!Number.isFinite(Date.parse(row.call_started_at))||!Number.isFinite(Date.parse(row.ended_at)))return reply('Link this evaluation to a UCM call first',400);
  return stub.fetch(new Request('https://audio/create',{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify({call:{id:row.source_call_id,extension:row.agent_extension,start:row.call_started_at,end:row.ended_at},segment:input.segment||0})}));
 };
}
