import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import fs from 'node:fs';
import {QualityAudioRelay} from '../server/quality-audio-relay.js';
import {createQualityAudioHandler} from '../server/quality-audio.js';
import {recordingFiles,resolveRecording,wavStream} from '../connector/ucm-audio-bridge.mjs';
const call={id:'["session","leg"]',extension:'116',start:'2026-10-22T05:00:00.000Z',end:'2026-10-22T05:01:00.000Z'};
function relay(){const sent=[],socket={readyState:1,send:v=>sent.push(JSON.parse(v))};const ctx={getWebSockets:()=>[socket]};Object.defineProperty(ctx,'storage',{get(){throw Error('Audio must not use persistent storage')}});return {relay:new QualityAudioRelay(ctx),sent,socket}}
async function create(r){const response=await r.fetch(new Request('https://audio/create',{method:'POST',headers:{Origin:'https://quality.example'},body:JSON.stringify({call})}));assert.equal(response.status,200);const token=await response.json();return {token,query:'?'+new URLSearchParams(token)}}
test('audio is piped to listener and no persistent storage API is used',async()=>{
 const {relay:r,sent}=relay(),{token,query}=await create(r);
 const playback=await r.fetch(new Request('https://audio/listen'+query,{headers:{Origin:'https://quality.example'}}));assert.equal(playback.status,200);assert.match(playback.headers.get('Cache-Control'),/no-store/);
 assert.equal((await r.fetch(new Request('https://audio/listen'+query))).status,409);
 const wav=Buffer.from('RIFF1234WAVEaudio-data');const uploadQuery='?'+new URLSearchParams({id:token.id,token:sent[0].uploadToken});
 const upload=r.fetch(new Request('https://audio/upload'+uploadQuery,{method:'POST',body:wav}));
 assert.deepEqual(Buffer.from(await playback.arrayBuffer()),wav);assert.equal((await upload).status,200);assert.equal(r.jobs.get(token.id).stream,undefined);assert.equal(r.jobs.get(token.id).state,'complete');
});
test('audio tokens are scoped to a stream and reject wrong origins, expiry and wrong uploads',async()=>{
 const {relay:r}=relay(),{token,query}=await create(r);
 assert.equal((await r.fetch(new Request('https://audio/listen?id='+token.id+'&token=wrong'))).status,403);
 assert.equal((await r.fetch(new Request('https://audio/listen'+query,{headers:{Origin:'https://other.example'}}))).status,403);
 assert.equal((await r.fetch(new Request('https://audio/upload'+query,{method:'POST',body:'bad'}))).status,403);
 r.jobs.get(token.id).expires=Date.now()-1;assert.equal((await r.fetch(new Request('https://audio/listen'+query))).status,410);
});
test('stopping playback aborts pending stream and tells connector to stop',async()=>{
 const {relay:r,sent}=relay(),{query}=await create(r);
 const playback=await r.fetch(new Request('https://audio/listen'+query));const reading=playback.arrayBuffer().catch(()=>null);
 assert.equal((await r.fetch(new Request('https://audio/cancel'+query,{method:'POST'}))).status,200);await reading;assert.equal(sent.at(-1).type,'cancel');assert.equal(r.jobs.size,0);
});
test('only quality roles can create streams and call metadata comes from server evaluation',async()=>{
 let created;
 const handler=createQualityAudioHandler({authenticate:async request=>({role:request.headers.get('role')}),json:(body,status)=>new Response(JSON.stringify(body),{status})});
 const stub={fetch:async request=>{created=await request.json();return new Response('{}')}};
 const env={QUALITY_AUDIO:{idFromName:()=>1,get:()=>stub},trainer_kb:{prepare:()=>({bind:()=>({first:async()=>({source_call_id:call.id,agent_extension:call.extension,call_started_at:call.start,ended_at:call.end})})})}};
 for(const role of ['agent','quality']){const request=new Request('https://receiver/functions/v1/quality-audio',{method:'POST',headers:{role},body:JSON.stringify({evaluation_id:'evaluation',filename:'arbitrary.wav'})});const result=await handler(request,env,new URL(request.url));assert.equal(result.status,role==='agent'?403:200)}
 assert.deepEqual(created.call,call);assert.equal(created.filename,undefined);
});
test('recording paths are limited to safe UCM WAV files',()=>{
 assert.deepEqual(recordingFiles('2026-10/auto.wav,queue/2026-10/queue.wav'),[{filedir:'monitor',filename:'2026-10/auto.wav'},{filedir:'queue',filename:'2026-10/queue.wav'}]);
 for(const file of ['../secret.wav','/etc/password.wav','month/../../secret.wav','encrypted.venc','https://evil/file.wav'])assert.throws(()=>recordingFiles(file));
});
test('connector verifies actual CDR identity, extension and timestamp before recording access',async()=>{
 const raw={session:'session',uniqueid:'leg',start:'2026-10-22 08:00:00',end:'2026-10-22 08:01:00',dstchannel_ext:'116',disposition:'ANSWERED',billsec:60,recordfiles:'2026-10/auto.wav'},client={cdrPage:async()=>[raw]};
 assert.equal((await resolveRecording(client,call)).filename,'2026-10/auto.wav');
 await assert.rejects(resolveRecording(client,{...call,extension:'117'}),/CALL_NOT_FOUND/);
 await assert.rejects(resolveRecording(client,{...call,id:'wrong'}),/CALL_NOT_FOUND/);
 await assert.rejects(resolveRecording(client,call,1),/RECORDING_NOT_FOUND/);
});
test('recording transport accepts WAV bytes and rejects JSON errors instead of playing them',async()=>{
 const data=Buffer.from('RIFF1234WAVEpayload');const result=await wavStream(Readable.from([data.subarray(0,4),data.subarray(4)]));const parts=[];for await(const part of result)parts.push(part);assert.deepEqual(Buffer.concat(parts),data);
 await assert.rejects(wavStream(Readable.from([Buffer.from('{"status":-6}')])) ,/RECORDING_API_ERROR/);
});
test('production audio implementation has no recording writes to disk, D1, R2 or DO storage',()=>{
 for(const path of ['../server/quality-audio-relay.js','../connector/ucm-audio-bridge.mjs','../connector/ucm-recording-stream.mjs']){const source=fs.readFileSync(new URL(path,import.meta.url),'utf8');assert.doesNotMatch(source,/writeFile|createWriteStream|\.storage\.|\.put\(|INSERT INTO|UPDATE /)}
});

test('recording lookup renews expired API session and supports legacy session identifiers',async()=>{
 let expired=true,logins=0;
 const raw={session:'session',uniqueid:'leg',start:'2026-10-22 08:00:00',end:'2026-10-22 08:01:00',dstchannel_ext:'116',disposition:'ANSWERED',billsec:60,recordfiles:'2026-10/auto.wav'};
 const client={cookie:'expired',login:async()=>{logins++},cdrPage:async()=>{if(expired){expired=false;throw Error('UCM CDR API rejected (-6)')}return [raw]}};
 assert.equal((await resolveRecording(client,{...call,id:'session'})).filename,'2026-10/auto.wav');assert.equal(logins,1);
});

for(const rejectedBody of ['unknown response','{"status":-25}'])test('playback retries the verified basename after '+rejectedBody,async()=>{
 const {EventEmitter}=await import('node:events');
 const {startAudioBridge}=await import('../connector/ucm-audio-bridge.mjs');
 let socket,finish;const complete=new Promise(resolve=>finish=resolve),requests=[],events=[];
 class Socket extends EventEmitter{constructor(){super();this.readyState=1;socket=this}send(value){events.push(JSON.parse(value));if(events.at(-1).type==='error')finish()}close(){} }
 const data=Buffer.from('RIFF1234WAVEpayload');let uploaded;
 const raw={session:'session',uniqueid:'leg',start:'2026-10-22 08:00:00',end:'2026-10-22 08:01:00',dstchannel_ext:'116',disposition:'ANSWERED',billsec:60,recordfiles:'2026-10/auto.wav'};
 const bridge=startAudioBridge({CLOUDFLARE_QUEUE_ENDPOINT:'https://receiver.example',UCM_API_BASE_URL:'https://ucm.example',UCM_INGEST_USERNAME:'test',UCM_INGEST_PASSWORD:'test'},{Socket,client:{cookie:'test',cdrPage:async()=>[raw]},log:()=>{},openStream:async(_config,_client,file)=>{requests.push(file);return Readable.from([file.filename.includes('/')?Buffer.from(rejectedBody):data])},fetcher:async(_url,options)=>{const parts=[];for await(const part of options.body)parts.push(part);uploaded=Buffer.concat(parts);finish();return new Response('')}});
 try{socket.emit('message',JSON.stringify({type:'audio',id:'job',uploadToken:'token',call,segment:0}));await Promise.race([complete,new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('timeout')),2000);t.unref()})]);assert.deepEqual(requests.map(file=>file.filename),['2026-10/auto.wav','auto.wav']);assert.equal(requests[1].filedir,'monitor');assert.deepEqual(uploaded,data);assert.equal(events.some(event=>event.type==='error'),false)}finally{bridge.stop()}
});

test('preview audio creates a stream only for a call scoped to the evaluation without linking',async()=>{
 let creates=0;const queries=[];
 const handler=createQualityAudioHandler({authenticate:async()=>({role:'quality'}),json:(body,status=200)=>new Response(JSON.stringify(body),{status})});
 const env={QUALITY_AUDIO:{idFromName:()=>1,get:()=>({fetch:async request=>{creates++;const body=await request.json();assert.equal(body.call.id,'verified');return new Response('{}')}})},trainer_kb:{prepare(sql){queries.push(sql);return {bind(...values){this.values=values;return this},first:async function(){if(sql.includes('quality_calls'))return {id:'evaluation',agent_username:'agent',call_date:'2026-10-22',source_type:'manual_reference'};return this.values.at(-1)==='verified'?{external_id:'verified',agent_extension:'116',started_at:call.start,ended_at:call.end}:null}}}}};
 for(const id of ['other','verified']){const request=new Request('https://receiver/functions/v1/quality-audio',{method:'POST',body:JSON.stringify({evaluation_id:'evaluation',source_call_id:id})});assert.equal((await handler(request,env,new URL(request.url))).status,id==='verified'?200:400)}
 assert.equal(creates,1);assert.equal(queries.some(sql=>sql.startsWith('UPDATE')),false);
});

test('fresh recording lookup uses only the verified call account ID, ignoring stale filenames',async()=>{
 const raw={session:'session',uniqueid:'leg',AcctId:'account',start:'2026-10-22 08:00:00',end:'2026-10-22 08:01:00',dstchannel_ext:'116',disposition:'ANSWERED',billsec:60,recordfiles:'stale.wav'};
 let requested;const client={cdrPage:async()=>[raw],authenticatedApi:async request=>{requested=request;return {status:0,response:{recordfiles:'actual.wav'}}}};
 const file=await resolveRecording(client,{...call,id:'session'},0,{fresh:true});assert.equal(file.filename,'actual.wav');assert.deepEqual(requested,{action:'getRecordInfosByCall',id:'account'});
});
