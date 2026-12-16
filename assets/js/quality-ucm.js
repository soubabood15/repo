function qualityCdrUrl(){try{const url=new URL(localStorage.getItem('quality-ucm-cdr-url')||'');return url.protocol==='https:'&&!url.username&&!url.password?url.href:''}catch{return ''}}
function openQualityCdr(){const url=qualityCdrUrl();if(url){window.open(url,'_blank','noopener,noreferrer');return}$('qualityCdrUrl').value='';$('qualityCdrError').textContent='';$('qualityCdrSettings').showModal()}

let qualityUcmPollStarted=0;
let qualityUcmEvaluation=null,qualityUcmOffset=0,qualityUcmBusy=false,qualityUcmRequest=0;
function qualityUcmMarkup(row){
  const linked=Boolean(row.source_call_id);
  return `<div class="quality-ucm">${linked?'<button type="button" class="quality-listen" data-ucm-listen>▶ Play recording</button><div data-ucm-audio-holder hidden><small data-ucm-audio-status role="status"></small><audio data-ucm-stream preload="none" hidden></audio><div class="quality-audio-player"><button type="button" data-ucm-toggle aria-label="Play or pause recording" disabled>▶</button><span data-ucm-clock>0:00 / 0:00</span><input type="range" data-ucm-seek min="0" max="1000" value="0" aria-label="Recording position" disabled><select data-ucm-speed aria-label="Playback speed"><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></div><label data-recording-label hidden>Recording <select data-recording-segment></select></label></div>':''}<div class="quality-ucm-actions">${row.source_type==='manual_reference'?`<button type="button" data-ucm-link>${linked?'Change UCM call':'Link UCM call'}</button>`:''}<button type="button" data-ucm-open>Open UCM CDR ↗</button></div>${linked?`<small>Extension ${esc(row.agent_extension||'—')} · ${esc(qualityExactTime(row.call_started_at))} · ${esc(formatAudioTime(Number(row.talk_seconds||0)))}</small><button type="button" data-ucm-copy>Copy call details</button>`:'<small>Choose the actual call from this employee’s saved UCM records.</small>'}</div>`;
}
async function qualityUcmAuthToken(){
  const {data}=await db.auth.getSession();
  const token=data.session?.access_token;
  if(!token)throw new Error('Sign in through eBook again.');
  return token;
}
async function qualityUcmApi(body){
  const token=await qualityUcmAuthToken();
  const response=await fetch(`${SUPABASE_URL}/functions/v1/quality-ucm-calls`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();if(!response.ok&&result.status!=='busy')throw new Error(result.message||'Could not load UCM calls.');return result;
}
const qualityUcmWarmQueue=new Map();
const qualityUcmPages=new Map();
const qualityUcmPageRequests=new Map();
let qualityUcmWarming=false;
function qualityUcmPageKey(row,offset){
  return JSON.stringify([row.agent_username,qualityCallDate(row),offset]);
}
function qualityUcmListPage(row,offset=0){
  const key=qualityUcmPageKey(row,offset),cached=qualityUcmPages.get(key);
  if(cached?.expires>Date.now())return Promise.resolve(cached.result);
  if(qualityUcmPageRequests.has(key))return qualityUcmPageRequests.get(key);
  const pending=qualityUcmApi({action:'list',evaluation_id:row.id,offset}).then(result=>{
    if(Array.isArray(result.calls)){
      qualityUcmPages.delete(key);
      qualityUcmPages.set(key,{result,expires:Date.now()+5*60*1000});
      if(qualityUcmPages.size>60)qualityUcmPages.delete(qualityUcmPages.keys().next().value);
    }
    return result;
  }).finally(()=>qualityUcmPageRequests.delete(key));
  qualityUcmPageRequests.set(key,pending);
  return pending;
}
function queueQualityUcmCalls(calls){
  if(accessDb)return;
  for(const call of calls){
    if(call.status!=='pending'||call.source_call_id||call.source_type!=='manual_reference'||!call.agent_username)continue;
    const key=qualityUcmPageKey(call,0);
    if(!(qualityUcmPages.get(key)?.expires>Date.now()))qualityUcmWarmQueue.set(key,call);
  }
  void warmQualityUcmCalls();
}
async function warmQualityUcmCalls(){
  if(qualityUcmWarming||document.hidden||$('qualityUcmDialog').open)return;
  qualityUcmWarming=true;
  try{
    // The connector processes one request at a time. Give an open chooser priority.
    for(const [key,row] of qualityUcmWarmQueue){
      if(document.hidden||$('qualityUcmDialog').open)break;
      try{
        const deadline=Date.now()+120000;
        let result=await qualityUcmListPage(row);
        while(!Array.isArray(result.calls)&&Date.now()<deadline&&!document.hidden&&!$('qualityUcmDialog').open){
          await new Promise(resolve=>setTimeout(resolve,5000));
          if(document.hidden||$('qualityUcmDialog').open)break;
          result=await qualityUcmListPage(row);
        }
        if(!Array.isArray(result.calls))break;
        qualityUcmWarmQueue.delete(key);
      }catch{
        // A missing employee mapping must not stop preparation for other employees.
        qualityUcmWarmQueue.delete(key);
      }
    }
  }finally{qualityUcmWarming=false}
}
function qualityUcmProjectLabel(call){
 const text=String(call.queue_name||'')+' '+String(call.call_name||'');
 const named=/icon\s*7/i.test(text)?'ICON7':/himma|sos.driver/i.test(text)?'Himma':/saraya|water.?park|\bsaw\b/i.test(text)?'Water Park':null;
 if(named)return named;
 const number=String(call.call_name||'').match(/(?:^|\/)q(65\d{2})-/i)?.[1]||String(call.call_name||'').match(/-(65\d{2})\.wav(?:$|[,@])/i)?.[1]||String(call.queue_name||'').match(/\b(65\d{2})\b/)?.[1];
 return ({6500:'ICON7',6503:'ICON7',6504:'Himma',6505:'Himma',6508:'Himma',6511:'Himma',6512:'Himma',6513:'Himma',6510:'Water Park',6501:'IbnSina',6502:'Ejarjar',6509:'NEWTEL'})[number]||'Project unavailable';
}
async function openQualityUcm(card,offset=0){
  stopQualityRecordings();
  if(qualityUcmBusy)return;
  const row=rows.find(row=>String(row.id)===card.dataset.id);if(!row)return;
  qualityUcmEvaluation=row;qualityUcmOffset=offset;const request=++qualityUcmRequest,dialog=$('qualityUcmDialog');
  $('qualityUcmTitle').textContent=`${row.agent_name||row.agent_username} · ${qualityDayLabel(qualityCallDate(row))}`;
  $('qualityUcmList').textContent='Loading UCM calls...';$('qualityUcmStatus').textContent='';$('qualityUcmNext').disabled=true;$('qualityUcmPrevious').disabled=true;
  if(!dialog.open)dialog.showModal();
  try{
    const result=await qualityUcmListPage(row,offset);
    if(request!==qualityUcmRequest||!dialog.open)return;
    if(['pending','running','busy'].includes(result.status)){
      const state={
        busy:'The connector is finishing another request. This window will retry automatically.',
        pending:'Request queued. Waiting for the company connector to pick it up.',
        running:'The connector is reading calls from UCM…'
      };
      $('qualityUcmList').textContent=state[result.status];
      qualityUcmPollStarted||=Date.now();
      if(Date.now()-qualityUcmPollStarted<120000){
        setTimeout(()=>{if(dialog.open&&request===qualityUcmRequest)openQualityUcm(card,offset)},5000);
      }else{
        $('qualityUcmList').textContent='The connector has not returned these calls yet.';
        const retry=document.createElement('button');
        retry.type='button';
        retry.textContent='Retry';
        retry.onclick=()=>{qualityUcmPollStarted=0;openQualityUcm(card,offset)};
        $('qualityUcmStatus').replaceChildren(retry);
      }
      return;
    }
    qualityUcmPollStarted=0;
    $('qualityUcmList').innerHTML=result.calls.length?result.calls.map(call=>`<div class="quality-ucm-choice" data-preview-id="${esc(call.external_id)}"><strong>${esc(qualityExactTime(call.started_at))} <span class="call-project">${esc(qualityUcmProjectLabel(call))}</span></strong><span>Extension ${esc(call.agent_extension||'—')} · ${esc(formatAudioTime(Number(call.talk_seconds||0)))}</span><small>Session: ${esc(call.session_id)}</small><div class="quality-ucm-actions"><button type="button" data-ucm-listen>▶ Play recording</button><button type="button" data-ucm-id="${esc(call.external_id)}">Select call</button></div><div data-ucm-audio-holder hidden><small data-ucm-audio-status role="status"></small><audio data-ucm-stream preload="none" hidden></audio><div class="quality-audio-player"><button type="button" data-ucm-toggle aria-label="Play or pause recording" disabled>▶</button><span data-ucm-clock>0:00 / 0:00</span><input type="range" data-ucm-seek min="0" max="1000" value="0" aria-label="Recording position" disabled><select data-ucm-speed aria-label="Playback speed"><option value="1">1×</option><option value="1.25">1.25×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></div><label data-recording-label hidden>Recording <select data-recording-segment></select></label></div></div>`).join(''):'<p>No answered calls are saved for this employee and date. Check UCM sync and extension mapping.</p>';
    $('qualityUcmList').querySelectorAll('[data-preview-id]').forEach(choice=>choice.querySelector('[data-ucm-listen]').onclick=()=>playQualityRecording(choice));
    $('qualityUcmNext').disabled=!result.has_more;$('qualityUcmPrevious').disabled=offset===0;
    $('qualityUcmList').querySelectorAll('[data-ucm-id]').forEach(button=>button.onclick=()=>linkQualityUcm(button));
  }catch(error){if(request===qualityUcmRequest)$('qualityUcmList').textContent=error.message}
}
async function linkQualityUcm(button){
  if(qualityUcmBusy||!qualityUcmEvaluation)return;qualityUcmBusy=true;
  const evaluation=qualityUcmEvaluation;$('qualityUcmStatus').textContent='Linking call...';
  $('qualityUcmList').querySelectorAll('button').forEach(node=>node.disabled=true);
  try{const {call}=await qualityUcmApi({action:'link',evaluation_id:evaluation.id,source_call_id:button.dataset.ucmId});
    Object.assign(evaluation,{source_call_id:call.external_id,agent_extension:call.agent_extension,queue_name:call.queue_name,call_started_at:call.started_at,answered_at:call.answered_at,ended_at:call.ended_at,talk_seconds:call.talk_seconds,wait_seconds:call.wait_seconds});
    const card=[...document.querySelectorAll('.call')].find(card=>card.dataset.id===String(evaluation.id));if(card){stopQualityRecordings();card.querySelector('.quality-ucm').outerHTML=qualityUcmMarkup(evaluation);bindQualityUcm(card)}
    $('qualityUcmDialog').close();$('msg').textContent='UCM call linked. Open UCM CDR and use the copied call details to find it.';
  }
  catch(error){$('qualityUcmStatus').textContent=error.message;$('qualityUcmList').querySelectorAll('button').forEach(node=>node.disabled=false)}
  finally{qualityUcmBusy=false}
}
function bindQualityUcm(card){
  const listen=card.querySelector('[data-ucm-listen]');if(listen)listen.onclick=()=>playQualityRecording(card);
  const open=card.querySelector('[data-ucm-open]');if(open)open.onclick=openQualityCdr;
  const button=card.querySelector('[data-ucm-link]');if(button)button.onclick=()=>openQualityUcm(card);
  const copy=card.querySelector('[data-ucm-copy]');if(copy)copy.onclick=async()=>{
    const row=rows.find(row=>String(row.id)===card.dataset.id);if(!row)return;
    try{await navigator.clipboard.writeText(`Call ID: ${row.source_call_id}\nExtension: ${row.agent_extension||''}\nStart: ${qualityExactTime(row.call_started_at)}\nEnd: ${qualityExactTime(row.ended_at)}\nTalk time: ${formatAudioTime(Number(row.talk_seconds||0))}`);copy.textContent='Copied';setTimeout(()=>copy.textContent='Copy call details',1600)}catch{$('msg').textContent='Clipboard unavailable. Call ID: '+row.source_call_id}
  };
}
const qualityAudioSessions=new Map();
let qualityAudioGeneration=0;
function stopQualityRecordings(){
 qualityAudioGeneration++;
 for(const [audio,session] of qualityAudioSessions){qualityAudioSessions.delete(audio);audio.onerror=null;audio.onloadedmetadata=null;session.abort?.abort();audio.pause();if(session.blobUrl)URL.revokeObjectURL(session.blobUrl);audio.removeAttribute('src');audio.load();fetch(session.url+'/cancel'+session.query,{method:'POST',keepalive:true}).catch(()=>{});qualityAudioSessions.delete(audio)}
}
async function qualityRecordingFailure(card,audio,session,error){
 if(session?.failure)return session.failure;
 const report=(async()=>{
  let message=error?.message||'Recording could not be played.';
  if(session){
   try{const response=await fetch(session.url+'/status'+session.query),status=await response.json();if(status.error)message=status.error;else if(!response.ok&&status.message)message=status.message}catch{}
   if(qualityAudioSessions.get(audio)!==session)return;
  }
  const descriptions={RECORDING_NOT_FOUND:'No recording file was found for this UCM call.',CALL_NOT_FOUND:'UCM could not match the linked call. Relink the call and retry.',RECORDING_FORMAT_UNSUPPORTED:'UCM returned an unrecognized audio format.',RECORDING_ENCRYPTED:'The UCM recording is encrypted (.venc). Enable an authorized playback method for encrypted recordings.',RECORDING_ARCHIVE_INVALID:'UCM returned an invalid or unsupported recording archive.',RECORDING_API_RESPONSE:'UCM returned a web/login page instead of an audio recording.',RECORDING_API_DENIED:'UCM refused recording access. Check recording permissions for the connector API account.',UCM_RECORDING_FAILED:'The company connector could not fetch this recording. Check its audio log.'};
  const apiStatus=message.match(/^RECORDING_API_ERROR(?: \(status (-?\d+)\))?$/);if(apiStatus){const status=Number(apiStatus[1]);message=status===-16?'UCM could not find the recording file for this call (status -16).':status===-47?'UCM refused recording access: the API account has no permission (status -47).':[-5,-6].includes(status)?'UCM rejected the API session after renewal (status '+status+').':'UCM recording API returned an error'+(apiStatus[1]?' (status '+status+')':'')+'.'}
  const detail=descriptions[message]?`${descriptions[message]} (${message})`:message;
  card.querySelector('[data-ucm-audio-holder]').hidden=false;card.querySelector('[data-ucm-audio-status]').textContent=detail;$('msg').textContent=detail;
  if(session){qualityAudioSessions.delete(audio);audio.onerror=null;session.abort?.abort();if(session.blobUrl)URL.revokeObjectURL(session.blobUrl);fetch(session.url+'/cancel'+session.query,{method:'POST'}).catch(()=>{})}
 })();
 if(session)session.failure=report;return report;
}
async function playQualityRecording(card,segment=0){
 const button=card.querySelector('[data-ucm-listen]'),row=card.dataset.previewId?qualityUcmEvaluation:rows.find(row=>String(row.id)===card.dataset.id),audio=card.querySelector('[data-ucm-stream]');
 if(!row||!audio||button.disabled)return;
 if(qualityAudioSessions.get(audio)?.segment===segment&&qualityAudioSessions.get(audio)?.blobUrl){audio.currentTime=0;await audio.play();return}
 stopQualityRecordings();card.querySelector('[data-ucm-audio-status]').textContent='Connecting to UCM…';button.disabled=true;button.textContent='Connecting to UCM…';
 const generation=qualityAudioGeneration;let session;
 try{
  const token=await qualityUcmAuthToken(),url=SUPABASE_URL+'/functions/v1/quality-audio';
  const response=await fetch(url,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({evaluation_id:row.id,segment,...(card.dataset.previewId?{source_call_id:card.dataset.previewId}:{})})});
  const result=await response.json();if(!response.ok)throw Error(result.message||'Could not start recording.');
  session={url,query:'?'+new URLSearchParams({id:result.id,token:result.token}),abort:new AbortController(),segment};
  if(generation!==qualityAudioGeneration){fetch(url+'/cancel'+session.query,{method:'POST'}).catch(()=>{});return}
  qualityAudioSessions.set(audio,session);
  card.querySelector('[data-ucm-audio-holder]').hidden=false;
  const updatePlayer=bindQualityRecordingPlayer(card,audio);
  audio.onloadedmetadata=async()=>{
   if(qualityAudioSessions.get(audio)!==session)return;card.querySelector('[data-ucm-audio-status]').textContent='Ready to play';button.textContent='↻ Replay recording';updatePlayer();
   try{const status=await (await fetch(url+'/status'+session.query)).json();const select=card.querySelector('[data-recording-segment]');if(status.segments>1){card.querySelector('[data-recording-label]').hidden=false;select.innerHTML=Array.from({length:status.segments},(_,i)=>`<option value="${i}">Recording ${i+1}</option>`).join('');select.value=String(segment);select.onchange=()=>playQualityRecording(card,Number(select.value))}}catch{}
  };
  audio.onerror=async()=>{await qualityRecordingFailure(card,audio,session);button.textContent='▶ Retry recording'};
  card.querySelector('[data-ucm-audio-status]').textContent='Loading recording…';
  const recording=await qualityRecordingBlob(await fetch(url+'/stream'+session.query,{signal:session.abort.signal,cache:'no-store'}));
  if(qualityAudioSessions.get(audio)!==session)return;
  session.blobUrl=URL.createObjectURL(recording);audio.src=session.blobUrl;
  const playback=audio.play();if(playback)await playback;
 }catch(error){await qualityRecordingFailure(card,audio,session,error);button.textContent='▶ Retry recording'}
 finally{button.disabled=false}
}
window.addEventListener('pagehide',stopQualityRecordings);
function qualityUcmPage(delta){
  const card=[...document.querySelectorAll('.call')].find(card=>card.dataset.id===String(qualityUcmEvaluation?.id));if(card)openQualityUcm(card,Math.max(0,qualityUcmOffset+delta));
}
document.addEventListener('DOMContentLoaded',()=>{
  $('qualityCdrSave').onclick=()=>{
    try{const url=new URL($('qualityCdrUrl').value.trim());if(url.protocol!=='https:'||url.username||url.password)throw Error('Enter an HTTPS CDR URL without login details.');localStorage.setItem('quality-ucm-cdr-url',url.href);$('qualityCdrSettings').close();openQualityCdr()}catch(error){$('qualityCdrError').textContent=error.message||'Enter a valid HTTPS URL.'}
  };

  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void warmQualityUcmCalls()});
  $('qualityUcmNext').onclick=()=>qualityUcmPage(50);$('qualityUcmPrevious').onclick=()=>qualityUcmPage(-50);
  $('qualityUcmDialog').addEventListener('close',()=>{stopQualityRecordings();qualityUcmRequest++;qualityUcmPollStarted=0;void warmQualityUcmCalls()});
});
