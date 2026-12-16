// Live audio only: no D1, R2, Durable Object storage or recording buffers.
const headers=origin=>({'Access-Control-Allow-Origin':origin||'*','Cache-Control':'private, no-store, max-age=0','Pragma':'no-cache','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
const token=()=>crypto.randomUUID()+crypto.randomUUID();
export class QualityAudioRelay{
 constructor(ctx){this.ctx=ctx;this.jobs=new Map()}
 connector(){return this.ctx.getWebSockets('connector').find(ws=>ws.readyState===1)}
 reply(body,status=200,origin='*'){return new Response(JSON.stringify(body),{status,headers:{...headers(origin),'Content-Type':'application/json'}})}
 prune(){for(const [id,job] of this.jobs)if(job.expires<Date.now()){job.abort?.abort();this.jobs.delete(id)}}
 async fetch(request){
  this.prune();const url=new URL(request.url),origin=request.headers.get('Origin')||'*';
  if(url.pathname==='/connect'){
   if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return this.reply({message:'WebSocket required'},426);
   const pair=new WebSocketPair(),[client,server]=Object.values(pair);
   for(const old of this.ctx.getWebSockets('connector'))old.close(1000,'Connector reconnected');
   this.ctx.acceptWebSocket(server,['connector']);return new Response(null,{status:101,webSocket:client});
  }
  if(url.pathname==='/create'){
   if(!this.connector())return this.reply({message:'Audio connector is offline. Install and run the audio update on the company computer.'},503,origin);
   if([...this.jobs.values()].filter(j=>!['complete','error'].includes(j.state)).length>=3)return this.reply({message:'Audio relay is busy. Stop another recording and retry.'},429,origin);
   const input=await request.json(),id=crypto.randomUUID(),job={...input,id,token:token(),uploadToken:token(),state:'ready',expires:Date.now()+120000,origin};this.jobs.set(id,job);
   return this.reply({id,token:job.token},200,origin);
  }
  const id=url.searchParams.get('id'),job=this.jobs.get(id),provided=url.searchParams.get('token');
  if(!job)return this.reply({message:'Playback request expired. Press play again.'},410,origin);
  const uploading=url.pathname==='/upload';
  if(provided!==(uploading?job.uploadToken:job.token))return this.reply({message:'Invalid playback token'},403,origin);
  if(!uploading&&origin!=='*'&&origin!==job.origin)return this.reply({message:'Playback origin mismatch'},403,origin);
  if(url.pathname==='/status')return this.reply({state:job.state,segments:job.segments||1,error:job.error||null},200,job.origin);
  if(url.pathname==='/cancel'){
   this.cancel(job,'Playback stopped');this.jobs.delete(id);return this.reply({ok:true},200,job.origin);
  }
  if(url.pathname==='/listen'){
   if(job.state!=='ready')return this.reply({message:'Playback URL already used. Press play again.'},409,job.origin);
   const ws=this.connector();if(!ws)return this.reply({message:'Audio connector is offline'},503,job.origin);
   const stream=new TransformStream(),abort=new AbortController();Object.assign(job,{state:'waiting',stream,abort,expires:Date.now()+90*60000});
   job.timeout=setTimeout(()=>this.cancel(job,'UCM did not return the recording in time'),45000);
   ws.send(JSON.stringify({type:'audio',id,uploadToken:job.uploadToken,call:job.call,segment:job.segment||0}));
   return new Response(stream.readable,{headers:{...headers(job.origin),'Content-Type':'audio/wav','Accept-Ranges':'none'}});
  }
  if(uploading){
   if(job.state!=='waiting'||!request.body)return this.reply({message:'Playback is not waiting for audio'},409);
   clearTimeout(job.timeout);job.state='streaming';job.uploadToken=null;
   let bytes=0;const limit=new TransformStream({transform(chunk,controller){bytes+=chunk.byteLength;if(bytes>128*1024*1024)throw Error('Audio exceeds playback size limit');controller.enqueue(chunk)}});
   try{await request.body.pipeThrough(limit).pipeTo(job.stream.writable,{signal:job.abort.signal});job.state='complete';delete job.stream;job.expires=Date.now()+60000;return this.reply({ok:true})}
   catch{this.cancel(job,'Audio stream interrupted');return this.reply({message:'Audio stream interrupted'},499)}
  }
  return this.reply({message:'Not found'},404,origin);
 }
 cancel(job,message){clearTimeout(job.timeout);job.state='error';job.error=message;job.expires=Date.now()+60000;job.abort?.abort();if(job.stream){job.stream.writable.abort().catch(()=>{});delete job.stream}this.connector()?.send(JSON.stringify({type:'cancel',id:job.id}))}
 webSocketMessage(ws,data){
  if(typeof data!=='string'||data.length>4096)return;
  let input;try{input=JSON.parse(data)}catch{return}
  const job=this.jobs.get(input.id);if(!job||ws!==this.connector())return;
  if(input.type==='metadata'&&Number.isInteger(input.segments)&&input.segments>0&&input.segments<=50)job.segments=input.segments;
  if(input.type==='error')this.cancel(job,['RECORDING_NOT_FOUND','CALL_NOT_FOUND','RECORDING_FORMAT_UNSUPPORTED','RECORDING_API_DENIED','RECORDING_API_ERROR','RECORDING_API_RESPONSE','RECORDING_ENCRYPTED','RECORDING_ARCHIVE_INVALID'].includes(input.code)?input.code+(input.code==='RECORDING_API_ERROR'&&Number.isInteger(input.apiStatus)&&input.apiStatus>=-1000&&input.apiStatus<=1000?' (status '+input.apiStatus+')':''):'UCM_RECORDING_FAILED');
 }
 webSocketClose(){for(const job of this.jobs.values())if(['waiting','streaming'].includes(job.state))this.cancel(job,'Audio connector disconnected')}
 webSocketError(){this.webSocketClose()}
}
