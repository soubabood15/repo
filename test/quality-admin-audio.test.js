import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../assets/js/quality-admin-audio.js',import.meta.url),'utf8');
function setup(token='admin-token',linked=true){
 const requests=[],released=[];let plays=0;const status={},audio={pause(){},removeAttribute(){},load(){},async play(){plays++}},holder={hidden:true,querySelector:key=>key==='audio'?audio:status},card={dataset:{qualityCall:'evaluation'},querySelector:()=>holder},button={closest:()=>card,disabled:false};
 const url=class extends URL{static createObjectURL(){return 'blob:test'}static revokeObjectURL(value){released.push(value)}};
 const ctx=vm.createContext({window:{addEventListener(){}},URL:url,URLSearchParams,AbortController,qualityCallsCache:[{id:'evaluation',source_call_id:linked?'verified-call':null}],authDb:{auth:{getSession:async()=>({data:{session:token?{access_token:token}:null}})}},SUPABASE_URL:'https://receiver.example',bindQualityRecordingPlayer:()=>()=>{},qualityRecordingBlob:async()=>new Blob(['fixture']),fetch:async(target,options)=>{requests.push({target,options});return {ok:true,json:async()=>({id:'capability',token:'secret'}),body:{}}}});
 vm.runInContext(source,ctx);return {ctx,button,requests,released,audio,status,plays:()=>plays};
}
test('admin lazily plays the server-linked evaluation, replays without a request and releases audio',async()=>{
 const t=setup();assert.equal(t.requests.length,0);await t.ctx.playAdminQualityRecording(t.button);assert.equal(t.requests.length,2);
 assert.deepEqual(JSON.parse(t.requests[0].options.body),{evaluation_id:'evaluation',segment:0});assert.equal(t.requests[0].options.headers.Authorization,'Bearer admin-token');assert.equal(t.plays(),1);
 await t.ctx.playAdminQualityRecording(t.button);assert.equal(t.requests.length,2);assert.equal(t.plays(),2);t.ctx.stopAdminQualityRecordings();assert.deepEqual(t.released,['blob:test']);
});
test('unlinked calls and expired admin sessions never request recording audio',async()=>{
 const unlinked=setup('token',false);await unlinked.ctx.playAdminQualityRecording(unlinked.button);assert.equal(unlinked.requests.length,0);
 const expired=setup(null);await expired.ctx.playAdminQualityRecording(expired.button);assert.equal(expired.requests.length,0);assert.match(expired.status.textContent,/Sign in/);
});
