import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../assets/js/quality-ucm.js',import.meta.url),'utf8');
test('project labels come from queue or recording metadata, not the evaluation project',()=>{
 const ctx=vm.createContext({});vm.runInContext(source.slice(source.indexOf('function qualityUcmProjectLabel('),source.indexOf('async function openQualityUcm(')),ctx);
 for(const [call,expected] of [[{queue_name:'s',call_name:'2026-10/q6500-test.wav'},'ICON7'],[{call_name:'auto-123-unavailable-6510.wav'},'Water Park'],[{queue_name:'HIMMA_MER_Arabic'},'Himma'],[{queue_name:'s',project_id:'icon7'},'Project unavailable']])assert.equal(ctx.qualityUcmProjectLabel(call),expected);
});
test('opening picker loads only metadata and leaves preview and selection as separate actions',async()=>{
 let previews=0,links=0,requests=0;const listen={},select={},choice={querySelector:()=>listen};
 const nodes={qualityUcmDialog:{open:false,showModal(){this.open=true}},qualityUcmTitle:{},qualityUcmList:{querySelectorAll:selector=>selector==='[data-preview-id]'?[choice]:[select]},qualityUcmStatus:{},qualityUcmNext:{},qualityUcmPrevious:{}};
 const ctx=vm.createContext({rows:[{id:'evaluation',agent_name:'Agent'}],qualityUcmBusy:false,qualityUcmRequest:0,qualityUcmPollStarted:0,stopQualityRecordings:()=>{},$:id=>nodes[id],qualityDayLabel:()=>'',qualityCallDate:()=>'',qualityExactTime:()=>'',formatAudioTime:()=>'',esc:String,qualityUcmProjectLabel:()=>'',qualityUcmListPage:async()=>{requests++;return {calls:[{external_id:'call',session_id:'session'}]}},playQualityRecording:()=>previews++,linkQualityUcm:()=>links++});
 vm.runInContext(source.slice(source.indexOf('async function openQualityUcm('),source.indexOf('async function linkQualityUcm(')),ctx);
 await ctx.openQualityUcm({dataset:{id:'evaluation'}});assert.equal(requests,1);assert.equal(previews,0);assert.equal(links,0);assert.match(nodes.qualityUcmList.innerHTML,/preload="none"/);listen.onclick();assert.equal(previews,1);assert.equal(links,0);select.onclick();assert.equal(links,1);
});
