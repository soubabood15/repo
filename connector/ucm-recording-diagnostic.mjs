import fs from 'node:fs';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createInterface} from 'node:readline/promises';

// Only fixed format labels and numeric metadata leave this process, never body bytes.
export function describeRecordingPrefix(bytes){
 const text=bytes.toString('utf8').replace(/^\uFEFF/,'').trimStart();
 if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WAVE')return {format:'WAV'};
 if(bytes[0]===0x1f&&bytes[1]===0x8b)return {format:'GZIP'};
 if(bytes[0]===0x50&&bytes[1]===0x4b)return {format:'ZIP'};
 if(bytes.toString('ascii',257,262)==='ustar')return {format:'TAR'};
 if(/^[\[{]/.test(text)){const status=text.match(/"status"\s*:\s*(-?\d{1,4})(?=\s*[,}])/);return {format:'JSON',...(status?{apiStatus:Number(status[1])}:{})}}
 if(/^<!doctype|^<html/i.test(text))return {format:'HTML'};
 if(/^<\?xml|^<\w/.test(text))return {format:'XML'};
 if(!bytes.length)return {format:'EMPTY'};
 return {format:'OTHER'};
}

async function main(){
 const [project,environmentFile]=process.argv.slice(2),config={};
 for(const line of fs.readFileSync(environmentFile,'utf8').split(/\r?\n/)){const clean=line.trim();if(!clean||clean.startsWith('#'))continue;const at=clean.indexOf('=');if(at>0)config[clean.slice(0,at).trim()]=clean.slice(at+1).trim()}
 const load=name=>import(pathToFileURL(path.join(project,'connector',name)).href);
 const [{UcmClient,createNodeTransport},{recordingFiles,openRecordingStream}]=await Promise.all([load('ucm-api.mjs'),load('ucm-audio-bridge.mjs')]);
 const prompt=createInterface({input:process.stdin,output:process.stdout});let filename;try{filename=await prompt.question('Paste the WAV filename from UCM Recordings: ')}finally{prompt.close()}
 const file=recordingFiles(filename.trim());if(file.length!==1)throw Error('INVALID_FILENAME');
 const api=config.UCM_API_BASE_URL||new URL(config.UCM_WS_URL).origin.replace('wss:','https:');
 const client=new UcmClient({apiBaseUrl:api,username:config.UCM_API_USERNAME,password:config.UCM_API_PASSWORD,transport:createNodeTransport({caFile:config.UCM_CA_FILE,pinEndpoint:api,fingerprint:config.UCM_TLS_FINGERPRINT_SHA256})});
 await client.login();
 const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),30000);
 try{
  const response=await openRecordingStream(config,client,file[0],abort.signal),parts=[];let size=0;
  try{for await(const chunk of response){const part=chunk.subarray(0,Math.max(0,512-size));parts.push(part);size+=part.length;if(size>=512)break}}finally{response.destroy()}
  const allowedTypes=['audio/wav','audio/x-wav','audio/wave','application/octet-stream','application/json','text/html','text/plain','text/csv','application/zip','application/gzip','application/x-tar'];
  const mime=String(response.headers['content-type']||'').split(';')[0].trim().toLowerCase();
  console.log('NEWTEL_AUDIO_DIAGNOSTIC '+JSON.stringify({httpStatus:response.statusCode,contentType:allowedTypes.includes(mime)?mime:'other-or-missing',...describeRecordingPrefix(Buffer.concat(parts))}));
 }finally{clearTimeout(timer);abort.abort()}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(path.resolve(process.argv[1])).href)main().catch(()=>{console.error('NEWTEL_AUDIO_DIAGNOSTIC failed. No credentials or response body were printed.');process.exitCode=1});
