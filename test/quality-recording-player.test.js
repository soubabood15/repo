import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../assets/js/quality-recording-player.js',import.meta.url),'utf8');
const helpers=source;
const context=()=>{const ctx=vm.createContext({Blob,formatAudioTime:value=>Math.floor(value/60)+':'+String(Math.floor(value%60)).padStart(2,'0')});vm.runInContext(helpers,ctx);return ctx};
test('completed recording becomes an in-memory WAV blob without losing chunks',async()=>{
 const ctx=context(),response=new Response(new ReadableStream({start(c){c.enqueue(new Uint8Array([1,2]));c.enqueue(new Uint8Array([3,4]));c.close()}}));
 const blob=await ctx.qualityRecordingBlob(response);assert.equal(blob.type,'audio/wav');assert.deepEqual([...new Uint8Array(await blob.arrayBuffer())],[1,2,3,4]);
 await assert.rejects(ctx.qualityRecordingBlob(new Response('')),/empty/);
});
test('player starts at zero, advances with elapsed time, seeks and changes speed',()=>{
 const ctx=context(),nodes=Object.fromEntries(['toggle','seek','clock','speed'].map(key=>['[data-ucm-'+key+']',{}]));
 const audio={duration:Infinity,currentTime:0,paused:true},card={querySelector:key=>nodes[key]};ctx.bindQualityRecordingPlayer(card,audio);
 assert.equal(nodes['[data-ucm-seek]'].value,0);assert.equal(nodes['[data-ucm-seek]'].disabled,true);
 audio.duration=120;audio.ondurationchange();assert.equal(nodes['[data-ucm-clock]'].textContent,'0:00 / 2:00');assert.equal(nodes['[data-ucm-seek]'].value,0);
 audio.currentTime=30;audio.ontimeupdate();assert.equal(nodes['[data-ucm-seek]'].value,250);assert.equal(nodes['[data-ucm-clock]'].textContent,'0:30 / 2:00');
 nodes['[data-ucm-seek]'].value=500;nodes['[data-ucm-seek]'].oninput();assert.equal(audio.currentTime,60);
 nodes['[data-ucm-speed]'].value='1.5';nodes['[data-ucm-speed]'].onchange();assert.equal(audio.playbackRate,1.5);
});
