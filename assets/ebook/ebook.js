const SUPABASE_URL = "https://trainer-kb.alisoub60.workers.dev";
const SUPABASE_ANON_KEY = "sb_publishable_NB_aYGgJ7o8RB1ddYWSIOA_Gwj39mfs";
const isSupabaseConfigured =
  SUPABASE_URL.startsWith("https://") &&
  SUPABASE_ANON_KEY.length > 20 &&
  !SUPABASE_URL.includes("PUT_YOUR") &&
  !SUPABASE_ANON_KEY.includes("PUT_YOUR");



async function supabaseSelect(table, queryString=""){
  if(!isSupabaseConfigured){
    throw new Error("Backend URL / Key is missing.");
  }

  const url = `${SUPABASE_URL}/rest/v1/${table}${queryString}`;
  const token=await getValidEbookAuthToken();
  const headers={apikey:SUPABASE_ANON_KEY,"Content-Type":"application/json"};
  if(token)headers.Authorization=`Bearer ${token}`;
  const response = await fetch(url,{
    method:"GET",
    headers
  });

  if(!response.ok){
    const message = await response.text();
    throw new Error(message || `Supabase request failed: ${response.status}`);
  }

  return await response.json();
}

async function supabaseInsert(table, payload){
  if(!isSupabaseConfigured){
    throw new Error("Backend URL / Key is missing.");
  }

  const token=await getValidEbookAuthToken();
  if(!token)throw new Error("Your session expired. Please sign in again.");
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}`,{
    method:"POST",
    headers:{
      apikey:SUPABASE_ANON_KEY,
      Authorization:`Bearer ${token}`,
      "Content-Type":"application/json",
      Prefer:"return=representation"
    },
    body:JSON.stringify(payload)
  });

  if(!response.ok){
    const message = await response.text();
    throw new Error(message || `Supabase insert failed: ${response.status}`);
  }

  return await response.json();
}

async function supabaseUpdate(table, matchColumn, matchValue, payload){
  if(!isSupabaseConfigured){
    throw new Error("Backend URL / Key is missing.");
  }

  const token=await getValidEbookAuthToken();
  if(!token)throw new Error("Your session expired. Please sign in again.");
  const response=await fetch(`${SUPABASE_URL}/rest/v1/${table}?${matchColumn}=eq.${encodeURIComponent(matchValue)}`,{
    method:"PATCH",
    headers:{
      apikey:SUPABASE_ANON_KEY,
      Authorization:`Bearer ${token}`,
      "Content-Type":"application/json",
      Prefer:"return=representation"
    },
    body:JSON.stringify(payload)
  });

  if(!response.ok){
    const message = await response.text();
    throw new Error(message || `Supabase update failed: ${response.status}`);
  }

  return await response.json();
}

async function supabaseAuthSignIn(email,password){
  if(!isSupabaseConfigured){
    throw new Error("Backend URL / Key is missing.");
  }

  const response=await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`,{
    method:"POST",
    headers:{
      apikey:SUPABASE_ANON_KEY,
      "Content-Type":"application/json"
    },
    body:JSON.stringify({email,password})
  });

  const result=await response.json().catch(()=>({}));
  if(!response.ok){
    const error=new Error(result.error_description || result.msg || result.message || "Invalid username or password.");
    error.status=response.status;
    throw error;
  }

  if(!result.user || !result.access_token){
    throw new Error("Authentication response is incomplete.");
  }

  return result;
}

function getAuthEmailForUsername(username){
  return `${cleanLower(username)}@ebook.com`;
}

function landingPageForRole(role){
  const normalized=cleanLower(role);
  if(["accounting_admin","accountant"].includes(normalized))return "accounting.html";
  if(normalized==="admin")return "kb_admin.html";
  if(['hr','hr_admin'].includes(normalized))return 'hr.html';
  if(normalized==="trainer")return "trainerkb.html";
  if(normalized==="quality")return "quality_calls.html";
  return "";
}

function routeRoleToWorkspace(user){
  const target=salesHubClient ? "sales-hub.html" : landingPageForRole(user?.role);
  if(!target)return false;
  location.replace(target);
  return true;
}

function saveAuthSession(authResult){
  if(!authResult || !authResult.access_token) return;
  localStorage.setItem("ebookAuthSession",JSON.stringify({
    access_token:authResult.access_token,
    refresh_token:authResult.refresh_token || "",
    expires_at:authResult.expires_at || 0,
    user_id:authResult.user?.id || ""
  }));
}

function clearAuthSession(){
  localStorage.removeItem("ebookAuthSession");
}
function kpiEscape(value){
  return String(value ?? "").replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
}
function formatKpiNumber(value,digits=1){
  const number=Number(value);return Number.isFinite(number)?number.toFixed(digits):"--";
}
function formatKpiDuration(value){
  let seconds=Math.max(0,Math.round(Number(value)||0));const hours=Math.floor(seconds/3600),minutes=Math.floor(seconds%3600/60);seconds%=60;
  return hours?`${hours}h ${minutes}m ${seconds}s`:minutes?`${minutes}m ${seconds}s`:`${seconds}s`;
}
function formatKpiDate(value){
  if(!value)return "--";const date=new Date(value);return isNaN(date)?"--":date.toLocaleDateString("en-GB",{day:"2-digit",month:"short",year:"numeric"});
}
async function getValidEbookAuthToken(){
  let session;
  try{session=JSON.parse(localStorage.getItem("ebookAuthSession")||"null")}catch{return ""}
  if(!session?.access_token)return "";
  const expiresAt=Number(session.expires_at||0);
  if(!expiresAt||expiresAt*1000>Date.now()+30000)return session.access_token;
  if(!session.refresh_token)return "";
  const response=await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`,{method:"POST",headers:{apikey:SUPABASE_ANON_KEY,"Content-Type":"application/json"},body:JSON.stringify({refresh_token:session.refresh_token})});
  const refreshed=await response.json().catch(()=>({}));
  if(!response.ok||!refreshed.access_token){
    if(response.status===400||response.status===401)clearAuthSession();
    return "";
  }
  saveAuthSession(refreshed);
  return refreshed.access_token;
}
async function loadCurrentAgentKpi(){
  if(!currentUser?.username||!currentKpiValue)return;
  currentKpiValue.textContent="...";
  currentKpiPeriod.textContent="Loading month data";
  try{
    const token=await getValidEbookAuthToken();
    if(!token)throw new Error("Sign in with your password to load KPI.");
    const response=await fetch(`${SUPABASE_URL}/functions/v1/my-kpi`,{headers:{apikey:SUPABASE_ANON_KEY,Authorization:`Bearer ${token}`,"Content-Type":"application/json"},cache:"no-store"});
    const rows=await response.json();
    if(!response.ok)throw new Error(rows?.message||"Could not load KPI.");
    if(!Array.isArray(rows))throw new Error("Could not load KPI. Please try again.");
    currentAgentKpiHistory=rows;
    const now=new Date(),currentMonth=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;
    const sortedHistory=[...currentAgentKpiHistory].sort((a,b)=>new Date(b.data_to||b.period_end||0)-new Date(a.data_to||a.period_end||0));
    const latestPublished=sortedHistory[0];
    currentAgentKpi=sortedHistory.find(row=>String(row.period_start||"").slice(0,7)===currentMonth)||latestPublished||null;
    if(!currentAgentKpi){
      currentKpiValue.textContent="--";
      currentKpiPeriod.textContent="No KPI published yet";
      currentKpiCard.classList.remove("has-kpi");
      agentKpiContent.innerHTML='<div class="agent-kpi-empty">No KPI has been published for your account yet.</div>';
      updateHeroKpi(null);
      return;
    }
    currentKpiValue.textContent=`${formatKpiNumber(currentAgentKpi.kpi_score)}%`;
    currentKpiPeriod.textContent=`${formatKpiDate(currentAgentKpi.period_start)} — ${formatKpiDate(currentAgentKpi.period_end)}`;
    currentKpiCard.classList.add("has-kpi");
    updateHeroKpi(currentAgentKpi,currentMonth);
    renderAgentKpiDetails(currentAgentKpi,currentAgentKpiHistory[1]||null);
  }catch(error){
    currentAgentKpi=null;currentKpiValue.textContent="--";currentKpiPeriod.textContent=error.message||"KPI unavailable";
    agentKpiContent.innerHTML=`<div class="agent-kpi-empty">${kpiEscape(error.message||"Could not load KPI.")}</div>`;
    updateHeroKpi(null,"",error.message||"KPI unavailable");
  }
}
function updateHeroKpi(kpi,currentMonth="",errorMessage=""){
  const value=document.getElementById("heroKpiValue"),period=document.getElementById("heroKpiPeriod"),status=document.getElementById("heroKpiStatus"),updated=document.getElementById("heroKpiUpdated"),grade=document.getElementById("heroKpiGrade");
  if(!value)return;
  grade.hidden=!kpi;
  const metric=(id,number)=>{const element=document.getElementById(id);if(element)element.textContent=number==null?"--":`${formatKpiNumber(number)}%`};
  if(!kpi){value.textContent="--";period.textContent=errorMessage||"No KPI has been published yet.";status.textContent="LATEST KPI";updated.textContent="Waiting for an update";grade.textContent="--";["heroKpiQuality","heroKpiResponse","heroKpiProductivity","heroKpiAnswerRate"].forEach(id=>metric(id,null));return}
  const isCurrent=String(kpi.period_start||"").slice(0,7)===currentMonth,score=Number(kpi.kpi_score)||0;
  value.textContent=`${formatKpiNumber(score)}%`;period.textContent=`Latest available reading · ${formatKpiDate(kpi.period_start)} — ${formatKpiDate(kpi.period_end)}`;status.textContent=isCurrent?"CURRENT MONTH KPI":"LATEST AVAILABLE KPI";updated.textContent=`Last updated: ${formatKpiDate(kpi.updated_at||kpi.data_to||kpi.period_end)}`;grade.textContent=score>=90?"Excellent":score>=75?"Can give more":"Need more effort";
  metric("heroKpiQuality",kpi.quality_score);metric("heroKpiResponse",kpi.response_score);metric("heroKpiProductivity",kpi.productivity_score);metric("heroKpiAnswerRate",kpi.answer_rate_score);
}
function kpiMetric(label,value,main=false){
  return `<div class="agent-kpi-metric ${main?"agent-kpi-score-main":""}"><small>${kpiEscape(label)}</small><strong>${kpiEscape(value)}</strong></div>`;
}
function kpiScoreBar(label,value,emptyLabel="Not entered"){
  const number=Number(value),available=Number.isFinite(number),score=available?Math.max(0,Math.min(100,number)):0;
  return `<div class="agent-kpi-score-row"><div class="agent-kpi-score-top"><span>${kpiEscape(label)}</span><strong>${available?`${formatKpiNumber(score)}%`:kpiEscape(emptyLabel)}</strong></div><div class="agent-kpi-score-track"><div class="agent-kpi-score-fill" style="--target-width:${score}%"></div></div></div>`;
}
function kpiPerformanceLabel(value){
  const score=Number(value)||0;
  if(score>=90)return "Excellent";
  if(score>=75)return "Can give more";
  return "Need more effort";
}
function kpiDetailsTable(columns,rows){
  if(!rows?.length)return '<div class="agent-kpi-empty">No data available for this section.</div>';
  return `<div class="agent-kpi-table-wrap"><table class="agent-kpi-table"><thead><tr>${columns.map(column=>`<th>${kpiEscape(column.label)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${columns.map(column=>`<td>${kpiEscape(column.render?column.render(row):row[column.key]??"--")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
}
function kpiChange(current,previous,suffix="%",lowerIsBetter=false){
  const currentValue=Number(current),previousValue=Number(previous);
  if(!Number.isFinite(currentValue)||!Number.isFinite(previousValue))return "";
  const difference=currentValue-previousValue,improved=lowerIsBetter?difference<0:difference>0;
  if(Math.abs(difference)<.05)return '<small class="agent-kpi-change">No change</small>';
  return `<small class="agent-kpi-change ${improved?"up":"down"}">${difference>0?"▲":"▼"} ${kpiEscape(formatKpiNumber(Math.abs(difference)))}${suffix} vs selected month</small>`;
}
function selectAgentKpiPeriod(index){
  const nextIndex=Math.max(0,Math.min(currentAgentKpiHistory.length-1,Number(index)||0)),selected=currentAgentKpiHistory[nextIndex];
  if(!selected)return;
  currentAgentKpi=selected;
  currentKpiValue.textContent=`${formatKpiNumber(selected.kpi_score)}%`;
  currentKpiPeriod.textContent=`${formatKpiDate(selected.period_start)} — ${formatKpiDate(selected.period_end)}`;
  renderAgentKpiDetails(selected,currentAgentKpiHistory[nextIndex+1]||null);
}
function showAgentKpiDay(date){
  const holder=document.getElementById("agentKpiDaySummary");if(!holder)return;
  const day=(currentAgentKpi?.details?.daily||[]).find(row=>String(row.date)===String(date));
  if(!day){holder.hidden=true;holder.innerHTML="";return}
  holder.hidden=false;
  holder.innerHTML=`<div><small>SELECTED DAY</small><strong>${kpiEscape(formatKpiDate(day.date))}</strong></div><div><small>TOTAL CALLS</small><strong>${kpiEscape(day.total??0)}</strong></div><div><small>ANSWERED</small><strong>${kpiEscape(day.answered??0)}</strong></div><div><small>AVG WAIT</small><strong>${kpiEscape(formatKpiDuration(day.avgWait))}</strong></div><div><small>AVG TALK</small><strong>${kpiEscape(formatKpiDuration(day.avgTalk))}</strong></div>`;
}
function renderAgentKpiDetails(kpi){
  const details=kpi.details||{};
  agentKpiRange.textContent=`Data from ${formatKpiDate(kpi.data_from)} to ${formatKpiDate(kpi.data_to)} · Month to date`;
  const overview=[kpiMetric("Current KPI",`${formatKpiNumber(kpi.kpi_score)}%`,true),kpiMetric("Total Calls",kpi.total_calls),kpiMetric("Answered",kpi.answered_calls),kpiMetric("Abandoned",kpi.abandoned_calls),kpiMetric("Abandoned Rate",`${formatKpiNumber(kpi.abandoned_rate)}%`),kpiMetric("Average Wait",formatKpiDuration(kpi.average_wait_seconds)),kpiMetric("Average Talk",formatKpiDuration(kpi.average_talk_seconds)),kpiMetric("Active Days",kpi.active_days),kpiMetric("Main Queue",kpi.main_queue||"--"),kpiMetric("Break Count",kpi.break_count),kpiMetric("Total Break",formatKpiDuration(kpi.total_break_seconds))].join("");
  const daily=kpiDetailsTable([{key:"date",label:"Date"},{key:"total",label:"Calls"},{key:"answered",label:"Answered"},{key:"abandoned",label:"Abandoned"},{key:"avgWait",label:"Avg Wait",render:row=>formatKpiDuration(row.avgWait)},{key:"avgTalk",label:"Avg Talk",render:row=>formatKpiDuration(row.avgTalk)}],details.daily||[]);
  const hourly=kpiDetailsTable([{key:"hour",label:"Hour"},{key:"total",label:"Calls"},{key:"answered",label:"Answered"},{key:"abandoned",label:"Abandoned"},{key:"answerRate",label:"Answer Rate",render:row=>`${formatKpiNumber(row.answerRate)}%`}],details.hourly||[]);
  const queues=kpiDetailsTable([{key:"queue",label:"Queue"},{key:"total",label:"Calls"},{key:"answered",label:"Answered"},{key:"abandoned",label:"Abandoned"},{key:"answerRate",label:"Answer Rate",render:row=>`${formatKpiNumber(row.answerRate)}%`}],details.queues||[]);
  const breaks=kpiDetailsTable([{key:"reason",label:"Break Reason"},{key:"count",label:"Count"},{key:"total_seconds",label:"Total",render:row=>formatKpiDuration(row.total_seconds)},{key:"longest_seconds",label:"Longest",render:row=>formatKpiDuration(row.longest_seconds)}],details.break_summary||[]);
  const satisfaction=details.satisfaction||{surveyed:0,notSurveyed:0,ratings:{}},satisfactionCards=[kpiMetric("Surveyed",satisfaction.surveyed||0),kpiMetric("Not Surveyed",satisfaction.notSurveyed||0),...[1,2,3,4,5].map(level=>kpiMetric(`Level ${level}`,satisfaction.ratings?.[level]||0))].join("");
  const selectedIndex=Math.max(0,currentAgentKpiHistory.indexOf(kpi)),monthOptions=currentAgentKpiHistory.map((row,index)=>`<option value="${index}" ${row===kpi?"selected":""}>${kpiEscape(new Date(`${String(row.period_start).slice(0,7)}-01T00:00:00`).toLocaleDateString("en-GB",{month:"long",year:"numeric"}))}</option>`).join("");
  const dayOptions=(details.daily||[]).map(row=>`<option value="${kpiEscape(row.date)}">${kpiEscape(formatKpiDate(row.date))}</option>`).join("");
  const periodPicker=`<div class="agent-kpi-period-picker"><button class="agent-kpi-period-nav" type="button" data-kpi-period-index="${selectedIndex+1}" ${selectedIndex>=currentAgentKpiHistory.length-1?"disabled":""} aria-label="Previous month">‹</button><label>Choose month<select id="agentKpiMonthSelect">${monthOptions}</select></label><label>Choose a specific day<select id="agentKpiDaySelect"><option value="">Whole month</option>${dayOptions}</select></label><button class="agent-kpi-period-nav" type="button" data-kpi-period-index="${selectedIndex-1}" ${selectedIndex<=0?"disabled":""} aria-label="Next month">›</button></div><div class="agent-kpi-day-summary" id="agentKpiDaySummary" hidden></div>`;
  agentKpiContent.innerHTML=`${periodPicker}<div class="agent-kpi-tabs" role="tablist"><button class="agent-kpi-tab active" type="button" data-kpi-tab="overview">Overview</button><button class="agent-kpi-tab" type="button" data-kpi-tab="calls">Calls</button><button class="agent-kpi-tab" type="button" data-kpi-tab="queues">Queues</button><button class="agent-kpi-tab" type="button" data-kpi-tab="breaks">Breaks</button><button class="agent-kpi-tab" type="button" data-kpi-tab="satisfaction">Satisfaction</button></div><div class="agent-kpi-tab-panel" data-kpi-panel="overview"><div class="agent-kpi-summary-title">Selected month summary</div><div class="agent-kpi-overview">${overview}</div></div><div class="agent-kpi-tab-panel" data-kpi-panel="calls" hidden><div class="agent-kpi-section"><h3>Daily Performance</h3>${daily}</div><div class="agent-kpi-section"><h3>Hourly Performance</h3>${hourly}</div></div><div class="agent-kpi-tab-panel" data-kpi-panel="queues" hidden><div class="agent-kpi-section"><h3>Queue Performance</h3>${queues}</div></div><div class="agent-kpi-tab-panel" data-kpi-panel="breaks" hidden><div class="agent-kpi-section"><h3>Break Summary</h3>${breaks}</div></div><div class="agent-kpi-tab-panel" data-kpi-panel="satisfaction" hidden><div class="agent-kpi-section"><h3>Satisfaction</h3><div class="agent-kpi-overview">${satisfactionCards}</div></div></div>`;
  agentKpiBox?.classList.remove("kpi-animate");
  requestAnimationFrame(()=>requestAnimationFrame(()=>agentKpiBox?.classList.add("kpi-animate")));
}
function switchAgentKpiTab(tabName){
  if(!agentKpiContent)return;
  agentKpiContent.querySelectorAll("[data-kpi-tab]").forEach(button=>button.classList.toggle("active",button.dataset.kpiTab===tabName));
  agentKpiContent.querySelectorAll("[data-kpi-panel]").forEach(panel=>panel.hidden=panel.dataset.kpiPanel!==tabName);
}
function toggleAgentKpiBox(force){
  if(!agentKpiBox)return;const willOpen=typeof force==="boolean"?force:agentKpiBox.hidden;
  agentKpiBox.hidden=!willOpen;currentKpiCard?.setAttribute("aria-expanded",String(willOpen));
  if(willOpen){if(shiftBox)shiftBox.hidden=true;if(swapBox)swapBox.hidden=true;agentKpiBox.scrollIntoView({behavior:"smooth",block:"start"})}
}
const projects=[
{id:"himma",name:"Himma Project",desc:"",link:"index.html?from=ebook&project=himma",category:"client",tag:"Client",icon:"",bgLogo:"assets/images/himma.png",logoSize:"48%",logoHoverSize:"62%",accent:"linear-gradient(135deg,#7a0038,#4c0023)",soft:"rgba(122,0,56,.18)",shadow:"rgba(122,0,56,.22)",meta:[]},
{id:"saraya",name:"Saraya Aqaba Waterpark",desc:"",link:"saraya-waterpark.html?from=ebook&project=saraya",category:"client",tag:"Client",icon:"",bgLogo:"assets/images/Saraya_Aqaba_Waterpark_Logo.jpg",accent:"linear-gradient(135deg,#00a8c8,#0077b6,#005f9e)",soft:"rgba(0,168,200,.20)",shadow:"rgba(0,119,182,.24)",meta:[]},
{id:"icon7",name:"ICON7",desc:"",link:"icon7.html?from=ebook&project=icon7",category:"client",tag:"Client",icon:"",bgLogo:"assets/images/icon7.jpeg",accent:"linear-gradient(135deg,#3f3f46,#84cc16,#65a30d)",soft:"rgba(132,204,22,.18)",shadow:"rgba(101,163,13,.22)",meta:[]},
{id:"sales_hub",name:"Sales Hub",desc:"Out Cube · Sales & Business Development Services",link:"sales-hub.html",category:"client",tag:"Sales",icon:"SH",bgLogo:"",accent:"linear-gradient(135deg,#104c79,#078080)",soft:"rgba(7,128,128,.14)",shadow:"rgba(16,76,121,.22)",meta:["CRM","Pipeline"]},
{id:"quality_calls",name:"Quality Call",desc:"Review selected calls, locate CDR recordings, and complete Quality evaluations.",link:"quality_calls.html?from=ebook&project=quality_calls",category:"internal",tag:"Quality",icon:"✓",bgLogo:"",accent:"linear-gradient(135deg,#07558e,#087ec2,#16a6c5)",soft:"rgba(8,126,194,.16)",shadow:"rgba(8,126,194,.22)",meta:["Trainer","Quality","Call Evaluation"]},
{id:"trainerkb",name:"Trainer KB Designer",desc:"Add, edit, and submit knowledge base cases for admin approval.",link:"trainerkb.html?from=ebook&project=trainerkb",category:"internal",tag:"Internal",icon:"🎓",bgLogo:"",accent:"linear-gradient(135deg,#10245c,#285eff,#8b5cf6)",soft:"rgba(40,94,255,.18)",shadow:"rgba(40,94,255,.24)",meta:["Trainer","KB","Edit Cases"]}];

function roleProjectPermissions(role){return ['hr','hr_admin'].includes(cleanLower(role))?['ebook_portal']:["trainer","quality"].includes(cleanLower(role))?["quality_calls"]:[]}
function mergeRoleProjectPermissions(permissions,role){return [...new Set([...(permissions||[]),...roleProjectPermissions(role)])]}

const grid=document.getElementById("projectsGrid");

const searchInput=document.getElementById("searchInput");
const filters=document.getElementById("filters");
const loginScreen=document.getElementById("loginScreen");
const loginBtn=document.getElementById("loginBtn");
const passkeyLoginBtn=document.getElementById("passkeyLoginBtn");
const enablePasskeyMain=document.getElementById("enablePasskeyMain");
const loginError=document.getElementById("loginError");
function updateLoginGreeting(){
  const hour=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Amman',hour:'numeric',hourCycle:'h23'}).format(new Date()));
  document.getElementById('loginGreeting').textContent=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
  const night=localStorage.getItem('newtel_login_theme')?localStorage.getItem('newtel_login_theme')==='night':hour<6||hour>=18;
  document.getElementById('loginScreen').dataset.loginTheme=night?'night':'day';
  const toggle=document.getElementById('loginThemeToggle');
  toggle.textContent=night?'☀':'☾';
  toggle.setAttribute('aria-label',night?'Switch to day mode':'Switch to night mode');
  toggle.setAttribute('aria-pressed',String(night));
}
updateLoginGreeting();
document.getElementById('loginThemeToggle').addEventListener('click',()=>{
  localStorage.setItem('newtel_login_theme',document.getElementById('loginScreen').dataset.loginTheme==='night'?'day':'night');
  updateLoginGreeting();
});
setInterval(updateLoginGreeting,60000);
const loginUsername=document.getElementById("loginUsername");
const loginPassword=document.getElementById("loginPassword");
const passwordToggle=document.getElementById("passwordToggle");
const brandTitle=document.getElementById("brandTitle");
const agentWelcomeToast=document.getElementById("agentWelcomeToast");
const themeToggle=document.getElementById("themeToggle");
const logoutBtn=document.getElementById("logoutBtn");
const logoutConfirm=document.getElementById("logoutConfirm");
const logoutCancel=document.getElementById("logoutCancel");
const logoutConfirmBtn=document.getElementById("logoutConfirmBtn");
const openSwapBox=document.getElementById("openSwapBox");
const currentKpiCard=document.getElementById("currentKpiCard");
const currentKpiValue=document.getElementById("currentKpiValue");
const currentKpiPeriod=document.getElementById("currentKpiPeriod");
const agentKpiBox=document.getElementById("agentKpiBox");
const agentKpiContent=document.getElementById("agentKpiContent");
const agentKpiRange=document.getElementById("agentKpiRange");
const closeAgentKpi=document.getElementById("closeAgentKpi");
const openHeroKpiDetails=document.getElementById("openHeroKpiDetails");
const closeSwapBox=document.getElementById("closeSwapBox");
const swapBox=document.getElementById("swapBox");
const shiftBox=document.getElementById("shiftBox");
const closeShiftBox=document.getElementById("closeShiftBox");
const shiftBoxList=document.getElementById("shiftBoxList");
const swapTargetUser=document.getElementById("swapTargetUser");
const swapDate=document.getElementById("swapDate");
const swapReason=document.getElementById("swapReason");
const sendSwapBtn=document.getElementById("sendSwapBtn");
const shiftStat=document.getElementById("shiftStatButton");
const swapPreview=document.getElementById("swapPreview");
const mySwapShift=document.getElementById("mySwapShift");
const targetSwapShift=document.getElementById("targetSwapShift");
const swapWeekCompare=document.getElementById("swapWeekCompare");
const swapMessage=document.getElementById("swapMessage");
const swapList=document.getElementById("swapList");
const portalSectionNav=document.getElementById("portalSectionNav");
const portalProfileMeta=document.getElementById("portalProfileMeta");
const portalProfileAvatar=document.getElementById("portalProfileAvatar");
const portalProfileLogout=document.getElementById("portalProfileLogout");
let currentFilter="all";
let currentUser=null;
let allowedProjectIds=[];
let swapAgentCache=[];
let agentWelcomeTimer=null;
let projectNavigationPending=false;
let currentAgentKpi=null;
let currentAgentKpiHistory=[];
let ucmAgentTimer=null;
let lastSuccessfulSwapKey="";
let currentPortalPage="home";
let portalPageTimer=null;
function syncPortalChrome(){
  const signedIn=Boolean(currentUser?.username);
  document.body.classList.toggle("ebook-authenticated",signedIn);
  if(!signedIn)return;
  const name=cleanValue(currentUser.full_name||currentUser.username)||"Employee",role=cleanValue(currentUser.role)||"Agent";
  const headerName=document.getElementById("portalAgentName"),headerRole=document.getElementById("portalAgentRole");
  if(headerName)headerName.textContent=name;
  if(headerRole)headerRole.textContent=`${role.charAt(0).toUpperCase()+role.slice(1)} workspace`;
  if(portalProfileMeta)portalProfileMeta.textContent=`${name} · ${role}`;
  if(portalProfileAvatar)portalProfileAvatar.textContent=name.split(/\s+/).slice(0,2).map(part=>part[0]).join("").toUpperCase()||"NT";
}
function setPortalNavActive(section){
  portalSectionNav?.querySelectorAll("[data-portal-section]").forEach(button=>{const active=button.dataset.portalSection===section;button.classList.toggle("active",active);active?button.setAttribute("aria-current","page"):button.removeAttribute("aria-current")});
}
function switchPortalPage(section="home",animate=true){
  const allowed=new Set(["home","knowledge","schedule","kpi","tasks","profile"]);
  if(!allowed.has(section))section="home";
  clearTimeout(portalPageTimer);
  const heading=document.querySelector(".portal-dashboard-heading"),title=heading?.querySelector("h1"),copy=heading?.querySelector("p");
  const labels={home:["Your workspace","Everything you need for today, in one place."],knowledge:["Knowledge hub","Projects, procedures and approved resources."],schedule:["My schedule","Your current and upcoming work shifts."],kpi:["Performance","Your latest KPI and detailed results."],tasks:["Tasks","Shift handover and daily assignments."],profile:["My profile","Account details and secure access."]};
  const activate=()=>{
    document.body.classList.remove("portal-page-leaving");
    document.body.classList.add("portal-pages-ready");
    document.querySelectorAll("[data-portal-view]").forEach(view=>{
      const handoverOnHome=view.id==="ebookTasks"&&section==="home";
      view.classList.toggle("portal-view-active",view.dataset.portalView===section||handoverOnHome);
      if(view.id==="ebookTasks")view.classList.toggle("task-home",handoverOnHome);
    });
    setPortalNavActive(section);currentPortalPage=section;
    if(title)title.textContent=labels[section][0];if(copy)copy.textContent=labels[section][1];heading?.classList.remove("page-changing");
    if(section==="schedule"&&shiftBox?.hidden)openShiftBox();
    if(section==="kpi"&&agentKpiBox?.hidden)toggleAgentKpiBox(true);
    if(section==="knowledge")window.setTimeout(()=>searchInput?.focus({preventScroll:true}),260);
    window.scrollTo({top:0,behavior:"smooth"});
  };
  if(animate&&section!==currentPortalPage){document.body.classList.add("portal-page-leaving");heading?.classList.add("page-changing");portalPageTimer=setTimeout(activate,150)}else activate();
}
function updateSwapStepper(state="input"){
  const hasAgent=Boolean(cleanValue(swapTargetUser?.value)),hasDate=Boolean(cleanValue(swapDate?.value));
  document.querySelectorAll("[data-swap-step]").forEach(step=>step.classList.remove("current","complete","sent"));
  const one=document.querySelector('[data-swap-step="1"]'),two=document.querySelector('[data-swap-step="2"]'),three=document.querySelector('[data-swap-step="3"]');
  if(state==="sent"){one?.classList.add("complete");two?.classList.add("complete");three?.classList.add("sent");return}
  if(!hasAgent){one?.classList.add("current");return}one?.classList.add("complete");
  if(!hasDate){two?.classList.add("current");return}two?.classList.add("complete");three?.classList.add("current");
}
function notifyQueueAttendance(daily){
  const status=String(daily?.attendance_status||''),messages={not_logged_in:'Your shift has started. Please log in to the queue.',late:`Queue login is ${Number(daily?.late_minutes||0)} minutes late.`,missing_logout:'Your shift ended without a queue logout.'},message=messages[status];if(!message)return;
  const key=`newtel_queue_alert_${currentUser?.username||''}_${daily.day}_${status}`;if(localStorage.getItem(key))return;localStorage.setItem(key,new Date().toISOString());if(agentWelcomeToast){agentWelcomeToast.textContent=message;agentWelcomeToast.classList.add('show');setTimeout(()=>agentWelcomeToast.classList.remove('show'),7000)}
}
async function loadAgentUcmStatus(){
  if(!currentUser?.username||document.hidden||localStorage.getItem('newtel_idle_paused')==='1')return;
  try{
    const token=await getValidEbookAuthToken();if(!token)return;
    const response=await fetch(`${SUPABASE_URL}/integrations/ucm/dashboard`,{headers:{apikey:SUPABASE_ANON_KEY,Authorization:`Bearer ${token}`},cache:'no-store'}),result=await response.json();
    if(!response.ok)throw new Error(result.message||'UCM unavailable');
    const presence=result.queue_presence,card=$('ucmAgentStatus');card.hidden=false;
    const missing=presence?.missing_queues||[],unknown=presence?.unknown_queues||[];
    $('ucmAgentState').textContent=presence?.all_required_logged_in?'Logged in · All required queues':missing.length?'Required queue login missing':'Queue status unavailable';
    $('ucmAgentMetrics').textContent=[missing.length?`Logged out: ${missing.join(', ')}`:'',unknown.length?`Unverified: ${unknown.join(', ')}`:'',presence?.all_required_logged_in?'6500 · 6510 · 6511':'',!presence?'Waiting for live queue status':'',result.shift?`Shift ${result.shift}`:''].filter(Boolean).join(' · ');
    notifyQueueAttendance(result.daily);
  }catch(error){$('ucmAgentStatus').hidden=false;$('ucmAgentState').textContent='Queue status unavailable';$('ucmAgentMetrics').textContent='Unable to verify required queues';}
}
function startAgentUcmStatus(){clearInterval(ucmAgentTimer);loadAgentUcmStatus();ucmAgentTimer=setInterval(loadAgentUcmStatus,15000)}
window.addEventListener('newtel:idle-pause',()=>{clearInterval(ucmAgentTimer);ucmAgentTimer=null});window.addEventListener('newtel:idle-resume',startAgentUcmStatus);document.addEventListener('visibilitychange',()=>{if(!document.hidden)loadAgentUcmStatus()});

window.addEventListener("pageshow",()=>{
  projectNavigationPending=false;
  document.body.classList.remove("project-leave");
  document.querySelectorAll(".is-opening").forEach(element=>element.classList.remove("is-opening"));
});
function getSystemTheme(){
  return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getSavedTheme(){
  return localStorage.getItem("ebookThemeModeV3") || "light";
}

function resolveTheme(mode){
  if(mode === "dark") return "dark";
  return "light";
}

function applyTheme(mode=getSavedTheme()){
  const theme = resolveTheme(mode);
  document.body.dataset.theme = theme;

  if(themeToggle){
    const targetLabel=theme === "dark" ? "Switch to day mode" : "Switch to night mode";
    themeToggle.setAttribute("aria-label",targetLabel);
    themeToggle.title=targetLabel;
  }
}

function toggleTheme(){
  const current = document.body.dataset.theme || resolveTheme(getSavedTheme());
  const next = current === "dark" ? "light" : "dark";
  if(themeToggle){
    themeToggle.classList.remove("theme-changing","theme-to-day","theme-to-night");
    void themeToggle.offsetWidth;
    themeToggle.classList.add("theme-changing",next === "light" ? "theme-to-day" : "theme-to-night");
    setTimeout(()=>themeToggle.classList.remove("theme-changing","theme-to-day","theme-to-night"),520);
  }
  const reduceMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  const rect=themeToggle?.getBoundingClientRect();
  document.documentElement.style.setProperty("--theme-x",`${rect?rect.left+rect.width/2:window.innerWidth*.9}px`);
  document.documentElement.style.setProperty("--theme-y",`${rect?rect.top+rect.height/2:window.innerHeight*.08}px`);
  const commitTheme=()=>{localStorage.setItem("ebookThemeModeV3",next);applyTheme(next)};
  if(document.startViewTransition&&!reduceMotion){
    const transition=document.startViewTransition(commitTheme);
    transition.finished.finally(()=>{document.documentElement.style.removeProperty("--theme-x");document.documentElement.style.removeProperty("--theme-y")});
  }else{
    document.body.classList.add("theme-transition-fallback");commitTheme();
    window.setTimeout(()=>document.body.classList.remove("theme-transition-fallback"),540);
  }
}

function todayString(){
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2,"0");
  const day = String(date.getDate()).padStart(2,"0");
  return `${year}-${month}-${day}`;
}

function formatShiftStart(shiftText){
  const raw=cleanValue(shiftText);
  if(!raw || cleanLower(raw) === "not assigned") return "Not scheduled";

  const match=raw.match(/(?:^|\s)(\d{1,2})(?::([0-5]\d))?\s*(AM|PM|am|pm)?/);
  if(!match) return raw;

  let hour=Number(match[1]);
  const minutes=Number(match[2] || 0);
  const meridiem=(match[3] || "").toLowerCase();
  if(meridiem === "pm" && hour < 12) hour += 12;
  if(meridiem === "am" && hour === 12) hour=0;
  if(!meridiem && hour > 23) return raw;

  const displayHour=hour % 12 || 12;
  return `${displayHour}:${String(minutes).padStart(2,'0')} ${hour<12?'AM':'PM'}`;
}

function shiftDisplayCode(value){
  const raw=cleanValue(value);
  if(!raw || /^(off|not assigned)$/i.test(raw)) return raw.toLowerCase()==='off' ? 'OFF' : '--';
  const match=raw.match(/(\d{1,2}):([0-5]\d)\s*(?:-|to|–)\s*(\d{1,2}):([0-5]\d)/i);
  if(!match) return 'M';
  const start=Number(match[1])%24,end=Number(match[3])%24;
  for(let index=0;index<16;index++){
    const expectedStart=(8+index)%24,letter=String.fromCharCode(65+index);
    if(start===expectedStart&&end===(expectedStart+9)%24)return letter;
    if(start===expectedStart&&end===(expectedStart+12)%24)return letter+letter;
  }
  return 'MAN';
}

function revealTodayShift(value){
  const element=document.getElementById("shiftValue");
  if(!element) return;
  element.textContent=formatShiftStart(value);
  element.classList.remove("shift-time-reveal");
  void element.offsetWidth;
  element.classList.add("shift-time-reveal");
}
function getWeekDatesForEbook(dateValue=todayString()){
  const base = new Date(dateValue + "T00:00:00");
  const currentWeekStart = new Date(base);
  currentWeekStart.setDate(base.getDate() - base.getDay());

  const days = [];

  for(let index = 0; index < 14; index += 1){
    const date = new Date(currentWeekStart);

    // أول 7 أيام = الجدول الحالي
    // آخر 7 أيام = الجدول اللي قبل
date.setDate(currentWeekStart.getDate() + index);

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2,"0");
    const day = String(date.getDate()).padStart(2,"0");
    const value = `${year}-${month}-${day}`;
    const dayKey = WEEKDAY_KEYS[date.getDay()];

    days.push({
      key:dayKey,
      label:WEEKDAY_LABELS[dayKey] || dayKey,
      date:value,
      dateLabel:`${month}-${day}`,
      weekLabel:index < 7 ? "Current Schedule" : "Next Schedule"
    });
  }

  return days;
}

function isPhoneView(){
  const deviceText=String(navigator.userAgent||"").toLowerCase();
  const declaredMobile=navigator.userAgentData?.mobile===true;
  const phoneUserAgent=deviceText.includes("iphone")||deviceText.includes("ipod")||deviceText.includes("windows phone")||(deviceText.includes("android")&&deviceText.includes("mobile"));
  const compactTouch=window.matchMedia?.("(max-width: 600px) and (pointer: coarse)").matches&&Math.min(Number(screen.width||9999),Number(screen.height||9999))<600;
  return declaredMobile||phoneUserAgent||compactTouch;
}

function isLowPowerDevice(){
  const lowMemory=Number(navigator.deviceMemory||0)>0&&Number(navigator.deviceMemory)<=4;
  const lowCpu=Number(navigator.hardwareConcurrency||0)>0&&Number(navigator.hardwareConcurrency)<=4;
  return lowMemory||lowCpu||window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

function applyPerformanceMode(){
  document.body.classList.toggle("lite-mode",isLowPowerDevice());
}

function applyPhoneKnowledgeLock(){
  document.body.classList.remove("mobile-knowledge-lock");
  return false;
}
let mobileUpdateWatcherStarted=false;
let mobileLastPageHash="";
const MOBILE_UPDATE_CHECK_INTERVAL=10 * 60 * 1000;

function simpleHash(text){
  let hash=0;
  const value=String(text || "");
  for(let i=0;i<value.length;i++){
    hash=((hash << 5) - hash) + value.charCodeAt(i);
    hash=Math.trunc(hash);
  }
  return String(hash);
}

async function clearAppCachesForUpdate(){
  try{
    if("serviceWorker" in navigator){
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(registration => registration.update().catch(()=>null)));
    }

    if("caches" in window){
      const keys = await caches.keys();
      await Promise.all(keys.map(key => caches.delete(key)));
    }
  }catch(err){
    console.warn("Could not clear caches before update:",err);
  }
}

async function fetchCurrentPageHash(){
  const url = new URL(window.location.href);
  url.searchParams.set("update_check",String(Date.now()));

  const response = await fetch(url.href,{
    method:"GET",
    cache:"no-store",
    headers:{"Cache-Control":"no-cache"}
  });

  if(!response.ok) throw new Error("Update check failed: " + response.status);
  const text = await response.text();
  return simpleHash(text);
}

async function checkMobilePageUpdate(){
  if(window.NewTelIdle?.isPaused())return;
  if(!isPhoneView()) return;

  try{
    const newHash = await fetchCurrentPageHash();

    if(!mobileLastPageHash){
      mobileLastPageHash = newHash;
      return;
    }

    if(newHash !== mobileLastPageHash){
      mobileLastPageHash = newHash;
      window.dispatchEvent(new CustomEvent("newtel:content-update",{detail:{source:"mobile-version"}}));
    }
  }catch(err){
    console.warn("Mobile update check failed:",err);
  }
}

function startMobileUpdateWatcher(){
  if(mobileUpdateWatcherStarted || !isPhoneView()) return;
  mobileUpdateWatcherStarted=true;

  checkMobilePageUpdate();
  setInterval(checkMobilePageUpdate,MOBILE_UPDATE_CHECK_INTERVAL);

  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden) checkMobilePageUpdate();
  });
}
const WEEKDAY_KEYS=["sun","mon","tue","wed","thu","fri","sat"];
const WEEKDAY_LABELS={
  sun:"Sunday",
  mon:"Monday",
  tue:"Tuesday",
  wed:"Wednesday",
  thu:"Thursday",
  fri:"Friday",
  sat:"Saturday"
};

function uniqueCleanValues(values){
  return [...new Set(
    values
      .filter(value => value !== undefined && value !== null)
      .map(value => cleanValue(value))
      .filter(Boolean)
  )];
}

function getShiftUserKeys(userRef){
  if(typeof userRef === "object" && userRef){
    return uniqueCleanValues([
      userRef.username,
      cleanLower(userRef.username),
      userRef.full_name,
      cleanLower(userRef.full_name),
      userRef.id,
      cleanLower(userRef.id)
    ]);
  }

  return uniqueCleanValues([
    userRef,
    cleanLower(userRef)
  ]);
}

function getShiftDayKeys(dayOrDate){
  const value = cleanValue(dayOrDate);
  const lowerValue = cleanLower(value);
  let keys = [];

  if(/^\d{4}-\d{2}-\d{2}$/.test(value)){
    const date = new Date(value + "T00:00:00");
    const dayKey = WEEKDAY_KEYS[date.getDay()];

    keys = [
      value,
      lowerValue,
      dayKey,
      WEEKDAY_LABELS[dayKey],
      cleanLower(WEEKDAY_LABELS[dayKey])
    ];
  }else if(WEEKDAY_LABELS[lowerValue]){
    keys = [
      lowerValue,
      WEEKDAY_LABELS[lowerValue],
      cleanLower(WEEKDAY_LABELS[lowerValue])
    ];
  }else{
    const matchedKey = WEEKDAY_KEYS.find(key => cleanLower(WEEKDAY_LABELS[key]) === lowerValue);
    if(matchedKey){
      keys = [
        matchedKey,
        WEEKDAY_LABELS[matchedKey],
        cleanLower(WEEKDAY_LABELS[matchedKey])
      ];
    }else{
      keys = [value,lowerValue];
    }
  }

  return uniqueCleanValues(keys);
}

function getShiftFromRows(rows,userRef,dayOrDate){
  const userKeys = getShiftUserKeys(userRef);
  const dayKeys = getShiftDayKeys(dayOrDate);
  const allRows = rows || [];

  for(const userKey of userKeys){
    for(const dayKey of dayKeys){
      const possibleKeys = uniqueCleanValues([
        "shift_" + userKey + "_" + dayKey,
        "shift_" + cleanLower(userKey) + "_" + cleanLower(dayKey),
        userKey + "_" + dayKey + "_shift",
        cleanLower(userKey) + "_" + cleanLower(dayKey) + "_shift"
      ]);

      const row = allRows.find(item => possibleKeys.includes(cleanValue(item.key)) || possibleKeys.map(cleanLower).includes(cleanLower(item.key)));
      if(row) return row.value ?? "";
    }
  }

  return "";
}

function getUserRefByUsername(username){
  const wanted = cleanLower(username);

  if(currentUser && cleanLower(currentUser.username) === wanted){
    return currentUser;
  }

  const cached = (swapAgentCache || []).find(user => cleanLower(user.username) === wanted);
  if(cached){
    return cached;
  }

  return username;
}

function animatePanelClose(panel){
  if(!panel || panel.hidden || panel.classList.contains("panel-exit")) return;
  panel.classList.remove("panel-enter");
  panel.classList.add("panel-exit");
  window.setTimeout(()=>{
    panel.hidden=true;
    panel.classList.remove("panel-exit");
  },290);
}

async function getTodayShift(username){
  try{
    const rows = await supabaseSelect("app_control","?select=key,value,updated_at");
    const userRef = getUserRefByUsername(username);
    const today = todayString();
    const todayKey = WEEKDAY_KEYS[new Date(today + "T00:00:00").getDay()];
    const todayShift = getShiftFromRows(rows,userRef,today) || getShiftFromRows(rows,userRef,todayKey);

    return todayShift || "Not Assigned";
  }catch(err){
    console.warn("Shift fetch failed:",err);
    return "Not Assigned";
  }
}

async function getWeeklyShift(username){
  if(!username) return [];

  const weekDates = getWeekDatesForEbook();

  try{
    const rows = await supabaseSelect("app_control","?select=key,value,updated_at");
    const userRef = getUserRefByUsername(username);

    return weekDates.map(day => ({
      key:day.key,
      label:day.label,
      date:day.date,
      dateLabel:day.dateLabel,
      weekLabel:day.weekLabel,
      shift:getShiftFromRows(rows,userRef,day.date) || getShiftFromRows(rows,userRef,day.key) || "Not Assigned"
    }));
  }catch(err){
    console.warn("Weekly shift fetch failed:",err);
    return weekDates.map(day => ({
      key:day.key,
      label:day.label,
      date:day.date,
      dateLabel:day.dateLabel,
      weekLabel:day.weekLabel,
      shift:"Not Assigned"
    }));
  }
}

function openShiftBox(){
  if(!shiftBox || !shiftStat) return;

  const willOpen = shiftBox.hidden;
  if(!willOpen){
    closeShiftBoxPanel();
    return;
  }
  shiftBox.hidden = false;
  shiftBox.classList.remove("panel-exit");
  void shiftBox.offsetWidth;
  shiftBox.classList.add("panel-enter");
  shiftStat.classList.toggle("shift-open",willOpen);
  shiftStat.setAttribute("aria-expanded",String(willOpen));

  if(willOpen){
    if(swapBox) swapBox.hidden = true;
    renderUserShift();

    window.requestAnimationFrame(()=>{
      shiftBox.scrollIntoView({behavior:"smooth",block:"start"});
    });
  }
}

function closeShiftBoxPanel(){
  if(!shiftBox || !shiftStat) return;
  shiftStat.classList.remove("shift-open");
  shiftStat.setAttribute("aria-expanded","false");
  animatePanelClose(shiftBox);
}

if(shiftStat){
  shiftStat.setAttribute("aria-expanded","false");
  shiftStat.addEventListener("click",event => {
    event.preventDefault();
    event.stopPropagation();
    switchPortalPage("schedule");
  });
}

if(closeShiftBox){
  closeShiftBox.addEventListener("click",()=>{closeShiftBoxPanel();window.setTimeout(()=>switchPortalPage("home"),180)});
}
async function renderUserShift(){
  const shiftValue = document.getElementById("shiftValue");
  const shiftWeekList = document.getElementById("shiftWeekList");
  if(!shiftValue) return;

  if(!currentUser || !currentUser.username){
    shiftValue.textContent="--";
    if(shiftWeekList){
      shiftWeekList.innerHTML='<div class="shift-week-row"><span>No user</span><span>--</span></div>';
    }
    if(shiftBoxList){
      shiftBoxList.innerHTML='<div class="shift-week-row"><span>No user</span><span>--</span></div>';
    }
    return;
  }

  shiftValue.textContent="...";
  if(shiftWeekList){
    shiftWeekList.innerHTML='<div class="shift-week-row"><span>Loading...</span><span>--</span></div>';
  }
  if(shiftBoxList){
    shiftBoxList.innerHTML='<div class="shift-week-row"><span>Loading...</span><span>--</span></div>';
  }

const todayShift = await getTodayShift(currentUser.username);
const weeklyShift = await getWeeklyShift(currentUser.username);
const todayDate = todayString();

revealTodayShift(todayShift);

const currentWeekRows = weeklyShift.slice(0,7).map(day => `
  <div class="shift-week-row ${day.date === todayDate ? 'today' : ''}">
    <span>${day.label}<small>${day.dateLabel || day.date || ''}</small></span>
    <span>${day.shift}</span>
  </div>
`).join("");

const previousWeekRows = weeklyShift.slice(7,14).map(day => `
  <div class="shift-week-row ${day.date === todayDate ? 'today' : ''}">
    <span>${day.label}<small>${day.dateLabel || day.date || ''}</small></span>
    <span>${day.shift}</span>
  </div>
`).join("");

const shiftRowsHtml = `
  <div class="shift-week-section">
    <div class="shift-week-section-title">Current Schedule</div>
    <div class="shift-week-days">${currentWeekRows}</div>
  </div>

  <div class="shift-week-section">
    <div class="shift-week-section-title">Next Schedule</div>
    <div class="shift-week-days">${previousWeekRows}</div>
  </div>
`;

if(shiftWeekList){
  shiftWeekList.innerHTML = shiftRowsHtml;
}

if(shiftBoxList){
  shiftBoxList.innerHTML = shiftRowsHtml;
}
}
async function getShiftByDate(username,dateValue){
  if(!username || !dateValue) return "--";

  try{
    const rows = await supabaseSelect("app_control","?select=key,value,updated_at");
    const userRef = getUserRefByUsername(username);
    const shift = getShiftFromRows(rows,userRef,dateValue);

    return shift || "Not Assigned";
  }catch(err){
    console.warn("Shift preview failed:",err);
    return "Not Assigned";
  }
}
function saveSession(user,permissions){
  localStorage.setItem("ebookUser",JSON.stringify(user));
  localStorage.setItem("ebookPermissions",JSON.stringify(permissions));
}
function animateBrandWelcome(user){
  if(typeof loadEmployeeHr==='function') loadEmployeeHr();
  if(!brandTitle) return;
  brandTitle.classList.remove("typing-title");
  brandTitle.textContent="NEWTEL eBook Portal";
}
function saveProjectLaunch(projectId){
  localStorage.setItem("ebookProjectLaunch",JSON.stringify({
    projectId:projectId,
    username:currentUser ? currentUser.username : "",
    launchedAt:Date.now(),
    source:"ebook",
    token:crypto.randomUUID ? crypto.randomUUID() : String(Date.now())
  }));
}


function loadSession(){
  try{
    currentUser=JSON.parse(localStorage.getItem("ebookUser"));
    allowedProjectIds=JSON.parse(localStorage.getItem("ebookPermissions")) || [];
  }catch(e){
    currentUser=null;
    allowedProjectIds=[];
  }
}

function clearSession(){
  if(typeof resetEmployeeHr==='function') resetEmployeeHr();
  clearAuthSession();
  localStorage.removeItem("ebookUser");
  localStorage.removeItem("ebookPermissions");
  localStorage.removeItem("ebookProjectLaunch");
  localStorage.removeItem("knowledgeAgentName");
  localStorage.removeItem("knowledgeAgentUsername");
  localStorage.removeItem("knowledgeAgentRole");
  localStorage.removeItem("knowledgeAttendanceStatus");
  localStorage.removeItem("knowledgeAttendanceLastTick");
  sessionStorage.removeItem("knowledgeAttendanceSessionId");
  sessionStorage.removeItem("knowledgeAttendanceLoginTime");
  currentUser=null;
  allowedProjectIds=[];
  syncPortalChrome();
}

function showLoginScreen(message=""){
  grid.innerHTML="";
  if(document.getElementById("currentKpiValue")) document.getElementById("currentKpiValue").textContent="--";
  document.getElementById("shiftValue").textContent="--";
  if(swapBox) swapBox.hidden=true;
  if(shiftBox) shiftBox.hidden=true;
  if(agentKpiBox) agentKpiBox.hidden=true;
  currentAgentKpi=null;
  currentAgentKpiHistory=[];
  if(swapPreview) swapPreview.hidden=true;
  if(swapList) swapList.innerHTML="";
  if(swapTargetUser) swapTargetUser.innerHTML='<option value="">Select agent</option>';
  loginPassword.value="";
  loginUsername.value="";
  loginBtn.disabled=false;
  loginBtn.textContent="Sign In";
  loginError.textContent=message;
  loginScreen.classList.remove("login-exit");
  loginScreen.classList.remove("hide");
  document.body.classList.remove("portal-enter");
  document.body.classList.remove("ebook-authenticated");
  setTimeout(()=>loginUsername.focus(),80);
}

function hideLoginScreenAnimated(){
  if(!loginScreen || loginScreen.classList.contains("hide")) return;
  document.body.classList.add("portal-enter");
  loginScreen.classList.add("login-exit");

  setTimeout(()=>{
    loginScreen.classList.add("hide");
    loginScreen.classList.remove("login-exit");
    showAgentWelcome();
    setTimeout(()=>document.body.classList.remove("portal-enter"),80);
  },420);
}

function showAgentWelcome(){
  if(!agentWelcomeToast || !currentUser) return;
  const name=cleanValue(currentUser.full_name || currentUser.username) || "Agent";

  if(agentWelcomeTimer) clearTimeout(agentWelcomeTimer);
  agentWelcomeToast.textContent=`Welcome, ${name}`;
  agentWelcomeToast.classList.remove("show");
  requestAnimationFrame(()=>agentWelcomeToast.classList.add("show"));
  agentWelcomeTimer=setTimeout(()=>agentWelcomeToast.classList.remove("show"),2600);
}

function logoutToLogin(message=""){
  if(window.LiveTracking) window.LiveTracking.logout("logout");
  clearSession();
  showLoginScreen(message);
}

function cleanValue(value){
  return String(value || "").trim();
}

function cleanLower(value){
  return cleanValue(value).toLowerCase();
}
function getBiometricLabel(){
  const ua = navigator.userAgent || "";
  const platform = navigator.platform || "";
  const device = ua + " " + platform;

  if(/iPhone|iPad/i.test(device)) return "Face ID";
  if(/Mac/i.test(device)) return "Touch ID / Passkey";
  if(/Android/i.test(device)) return "Fingerprint";
  if(/Windows/i.test(device)) return "Windows Hello";
  return "Passkey";
}

function getPasskeyStorageKey(username){
  return "ebookPasskeyEnabled_" + cleanLower(username || "unknown");
}

function hasLocalPasskeyEnabled(){
  return Boolean(currentUser && currentUser.username && localStorage.getItem(getPasskeyStorageKey(currentUser.username)) === "true");
}

function markLocalPasskeyEnabled(username){
  if(!username) return;
  localStorage.setItem(getPasskeyStorageKey(username),"true");
}

function updatePasskeyLabels(){
  const label = getBiometricLabel();
  if(passkeyLoginBtn) passkeyLoginBtn.textContent = `Sign in with ${label}`;

  if(enablePasskeyMain){
    if(hasLocalPasskeyEnabled()){
      enablePasskeyMain.style.display = "none";
      enablePasskeyMain.disabled = true;
      enablePasskeyMain.classList.remove("passkey-enabled");
      return;
    }

    enablePasskeyMain.style.display = "";
    enablePasskeyMain.textContent = `Enable ${label}`;
    enablePasskeyMain.disabled = false;
    enablePasskeyMain.classList.remove("passkey-enabled");
  }
}

function supportsPasskey(){
  return Boolean(window.PublicKeyCredential && navigator.credentials);
}

function getPasskeyDomainWarning(){
  const host = window.location.hostname;
  const protocol = window.location.protocol;

  if(host === "127.0.0.1" || host === "0.0.0.0"){
    return "Face ID / Touch ID is unavailable on 127.0.0.1. Open this page on localhost:5500 or HTTPS.";
  }

  if(protocol !== "https:" && host !== "localhost"){
    return "Face ID / Touch ID requires HTTPS or localhost.";
  }

  return "";
}

function bufferToBase64Url(buffer){
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");
}

function base64UrlToBuffer(value){
  const base64 = String(value || "").replace(/-/g,"+").replace(/_/g,"/");
  const padded = base64 + "=".repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++) bytes[i] = binary.charCodeAt(i);
  return bytes.buffer;
}

function randomChallenge(){
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytes;
}

async function loadPasskeyRows(){
  try{
    return await supabaseSelect("passkeys","?select=*&order=created_at.desc");
  }catch(err){
    console.warn("Passkeys table not ready:",err);
    return [];
  }
}

async function enablePasskeyForCurrentUser(){
  const domainWarning = getPasskeyDomainWarning();
  if(domainWarning){
    alert(domainWarning);
    return;
  }

  if(!supportsPasskey()){
    alert("This browser does not support Face ID / Fingerprint sign in.");
    return;
  }

  if(!currentUser || !currentUser.username){
    alert("Sign in first, then enable Face ID / Fingerprint.");
    return;
  }

  const label = getBiometricLabel();

  try{
    const encoder = new TextEncoder();
    const credential = await navigator.credentials.create({
      publicKey:{
        challenge:randomChallenge(),
        rp:{name:"NEWTEL eBook"},
        user:{
          id:encoder.encode(String(currentUser.id || currentUser.username)).slice(0,64),
          name:currentUser.username,
          displayName:currentUser.full_name || currentUser.username
        },
        pubKeyCredParams:[
          {type:"public-key",alg:-7},
          {type:"public-key",alg:-257}
        ],
        authenticatorSelection:{
          residentKey:"preferred",
          requireResidentKey:false,
          userVerification:"preferred"
        },
        timeout:60000,
        attestation:"none"
      }
    });

    const credentialId = bufferToBase64Url(credential.rawId);
    const existing = await supabaseSelect("passkeys","?select=id,credential_id&credential_id=eq." + encodeURIComponent(credentialId));

    if(existing && existing.length){
      markLocalPasskeyEnabled(currentUser.username);
      updatePasskeyLabels();
      alert(`${label} is already enabled on this device.`);
      return;
    }

    await supabaseInsert("passkeys",{
      username:currentUser.username,
      display_name:currentUser.full_name || currentUser.username,
      credential_id:credentialId,
      device_type:label,
      created_at:new Date().toISOString()
    });

    markLocalPasskeyEnabled(currentUser.username);
    updatePasskeyLabels();
    alert(`${label} enabled successfully.`);
  }catch(err){
    console.error("Passkey setup failed:",err);
    const errorName = err && err.name ? err.name : "Error";
    const errorMessage = err && err.message ? err.message : "Setup was cancelled or this device has no available biometric/passkey method.";
    alert(`${label} setup failed: ${errorName} - ${errorMessage}`);
  }
}

async function loginWithPasskey(){
  if(ebookSystemClosed) return;
  loginError.textContent = "";

  const domainWarning = getPasskeyDomainWarning();
  if(domainWarning){
    loginError.textContent = domainWarning;
    return;
  }

  if(!supportsPasskey()){
    loginError.textContent = "This browser does not support Face ID / Fingerprint sign in.";
    return;
  }

  try{
    const rows = await loadPasskeyRows();

    if(!rows.length){
      throw new Error("No Face ID / Fingerprint is enabled yet. Sign in with password first, then enable it.");
    }

    const assertion = await navigator.credentials.get({
      publicKey:{
        challenge:randomChallenge(),
        allowCredentials:rows.map(row => ({
          type:"public-key",
          id:base64UrlToBuffer(row.credential_id)
        })),
        userVerification:"preferred",
        timeout:60000
      }
    });

    const credentialId = bufferToBase64Url(assertion.rawId);
    const passkeyRow = rows.find(row => row.credential_id === credentialId);

    if(!passkeyRow || !passkeyRow.username){
      throw new Error("Passkey is not linked to a user.");
    }

    const users = await supabaseSelect(
      "trainer_users",
      "?select=id,full_name,username,role,active&username=eq." + encodeURIComponent(passkeyRow.username)
    );

    const data = (users || []).find(user => cleanLower(user.username) === cleanLower(passkeyRow.username));

    if(!data || data.active === false){
      throw new Error("This account is disabled or missing.");
    }

    const permissions = await resolvePortalProjectPermissions(data);

    if(!permissions.length){
      throw new Error("No project access assigned.");
    }

    currentUser={
      id:data.id,
      full_name:data.full_name || data.username,
      username:data.username,
      role:data.role || "agent"
    };

    allowedProjectIds=permissions;
    saveSession(currentUser,allowedProjectIds);
    if(salesHubClient&&routeRoleToWorkspace(currentUser))return;

    markLocalPasskeyEnabled(currentUser.username);
    updatePasskeyLabels();

    await supabaseUpdate("passkeys","credential_id",credentialId,{
      last_used_at:new Date().toISOString()
    });

    updatePasskeyLabels();
    hideLoginScreenAnimated();
    renderProjects();
    renderUserShift();
    loadCurrentAgentKpi();
    startAgentUcmStatus();
    loadMySwapRequests();
    animateBrandWelcome(currentUser);
  }catch(err){
    console.error("Passkey login failed:",err);
    loginError.textContent = err.message || "Face ID / Fingerprint login failed.";
  }
}
function showSwapMessage(message,isError=false){
  if(!swapMessage) return;
  swapMessage.textContent=message || "";
  swapMessage.classList.toggle("error",!!isError);
}


function getSwapStatusText(status,isSender){
  const cleanStatus = cleanLower(status || "pending_agent");

  if(cleanStatus === "pending_agent"){
    return isSender ? "Waiting for agent" : "Needs your response";
  }

  if(cleanStatus === "agent_approved") return "Waiting for Admin";
  if(cleanStatus === "agent_rejected") return "Rejected by agent";
  if(cleanStatus === "approved") return "Approved";
  if(cleanStatus === "rejected") return "Rejected by Admin";

  return cleanStatus;
}

async function loadSwapAgents(){
  if(!currentUser || !currentUser.username || !swapTargetUser) return;

  try{
    const users = await supabaseSelect("trainer_users","?select=id,username,full_name,active,role&order=full_name.asc");
    const currentUsername = cleanLower(currentUser.username);

    const agents = (users || [])
      .filter(user => cleanLower(user.username) !== currentUsername)
      .filter(user => user.active !== false)
      .filter(user => (user.role || "agent") !== "admin");

    swapAgentCache = agents.map(user => ({
      id:user.id,
      username:user.username,
      full_name:user.full_name || user.username,
      role:user.role || "agent"
    }));

    swapTargetUser.innerHTML =
      '<option value="">Select agent</option>' +
      swapAgentCache.map(user => {
        const label = cleanValue(user.full_name || user.username);
        return `<option value="${user.username}">${label} — ${user.username}</option>`;
      }).join("");
  }catch(err){
    console.error("Swap agents load failed:",err);
    swapAgentCache=[];
    swapTargetUser.innerHTML = '<option value="">Could not load agents</option>';
  }
}

function openSwapRequestBox(){
  if(!swapBox) return;

  swapBox.hidden=false;
  swapBox.classList.remove("panel-exit");
  void swapBox.offsetWidth;
  swapBox.classList.add("panel-enter");
  loadSwapAgents();
  updateSwapPreview();
  loadMySwapRequests();
  updateSwapStepper();
  swapBox.scrollIntoView({behavior:"smooth",block:"center"});
}

function closeSwapRequestBox(){
  if(!swapBox) return;
  animatePanelClose(swapBox);
  showSwapMessage("");
  if(swapPreview) swapPreview.hidden=true;
}

async function sendSwapRequest(){
  if(!currentUser || !currentUser.username){
    return showSwapMessage("Please sign in first.",true);
  }

  const target=cleanValue(swapTargetUser ? swapTargetUser.value : "");
  const dateValue=cleanValue(swapDate ? swapDate.value : "");
  const reason=cleanValue(swapReason ? swapReason.value : "");

  if(!target) return showSwapMessage("Select the agent you want to swap with.",true);
  if(!dateValue) return showSwapMessage("Select a day from the weekly schedule.",true);
  if(cleanLower(target) === cleanLower(currentUser.username)){
    return showSwapMessage("You cannot swap with yourself.",true);
  }
  const requestKey=`${cleanLower(currentUser.username)}|${cleanLower(target)}|${dateValue}`;
  if(lastSuccessfulSwapKey===requestKey)return showSwapMessage("This swap request was already sent.",true);

  if(sendSwapBtn){
    sendSwapBtn.disabled=true;
    sendSwapBtn.textContent="Sending...";
  }

  try{
    const schedules=await supabaseSelect("app_control","?select=key,value");
    const mine=getShiftFromRows(schedules,currentUser,dateValue);
    const theirs=getShiftFromRows(schedules,getUserRefByUsername(target),dateValue);
    if(!mine||!theirs)throw new Error("Both agents must have saved shifts for this day.");
    if(isSwapOffShift(mine)||isSwapOffShift(theirs))throw new Error("OFF days cannot be swapped. Choose a working day for both agents.");
    const duplicates=await supabaseSelect("shift_swap_requests",`?select=id,status&requester_username=eq.${encodeURIComponent(currentUser.username)}&target_username=eq.${encodeURIComponent(target)}&swap_date=eq.${encodeURIComponent(dateValue)}&status=in.(pending_agent,agent_approved,pending)`);
    if(duplicates?.length)throw new Error("A pending request already exists for this agent and date.");
    await supabaseInsert("shift_swap_requests",{
      requester_username:currentUser.username,
      target_username:target,
      swap_date:dateValue,
      status:"pending_agent",
      reason:reason || null
    });

    if(swapReason) swapReason.value="";
    lastSuccessfulSwapKey=requestKey;
    showSwapMessage("Swap request sent to the selected agent first.");
    updateSwapStepper("sent");
    await loadMySwapRequests();
  }catch(err){
    console.error("Swap request failed:",err);
    showSwapMessage("Could not send swap request: " + err.message,true);
  }finally{
    if(sendSwapBtn){
      sendSwapBtn.disabled=false;
      sendSwapBtn.innerHTML="<span>Send Request</span>";
    }
  }
}

async function respondToSwapRequest(id,decision){
  const approved = decision === "approve";

  try{
    await supabaseUpdate("shift_swap_requests","id",id,{
      status:approved ? "agent_approved" : "agent_rejected",
      target_responded_at:new Date().toISOString()
    });

    showSwapMessage(
      approved
        ? "You accepted the swap. It has been sent to Admin."
        : "You rejected the swap."
    );

    await loadMySwapRequests();
  }catch(err){
    console.error("Swap response failed:",err);
    showSwapMessage("Could not update swap request: " + err.message,true);
  }
}

async function loadMySwapRequests(){
  if(!swapList || !currentUser || !currentUser.username) return;

  try{
    const user = encodeURIComponent(currentUser.username);
    // The Cloudflare REST adapter supports simple filters, not PostgREST `or`.
    const [sent,received]=await Promise.all([
      supabaseSelect("shift_swap_requests",`?select=*&requester_username=eq.${user}&order=created_at.desc`),
      supabaseSelect("shift_swap_requests",`?select=*&target_username=eq.${user}&order=created_at.desc`)
    ]);
    const requests=Array.from(new Map([...sent,...received].map(item=>[item.id,item])).values())
      .sort((a,b)=>String(b.created_at||"").localeCompare(String(a.created_at||"")));

    if(!requests || !requests.length){
      swapList.innerHTML =
        '<div class="swap-item"><div><strong>No swap requests yet.</strong><small>Sent and received swap requests will appear here.</small></div><span class="swap-status">NEW</span></div>';
      return;
    }

    swapList.innerHTML = requests.map(item => {
      const status = cleanLower(item.status || "pending_agent");
      const safeStatus=["pending_agent","agent_approved","agent_rejected","approved","rejected"].includes(status)?status:"pending_agent";
      const isSender = cleanLower(item.requester_username) === cleanLower(currentUser.username);
      const isReceiver = cleanLower(item.target_username) === cleanLower(currentUser.username);
      const otherAgent = isSender ? item.target_username : item.requester_username;
      const direction = isSender ? "Sent to" : "Received from";
      const note = item.reason ? `Note: ${item.reason}` : "No note";
      const adminNote = item.admin_note ? ` | Admin: ${item.admin_note}` : "";

      const actions = isReceiver && status === "pending_agent"
        ? `<div class="swap-actions">
             <button type="button" class="swap-accept" data-swap-id="${kpiEscape(item.id)}" data-swap-decision="approve">Accept</button>
             <button type="button" class="swap-reject" data-swap-id="${kpiEscape(item.id)}" data-swap-decision="reject">Reject</button>
           </div>`
        : `<span class="swap-status ${safeStatus}">${kpiEscape(getSwapStatusText(status,isSender))}</span>`;

      return `
        <div class="swap-item">
          <div>
            <strong>${kpiEscape(direction)} ${kpiEscape(otherAgent)} — ${kpiEscape(item.swap_date || "-")}</strong>
            <small>${kpiEscape(note)}${kpiEscape(adminNote)}</small>
          </div>
          ${actions}
        </div>
      `;
    }).join("");
  }catch(err){
    console.error("My swap requests load failed:",err);
    swapList.innerHTML =
      `<div class="swap-item"><div><strong>Swap history is temporarily unavailable.</strong><small>Check your connection and try again.</small></div><button class="swap-retry" type="button" data-retry-swap>Try again</button></div>`;
  }
}

function isSwapOffShift(value){return ["off","day off","اوف","أوف"].includes(cleanLower(value))}
async function updateSwapPreview(){
  if(!swapWeekCompare||!swapDate)return;
  const target=cleanValue(swapTargetUser?.value);
  if(!currentUser?.username||!target){swapDate.value="";swapWeekCompare.innerHTML='<div class="swap-week-empty">Choose an agent to compare both weekly schedules.</div>';return}
  swapDate.value="";
  swapWeekCompare.innerHTML='<div class="swap-week-empty">Loading weekly schedules…</div>';
  try{
    const rows=await supabaseSelect("app_control","?select=key,value,updated_at");
    const targetRef=getUserRefByUsername(target),targetUser=targetRef?.username||target;
    const agent=swapAgentCache.find(item=>cleanLower(item.username)===cleanLower(target));
    const targetName=cleanValue(agent?.full_name||target)||"Selected agent";
    const today=new Date();today.setHours(12,0,0,0);
    const days=Array.from({length:7},(_,index)=>{const date=new Date(today);date.setDate(today.getDate()+index);const iso=`${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;return{iso,label:date.toLocaleDateString("en-US",{weekday:"short"}),mine:getShiftFromRows(rows,currentUser,iso)||"Off",theirs:getShiftFromRows(rows,targetRef||targetUser,iso)||"Off"}});
    swapWeekCompare.innerHTML=`<p>OFF days cannot be swapped. Both agents must be working.</p><div class="swap-week-head"><span>Day</span><span>Your shift</span><span>${kpiEscape(targetName)}</span></div>${days.map(day=>`<button class="swap-week-day" type="button" data-swap-day="${day.iso}" ${isSwapOffShift(day.mine)||isSwapOffShift(day.theirs)?'disabled title="OFF days cannot be swapped"':''}><span class="day-name">${day.label}</span><span>${kpiEscape(day.mine)}</span><span>${kpiEscape(day.theirs)}</span></button>`).join("")}`;
  }catch(err){
    console.error("Weekly swap comparison failed:",err);
    swapWeekCompare.innerHTML='<div class="swap-week-empty">Weekly schedules could not be loaded. Try selecting the agent again.</div>';
  }
}

function permissionIsAllowed(row){
  const raw = row.is_allowed ?? row.allowed ?? row.has_access ?? row.access ?? row.enabled;
  if(raw === undefined || raw === null) return true;
  if(raw === true || raw === 1) return true;
  if(typeof raw === "string"){
    const value = raw.trim().toLowerCase();
    return value === "true" || value === "yes" || value === "1" || value === "allowed" || value === "enable" || value === "enabled";
  }
  return false;
}

function getPermissionProjectId(row){
  const value = row.project_id || row.project || row.projectId || row.project_key || row.project_name || row.ebook_project || row.ebook_project_id || row.client || row.client_id;
  if(!value) return "";

  const cleaned = cleanLower(value);
  const portalAliases = ["ebook","ebook_portal","ebook portal","new book","newbook","new tel ebook portal"];
  if(portalAliases.includes(cleaned)) return "ebook_portal";
  const match = projects.find(project =>
    cleanLower(project.id) === cleaned ||
    cleanLower(project.name) === cleaned ||
    cleanLower(project.tag) === cleaned
  );

  return match ? match.id : cleaned;
}

function getPermissionOwnerValues(row){
  return [
    row.username,
    row.agent_username,
    row.user_name,
    row.trainer_username,
    row.employee_username,
    row.agent,
    row.agent_user,
    row.user,
    row.full_name,
    row.agent_name,
    row.name,
    row.trainer_name,
    row.employee_name,
    row.user_id,
    row.trainer_user_id,
    row.trainer_id,
    row.agent_id,
    row.employee_id,
    row.id_user
  ].filter(value => value !== undefined && value !== null).map(value => cleanLower(value));
}

function rowBelongsToCurrentUser(row,username,userId,fullName){
  const wanted = [username,userId,fullName]
    .filter(value => value !== undefined && value !== null && cleanValue(value))
    .map(value => cleanLower(value));

  if(!wanted.length) return false;

  const owners = getPermissionOwnerValues(row);
  return wanted.some(value => owners.includes(value));
}

function getWideProjectPermissions(row){
  const allowed=[];

  projects.forEach(project => {
    const possibleKeys = [
      project.id,
      cleanLower(project.id),
      project.name,
      cleanLower(project.name),
      project.tag,
      cleanLower(project.tag),
      project.id + "_allowed",
      project.id + "_access",
      "allow_" + project.id,
      "access_" + project.id,
      "project_" + project.id
    ];

    const key = possibleKeys.find(item => Object.prototype.hasOwnProperty.call(row,item));
    if(key && permissionIsAllowed({is_allowed:row[key]})){
      allowed.push(project.id);
    }
  });

  return allowed;
}

async function getPermissions(username,userId="",fullName=""){
  if(!username && !userId && !fullName) return [];

  const rows = await supabaseSelect("ebook_permissions","?select=*");
  const matchingRows = (rows || []).filter(row => rowBelongsToCurrentUser(row,username,userId,fullName));

  const allowedProjects = new Set();

  matchingRows.forEach(row => {
    const rowProject = getPermissionProjectId(row);
    const hasRowProject = Boolean(rowProject);

    if(hasRowProject && permissionIsAllowed(row)){
      allowedProjects.add(rowProject);
    }

    getWideProjectPermissions(row).forEach(projectId => allowedProjects.add(projectId));
  });

  // eBook Portal access is valid on its own. It lets an agent sign in and
  // view schedules without silently granting access to any project page.
  return Array.from(allowedProjects).filter(projectId =>
    projectId === "ebook_portal" || projects.some(project => project.id === projectId)
  );
}

async function resolvePortalProjectPermissions(user){
  salesHubReminders=0;
  salesHubClient=false;
  let hasSalesAccess=false;
  try{
    const token=await getValidEbookAuthToken();
    if(token){
      const response=await fetch(SUPABASE_URL+"/functions/v1/sales-hub/me",{headers:{Authorization:"Bearer "+token},signal:AbortSignal.timeout(3000)});
      if(response.ok){
        const sales=await response.json();
        if(String(sales.member?.profile_id)===String(user.id)){
          salesHubReminders=sales.reminders||0;
          salesHubClient=sales.member.role==="client";
          hasSalesAccess=true;
        }
      }
    }
  }catch{}
  if(salesHubClient)return ["sales_hub"];
  const permissions=cleanLower(user.role)==="admin"
    ? ["ebook_portal",...projects.filter(project=>project.id!=="sales_hub").map(project=>project.id)]
    : mergeRoleProjectPermissions(await getPermissions(user.username,user.id,user.full_name),user.role).filter(id=>id!=="sales_hub");
  if(hasSalesAccess)permissions.push("sales_hub");
  return permissions;
}
let salesHubReminders=0;
let salesHubClient=false;

async function loginAccountingFromEbook(username,password){
  try{
    const user=await AccountingPortal.signIn(username,password);
    currentUser=user;
    allowedProjectIds=["accounting"];
    NewTelLoginGuard.reset("ebook");
    loginPassword.value="";
    return routeRoleToWorkspace(user);
  }catch(error){
    if(error.status===401||error.status===403)return false;
    throw error;
  }
}

async function login(){
  const loginAttempt=NewTelLoginGuard.canAttempt("ebook");
  if(!loginAttempt.allowed){loginError.textContent=loginAttempt.message;return}
  if(ebookSystemClosed){
    loginError.textContent="System temporarily closed. Please try again later.";
    return;
  }
  loginError.textContent="";

  const username=cleanValue(loginUsername.value);
  const password=cleanValue(loginPassword.value);

  if(!username || !password){
    loginError.textContent="Enter username and password.";
    return;
  }

  loginBtn.disabled=true;
  loginBtn.textContent="Signing in...";

  try{
    let authResult;
    try{
      authResult=await supabaseAuthSignIn(getAuthEmailForUsername(username),password);
    }catch(authError){
      if([400,401].includes(authError.status)&&await loginAccountingFromEbook(username,loginPassword.value))return;
      const failure=NewTelLoginGuard.registerFailure("ebook");
      loginError.textContent=failure.message || "Invalid username or password.";
      loginBtn.disabled=false;
      loginBtn.textContent="Sign In";
      return;
    }

    AccountingAuth.clear();
    saveAuthSession(authResult);
    const users=await supabaseSelect(
      "trainer_users",
      "?select=id,full_name,username,role,active,auth_user_id&auth_user_id=eq."+encodeURIComponent(authResult.user.id)+"&limit=1"
    );
    const data=(users||[])[0];
    if(!data||cleanLower(data.auth_user_id)!==cleanLower(authResult.user.id)){
      clearAuthSession();
      throw new Error("This authentication account is not linked to an employee profile.");
    }

    if(data.active === false){
      clearAuthSession();
      loginError.textContent="Your account is disabled. Please contact Admin.";
      loginBtn.disabled=false;
      loginBtn.textContent="Sign In";
      return;
    }

    const permissions = await resolvePortalProjectPermissions(data);

    if(!permissions.length){
      clearAuthSession();
      console.warn("No matching ebook permissions for user:",data);
      loginError.textContent="No project access assigned. Check ebook_permissions row for this user.";
      loginBtn.disabled=false;
      loginBtn.textContent="Sign In";
      return;
    }

    currentUser={
      id:data.id,
      full_name:data.full_name || data.username,
      username:data.username,
      role:data.role || "agent"
    };
    NewTelLoginGuard.reset("ebook");

    allowedProjectIds=permissions;
    saveSession(currentUser,allowedProjectIds);

    if(routeRoleToWorkspace(currentUser))return;

    hideLoginScreenAnimated();
    renderProjects();
    renderUserShift();
    loadCurrentAgentKpi();
    loadMySwapRequests();
    animateBrandWelcome(currentUser);

    loginBtn.disabled=false;
    loginBtn.textContent="Sign In";
  }catch(err){
    console.error("Login failed:",err);
    loginError.textContent=err.message || "Login failed.";
    loginBtn.disabled=false;
    loginBtn.textContent="Sign In";
  }
}
function canOpenProject(projectId){
  if(!currentUser)return false;
  if(projectId==="sales_hub")return allowedProjectIds.includes(projectId);
  if(projectId==="quality_calls"&&!['trainer','quality','admin'].includes(cleanLower(currentUser.role)))return false;
  return cleanLower(currentUser.role) === "admin" || allowedProjectIds.includes(projectId);
}
function renderProjects(){
  syncPortalChrome();
  const phoneLocked = applyPhoneKnowledgeLock();
  const visibleProjects=cleanLower(currentUser?.role) === "admin"
    ? projects.filter(p=>p.id!=="sales_hub"||allowedProjectIds.includes(p.id))
    : projects.filter(p => allowedProjectIds.includes(p.id)&&(p.id!=="quality_calls"||['trainer','quality'].includes(cleanLower(currentUser?.role))));
  if(phoneLocked)return;

  // Portal-only users can use schedules without showing an empty project card.
  if(!visibleProjects.length){
    grid.innerHTML="";
    return;
  }

  const q=searchInput.value.trim().toLowerCase();
  grid.innerHTML="";

  visibleProjects.forEach((p,i)=>{
    const searchable=[p.name,p.desc,p.category,p.tag,...p.meta].join(" ").toLowerCase();
    if((q&&!searchable.includes(q))||(currentFilter!=="all"&&p.category!==currentFilter))return;

    const card=document.createElement("article");
    card.className=`resource-item resource-${p.id}`;
    card.style.setProperty("--accent",p.accent);
    card.style.setProperty("--soft",p.soft);
    card.style.setProperty("--shadow",p.shadow);
    const unread=getProjectNoticeUnread(p.id)?1:0;
    if(unread)card.classList.add("has-knowledge-updates");
    card.innerHTML=`<div class="resource-logo">${p.bgLogo ? `<img src="${kpiEscape(p.bgLogo)}" alt="${kpiEscape(p.name)} logo" loading="lazy" decoding="async">` : `<span>${kpiEscape(p.icon || "NT")}</span>`}</div><div class="resource-copy"><small>${kpiEscape(p.tag)}${unread?' · New update':''}${p.id==='sales_hub'&&salesHubReminders?' · '+salesHubReminders+' tasks due':''}</small><h3>${kpiEscape(p.name)}</h3>${p.desc?`<p>${kpiEscape(p.desc)}</p>`:''}</div><a class="resource-open" href="${kpiEscape(p.link)}" data-project="${kpiEscape(p.id)}">Open project <span>↗</span></a>`;
    grid.appendChild(card);
  });

  if(!grid.children.length){
    const hasQuery=Boolean(q||currentFilter!=="all"),title=hasQuery?"No matching knowledge":"No project access",message=hasQuery?"Try another keyword or clear the selected filter.":"Your account does not currently have access to any Knowledge project.",action=hasQuery?'<button class="resource-open" type="button" data-clear-project-search>Clear search</button>':'';
    grid.innerHTML=`<article class="resource-item"><div class="resource-copy"><small>Knowledge</small><h3>${title}</h3><p>${message}</p></div>${action}</article>`;
  }
}

let knowledgePortalNotices={};
function knowledgeNoticeSeenKey(project){return `newtel_knowledge_notice_seen_${currentUser?.username||'guest'}_${project}`}
function getProjectNoticeUnread(project){const notice=knowledgePortalNotices[project];return Boolean(notice?.id&&localStorage.getItem(knowledgeNoticeSeenKey(project))!==String(notice.id))}
function markProjectNoticeSeen(project){const notice=knowledgePortalNotices[project];if(notice?.id)localStorage.setItem(knowledgeNoticeSeenKey(project),String(notice.id))}
async function scanKnowledgeUpdates(){
  if(window.NewTelIdle?.isPaused())return;
  if(!currentUser?.username)return;
  try{
    const rows=await supabaseSelect('app_control','?select=key,value&key=in.(knowledge_notice_himma,knowledge_notice_saraya,knowledge_notice_icon7)');
    const next={};
    rows.forEach(row=>{const project=String(row.key||'').replace('knowledge_notice_','');try{next[project]=row.value?JSON.parse(row.value):null}catch(_){next[project]=null}});
    knowledgePortalNotices=next;
    renderProjects();
  }catch(error){console.warn('Knowledge notice scan failed',error)}
}

grid.addEventListener("click",async e=>{
  const clearSearch=e.target.closest("[data-clear-project-search]");
  if(clearSearch){searchInput.value="";currentFilter="all";filters.querySelectorAll(".filter").forEach(button=>button.classList.toggle("active",button.dataset.filter==="all"));renderProjects();searchInput.focus();return}
  const openBtn=e.target.closest(".open, .resource-open");

  if(!openBtn || !openBtn.dataset.project || projectNavigationPending)return;

  e.preventDefault();
  markProjectNoticeSeen(openBtn.dataset.project);
  const projectId=openBtn.dataset.project;
  const freshPermissions=await resolvePortalProjectPermissions(currentUser);
  allowedProjectIds=freshPermissions;
  saveSession(currentUser,allowedProjectIds);

  if(!canOpenProject(projectId)){
    alert("Access denied or expired.");
    renderProjects();
    return;
  }
  saveProjectLaunch(projectId);

  const targetUrl = new URL(openBtn.getAttribute("href"), window.location.href);
  targetUrl.searchParams.set("from","ebook");
  targetUrl.searchParams.set("project",projectId);

  projectNavigationPending=true;
  openBtn.classList.add("is-opening");
  openBtn.closest(".project")?.classList.add("is-opening");
  document.body.classList.add("project-leave");

  const reduceMotion=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  setTimeout(()=>{ window.location.href=targetUrl.href; },reduceMotion ? 120 : 330);
});
filters.addEventListener("click",e=>{
  const btn=e.target.closest(".filter"); if(!btn)return;
  document.querySelectorAll(".filter").forEach(x=>x.classList.remove("active"));
  btn.classList.add("active"); currentFilter=btn.dataset.filter; renderProjects();
});

searchInput.addEventListener("input",renderProjects);
document.getElementById("focusSearch")?.addEventListener("click",()=>searchInput.focus());
document.getElementById("openProjectsBtn")?.addEventListener("click",()=>{
  document.getElementById("projectsGrid").scrollIntoView({behavior:"smooth",block:"start"});
});
loginBtn.addEventListener("click",login);
if(passwordToggle){
  passwordToggle.addEventListener("click",()=>{
    const isVisible=loginPassword.type === "text";
    loginPassword.type=isVisible ? "password" : "text";
    passwordToggle.setAttribute("aria-pressed",String(!isVisible));
    passwordToggle.setAttribute("aria-label",isVisible ? "Show password" : "Hide password");
    loginPassword.focus({preventScroll:true});
  });
}
if(passkeyLoginBtn) passkeyLoginBtn.addEventListener("click",loginWithPasskey);
if(enablePasskeyMain) enablePasskeyMain.addEventListener("click",enablePasskeyForCurrentUser);loginPassword.addEventListener("keydown",e=>{if(e.key==="Enter")login();});
loginUsername.addEventListener("keydown",e=>{if(e.key==="Enter")loginPassword.focus();});
if(openSwapBox) openSwapBox.addEventListener("click",openSwapRequestBox);
if(currentKpiCard) currentKpiCard.addEventListener("click",()=>switchPortalPage("kpi"));
if(openHeroKpiDetails)openHeroKpiDetails.addEventListener("click",()=>switchPortalPage("kpi"));
if(agentKpiContent) agentKpiContent.addEventListener("click",event=>{
  const periodButton=event.target.closest("[data-kpi-period-index]");
  if(periodButton&&!periodButton.disabled){selectAgentKpiPeriod(periodButton.dataset.kpiPeriodIndex);return}
  const tab=event.target.closest("[data-kpi-tab]");
  if(tab)switchAgentKpiTab(tab.dataset.kpiTab);
});
if(agentKpiContent) agentKpiContent.addEventListener("change",event=>{
  if(event.target.id==="agentKpiMonthSelect")selectAgentKpiPeriod(event.target.value);
  if(event.target.id==="agentKpiDaySelect")showAgentKpiDay(event.target.value);
});
if(closeAgentKpi) closeAgentKpi.addEventListener("click",()=>{toggleAgentKpiBox(false);switchPortalPage("home")});
if(closeSwapBox) closeSwapBox.addEventListener("click",closeSwapRequestBox);
if(swapTargetUser) swapTargetUser.addEventListener("change",()=>{lastSuccessfulSwapKey="";updateSwapPreview();updateSwapStepper()});
if(swapDate) swapDate.addEventListener("change",()=>{lastSuccessfulSwapKey="";updateSwapPreview();updateSwapStepper()});
swapWeekCompare?.addEventListener("click",event=>{const day=event.target.closest("[data-swap-day]");if(!day)return;swapDate.value=day.dataset.swapDay||"";lastSuccessfulSwapKey="";swapWeekCompare.querySelectorAll("[data-swap-day]").forEach(row=>row.classList.toggle("selected",row===day));updateSwapStepper();showSwapMessage("")});
if(sendSwapBtn) sendSwapBtn.addEventListener("click",sendSwapRequest);
swapList?.addEventListener("click",event=>{const retry=event.target.closest("[data-retry-swap]");if(retry){retry.disabled=true;retry.textContent="Loading…";loadMySwapRequests();return}const button=event.target.closest("[data-swap-id][data-swap-decision]");if(button)respondToSwapRequest(button.dataset.swapId,button.dataset.swapDecision)});
portalSectionNav?.addEventListener("click",event=>{
  const button=event.target.closest("[data-portal-section]");if(!button)return;switchPortalPage(button.dataset.portalSection);
});
switchPortalPage("home",false);
document.getElementById("workspaceOpenKnowledge")?.addEventListener("click",()=>switchPortalPage("knowledge"));
portalProfileLogout?.addEventListener("click",()=>logoutConfirm?.classList.add("show"));

function closeLogoutConfirm(){logoutConfirm?.classList.remove("show")}
logoutBtn.addEventListener("click",()=>logoutConfirm?.classList.add("show"));
logoutCancel?.addEventListener("click",closeLogoutConfirm);
logoutConfirmBtn?.addEventListener("click",()=>{
  closeLogoutConfirm();
  logoutToLogin("You have been logged out.");
});
logoutConfirm?.addEventListener("click",event=>{if(event.target === logoutConfirm) closeLogoutConfirm()});
document.addEventListener("keydown",event=>{if(event.key === "Escape") closeLogoutConfirm()});
if(themeToggle) themeToggle.addEventListener("click",toggleTheme);

if(window.matchMedia){
  window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change",()=>{
    if(["auto","system"].includes(getSavedTheme())) applyTheme(getSavedTheme());
  });
}

let lastEbookLogoutSignal = "";
let lastEbookRefreshSignal = "";
let ebookSystemClosed = false;
let lastAutoAnswerSignature = "";

function getLocalIsoDate(){
  const date=new Date();
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}

function getLocalTimeValue(){
  const date=new Date();
  return `${String(date.getHours()).padStart(2,"0")}:${String(date.getMinutes()).padStart(2,"0")}`;
}

function formatAutoAnswerTime(value){
  if(!/^\d{2}:\d{2}$/.test(String(value||""))) return value || "--";
  const [hours,minutes]=value.split(":").map(Number);
  return new Date(2000,0,1,hours,minutes).toLocaleTimeString("en-US",{hour:"numeric",minute:"2-digit"});
}

function applyAutoAnswerSchedule(rows){
  const notice=document.getElementById("autoAnswerNotice");
  if(!notice) return;
  const today=getLocalIsoDate();
  const scheduleRow=(rows||[]).find(row=>row.key === "auto_answer_schedule_"+today);
  let config=null;
  try{if(scheduleRow?.value) config=JSON.parse(scheduleRow.value)}catch(_error){}
  const periods=Array.isArray(config?.periods)?config.periods:[];
  if(!config || config.enabled === false || !periods.length){
    notice.hidden=true;
    lastAutoAnswerSignature="";
    return;
  }
  const now=getLocalTimeValue();
  const activeIndex=periods.findIndex(period=>now>=period.start&&now<period.end);
  const isActive=activeIndex>=0;
  notice.hidden=false;
  notice.classList.toggle("active",isActive);
  document.getElementById("autoAnswerTitle").textContent=isActive?(config.message||"We are currently in an Auto Answer period."):"Today's Auto Answer schedule";
  document.getElementById("autoAnswerStatus").textContent=isActive?`Active now until ${formatAutoAnswerTime(periods[activeIndex].end)}`:"Auto Answer is not active right now.";
  document.getElementById("autoAnswerTimesList").innerHTML=periods.map((period,index)=>`<div class="auto-answer-time-row${index===activeIndex?' active':''}"><span>${index===activeIndex?'Active now':'Period '+(index+1)}</span><span>${formatAutoAnswerTime(period.start)} — ${formatAutoAnswerTime(period.end)}</span></div>`).join("");
  const signature=String(scheduleRow.updated_at||"")+"|"+scheduleRow.value+"|"+activeIndex;
  if(lastAutoAnswerSignature && signature!==lastAutoAnswerSignature && isActive && agentWelcomeToast){
    agentWelcomeToast.textContent=config.message||"We are currently in an Auto Answer period.";
    agentWelcomeToast.classList.add("show");
    window.setTimeout(()=>agentWelcomeToast.classList.remove("show"),5000);
  }
  lastAutoAnswerSignature=signature;
}

function applyEbookSystemStatus(status){
  const closed=cleanLower(status) === "closed";
  ebookSystemClosed=closed;
  if(loginBtn) loginBtn.disabled=closed;
  if(closed){
    if(currentUser) logoutToLogin("System temporarily closed. Please try again later.");
    else if(loginError) loginError.textContent="System temporarily closed. Please try again later.";
  }else if(loginError && loginError.textContent.includes("temporarily closed")){
    loginError.textContent="";
  }
}

async function watchAdminLogoutSignals(){
  if(window.NewTelIdle?.isPaused())return;
  if(!isSupabaseConfigured) return;

  try{
    const rows = await supabaseSelect("app_control","?select=key,value,updated_at");
    const systemSignal = (rows || []).find(row => row.key === "system_status");
    applyEbookSystemStatus(systemSignal?.value || "open");
    applyAutoAnswerSchedule(rows);
    if(ebookSystemClosed || !currentUser || !currentUser.username) return;
    const logoutSignal = (rows || []).find(row => row.key === "logout_user_" + currentUser.username);
    const refreshSignal = (rows || []).find(row => row.key === "force_refresh_all");

    if(logoutSignal && logoutSignal.value && !lastEbookLogoutSignal){
      lastEbookLogoutSignal = logoutSignal.value;
    } else if(logoutSignal && logoutSignal.value && logoutSignal.value !== lastEbookLogoutSignal){
      lastEbookLogoutSignal = logoutSignal.value;
      logoutToLogin("Your session was updated by Admin. Please sign in again.");
      return;
    }

    if(refreshSignal && refreshSignal.value && !lastEbookRefreshSignal){
      lastEbookRefreshSignal = refreshSignal.value;
    } else if(refreshSignal && refreshSignal.value && refreshSignal.value !== lastEbookRefreshSignal){
      lastEbookRefreshSignal = refreshSignal.value;
      window.dispatchEvent(new CustomEvent('newtel:content-update',{detail:{signal:refreshSignal.value}}));
      return;
    }
  }catch(err){
    console.warn("Admin logout signal check failed:",err);
  }
}

watchAdminLogoutSignals();
setInterval(()=>{if(!document.hidden)watchAdminLogoutSignals()},2*60*1000);

const autoAnswerViewButton=document.getElementById("autoAnswerViewButton");
const autoAnswerTimes=document.getElementById("autoAnswerTimes");
autoAnswerViewButton?.addEventListener("click",()=>{
  const willOpen=autoAnswerTimes?.hidden;
  if(autoAnswerTimes) autoAnswerTimes.hidden=!willOpen;
  autoAnswerViewButton.setAttribute("aria-expanded",String(!!willOpen));
});
document.addEventListener("click",event=>{
  if(!event.target.closest("#autoAnswerNotice")&&autoAnswerTimes&&!autoAnswerTimes.hidden){
    autoAnswerTimes.hidden=true;
    autoAnswerViewButton?.setAttribute("aria-expanded","false");
  }
});

(function(){
if("serviceWorker" in navigator){
  window.addEventListener("load",()=>{
    navigator.serviceWorker.register("service-worker.js").catch(err=>{
      console.warn("Service worker registration failed:",err);
    });
  });
}
})();

(async function init(){
applyPerformanceMode();
applyTheme();
updatePasskeyLabels();
applyPhoneKnowledgeLock();
startMobileUpdateWatcher();
  if(!isSupabaseConfigured){
    logoutToLogin("Backend URL / Key is missing.");
    return;
  }

  try{
    const accountingUser=await AccountingPortal.restore();
    if(accountingUser){
      currentUser=accountingUser;
      allowedProjectIds=["accounting"];
      if(routeRoleToWorkspace(accountingUser))return;
    }
  }catch(error){
    console.warn("Accounting session could not be restored:",error.message);
  }
  loadSession();

  if(currentUser && currentUser.username){
    try{
      const freshPermissions = await resolvePortalProjectPermissions(currentUser);

      if(freshPermissions.length){
        allowedProjectIds = freshPermissions;
        saveSession(currentUser,allowedProjectIds);
        if(routeRoleToWorkspace(currentUser))return;
        updatePasskeyLabels();
        loginScreen.classList.add("hide");
        renderProjects();
        renderUserShift();
        loadCurrentAgentKpi();
        startAgentUcmStatus();
        loadMySwapRequests();
        animateBrandWelcome(currentUser);
        return;
      }
    }catch(err){
      console.error("Session permission check failed:",err);
    }
  }

  logoutToLogin("");
})();
