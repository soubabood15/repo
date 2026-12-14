(() => {
  const base='https://trainer-kb.alisoub60.workers.dev';
  const apiKey='sb_publishable_NB_aYGgJ7o8RB1ddYWSIOA_Gwj39mfs';
  const byId=id=>document.getElementById(id);
  const fromAdmin=new URLSearchParams(location.search).get('from')==='admin';
  const evaluationForm=byId('chatEvaluationForm'),filters=byId('chatFilters');
  const columns=[
    ['ticket_number','TICKET NUMBER'],
    ['opened_at','FIRST OPENED DATE'],
    ['first_response_at','FIRST RESPONSE TIME'],
    ['mistake','Mistake'],
    ['mistake_type','type of mistake'],
    ['customer_suggestions','CUSTOMER SUGGESTIONS'],
    ['contact_category','فئة المتواصل'],
    ['notes','Notes'],
    ['employee_name','Employee']
  ];
  let auth,offset=0,listVersion=0,appliedDates={};

  if(fromAdmin){
    byId('qualityBack').href='kb_admin.html';
    byId('qualityBack').textContent='Back to Admin';
  }
  for(const [,label] of columns){
    const header=document.createElement('th');
    header.scope='col';
    header.textContent=label;
    byId('chatColumns').append(header);
  }

  async function connect(){
    if(!window.supabase)throw new Error('Could not load sign-in. Refresh the page to retry.');
    auth=window.supabase.createClient(base,apiKey,{
      auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:fromAdmin?'newtel-admin-auth':'newtel-quality-auth'}
    }).auth;
    const {data}=await auth.getSession();
    if(data.session)return;
    let shared;
    try{shared=JSON.parse(localStorage.getItem('ebookAuthSession')||'null')}catch{}
    if(!shared?.access_token||!shared.refresh_token)throw new Error('Sign in to continue.');
    const {error}=await auth.setSession(shared);
    if(error)throw error;
  }

  async function request({params={},entry}={}){
    const {data,error}=await auth.getSession();
    if(error||!data.session)throw new Error('Your session expired. Sign in again.');
    const response=await fetch(base+'/functions/v1/quality-chat-evaluations?'+new URLSearchParams(params),{
      method:entry?'POST':'GET',
      headers:{Authorization:'Bearer '+data.session.access_token,...(entry?{'Content-Type':'application/json'}:{})},
      body:entry?JSON.stringify(entry):undefined
    });
    const result=await response.json();
    if(!response.ok)throw new Error(result.message||'Could not complete the request.');
    return result;
  }

  function chosenDates(){
    return {from:filters.elements.from.value,to:filters.elements.to.value};
  }

  function displayValue(key,value){
    if(key==='opened_at')return value.slice(0,10);
    if(key==='first_response_at')return value.slice(11,16);
    return value;
  }

  function spreadsheetValue(key,value){
    const display=displayValue(key,String(value??''));
    if(!display)return '';
    if(key==='opened_at')return new Date(display+'T00:00:00Z');
    if(key==='first_response_at'){
      const [hours,minutes]=display.split(':').map(Number);
      return (hours*60+minutes)/1440;
    }
    return display;
  }

  function showRows(evaluations){
    const fragment=document.createDocumentFragment();
    for(const evaluation of evaluations){
      const row=document.createElement('tr');
      for(const [key,label] of columns){
        const cell=document.createElement('td');
        cell.dataset.label=label;
        cell.dir='auto';
        const value=String(evaluation[key]??'');
        cell.textContent=displayValue(key,value)||'—';
        row.append(cell);
      }
      fragment.append(row);
    }
    byId('chatRows').append(fragment);
  }

  async function loadEvaluations(reset){
    const version=++listVersion;
    const start=reset?0:offset,dates=reset?chosenDates():appliedDates;
    const more=byId('chatMore'),status=byId('chatListStatus');
    more.disabled=true;
    status.textContent='Loading evaluations…';
    try{
      const {evaluations,has_more}=await request({params:{...dates,offset:start}});
      if(version!==listVersion)return;
      if(reset){
        byId('chatRows').replaceChildren();
        appliedDates=dates;
      }
      showRows(evaluations);
      offset=start+evaluations.length;
      more.hidden=!has_more;
      status.textContent=offset?'':'No evaluations in this date range.';
    }catch(error){
      if(version===listVersion)status.textContent=error.message;
    }finally{
      if(version===listVersion)more.disabled=false;
    }
  }

  evaluationForm.addEventListener('submit',async event=>{
    event.preventDefault();
    const button=evaluationForm.querySelector('button[type=submit]'),status=byId('chatStatus');
    button.disabled=true;
    status.textContent='Saving evaluation…';
    try{
      const entry=Object.fromEntries(new FormData(evaluationForm));
      const openedDate=entry.opened_at;
      entry.opened_at=openedDate+'T00:00';
      entry.first_response_at=entry.first_response_at?openedDate+'T'+entry.first_response_at:'';
      await request({entry});
      evaluationForm.reset();
      status.textContent='Evaluation saved.';
      await loadEvaluations(true);
    }catch(error){status.textContent=error.message}
    finally{button.disabled=false}
  });

  filters.addEventListener('submit',event=>{event.preventDefault();void loadEvaluations(true)});
  byId('chatMore').addEventListener('click',()=>void loadEvaluations(false));

  function loadExcel(){
    if(window.ExcelJS)return Promise.resolve();
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='vendor/exceljs.min.js';
      script.onload=resolve;
      script.onerror=()=>{script.remove();reject(new Error('Could not load Excel export.'))};
      document.head.append(script);
    });
  }

  byId('chatExport').addEventListener('click',async()=>{
    const dates=chosenDates(),status=byId('chatListStatus'),button=byId('chatExport');
    if(!dates.from||!dates.to||dates.from>dates.to){
      status.textContent='Choose both opening dates before exporting.';
      return;
    }
    button.disabled=true;
    status.textContent='Preparing Excel…';
    try{
      await loadExcel();
      const workbook=new window.ExcelJS.Workbook(),sheet=workbook.addWorksheet('Chat Evaluations');
      sheet.columns=columns.map(([key,header],index)=>({key,header,width:[30,23,23,20,22,46,22,46,29][index]}));
      sheet.views=[{state:'frozen',ySplit:1}];
      sheet.getRow(1).font={bold:true};
      sheet.autoFilter='A1:I1';
      for(let start=0;;){
        const {evaluations,has_more}=await request({params:{...dates,action:'export',offset:start}});
        for(const evaluation of evaluations){
          sheet.addRow(columns.map(([key])=>spreadsheetValue(key,evaluation[key])));
        }
        start+=evaluations.length;
        if(!has_more)break;
      }
      sheet.getColumn('opened_at').numFmt='yyyy-mm-dd';
      sheet.getColumn('first_response_at').numFmt='hh:mm';
      const bytes=await workbook.xlsx.writeBuffer();
      const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
      const link=document.createElement('a');
      link.href=url;
      link.download=`chat-evaluations-${dates.from}-to-${dates.to}.xlsx`;
      link.click();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
      status.textContent='Excel exported.';
    }catch(error){status.textContent=error.message}
    finally{button.disabled=false}
  });

  (async()=>{
    try{
      await connect();
      const {employees,role}=await request({params:{action:'employees'}});
      for(const employee of employees){
        evaluationForm.elements.employee_username.add(new Option(employee.full_name||employee.username,employee.username));
      }
      byId('chatCreate').hidden=false;
      byId('chatHistory').hidden=false;
      byId('chatExport').hidden=role!=='admin';
      byId('chatStatus').textContent='';
      await loadEvaluations(true);
    }catch(error){
      byId('chatStatus').textContent=error.message;
      byId('chatSignIn').hidden=false;
    }
  })();
})();
