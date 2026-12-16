import {fields,stages,salesPhases,quickCallOutcomes,prospectCategories,metrics,periods} from './sales-fields.js';
import {matchCallImportEntry,readCallWorkbook} from './sales-call-import.js';

const backend='https://trainer-kb.alisoub60.workers.dev';
const $=id=>document.getElementById(id);
const html=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const ar={
  workspace:'مساحة المبيعات',excel_row:'صف Excel رقم',excel_bad_location:'الموقع غير معتمد للشركة',excel_ambiguous_location:'الموقع يطابق أكثر من خيار. استخدم الاسم المعتمد كاملًا',excel_bad_category:'فئة النشاط غير معروفة',excel_allowed:'القيم المتاحة',download_template:'تنزيل قالب Excel',import_excel:'استيراد Excel',choose_excel:'ملف Excel',import_help:'عبّي الرقم والموقع والفئة لكل صف. اسم النشاط اختياري. كل الملف بينضاف للشركة المحددة.',staff_work:'شغل الموظفين',activity_log:'سجل النشاط',call_queue:'أرقام بانتظار الاتصال',queue_numbers:'إضافة أرقام',queue_remaining:'أرقام متبقية',queue_empty:'ما في أرقام بانتظار الاتصال لهذه الشركة.',queue_lines:'رقم واسم اختياري بكل سطر، افصلهم بفاصلة أو Tab',queue_locations:'المواقع المسموحة لكل شركة، موقع بكل سطر',queue_location:'الموقع',queue_category:'فئة النشاط',data_entry:'إدخال بيانات فقط',queue_performance:'أداء الموظفين',taken:'الأرقام المسحوبة',taken_at:'وقت سحب الرقم',won_value:'قيمة الصفقات الرابحة',add_deal:'تسجيل صفقة رابحة',queue_added:'تمت إضافة الأرقام',skipped:'مكرر أو أُضيف سابقًا',cafe:'مقهى',restaurant:'مطعم',retail:'محل تجزئة',hotel:'فندق',clinic:'عيادة',services:'خدمات',other:'أخرى',queue_finish_first:'أنهِ المكالمة الحالية أولًا.',queue_detail_limit:'يعرض الجدول آخر 500 رقم مسحوب للفترة المحددة.',ticket_number:'رقم التذكرة',copy_ticket:'نسخ',ticket_copied:'تم النسخ',copy_manually:'الرقم محدد، انسخه من جهازك.',quick_call:'مكالمة سريعة',pick_company:'اختار الشركة',assign_companies:'تعيين الشركات',call_pending:'بانتظار النتيجة',call_started:'وقت بدء المكالمة',recorded_at:'وقت التسجيل',call_answered:'رد',call_unanswered:'ما رد',start_call:'افتح تذكرة المكالمة',finish_call:'إنهاء والانتقال لمكالمة جديدة',call_results:'نتيجة المكالمة',call_help:'سجّل الاسم والرقم وافتح التذكرة. بتقدر تختار النتيجة وتغيّرها خلال المكالمة.',call_saved:'تم حفظ نتيجة المكالمة',not_interested:'مش مهتم',callback_requested:'طلب اتصال لاحق',call_empty_company:'راجع مسؤول المبيعات لتخصيص شركة لحسابك.',confirm_delete:'بدك تحذف هالسجل؟ رح يختفي من القائمة ويبقى محفوظ بسجل التدقيق.',confirm_deactivate:'بدك توقف الوصول؟ بيبقى تاريخ السجلات محفوظ.',outreach:'التواصل',discovery:'التأهيل والاجتماعات',proposal:'العروض والتفاوض',outcomes:'النتائج والمتابعة',pipeline_help:'تابع كل فرصة وانقلها للمرحلة التالية بالسحب أو من زر «نقل».',pipeline_empty:'ما في فرص بهالمرحلة حاليًا.',no_pipeline:'ما في فرص مطابقة. غيّر الفلاتر أو أضف فرصة جديدة.',new_deal:'إضافة فرصة',move_deal:'نقل',opportunities:'الفرص',pipeline_value:'إجمالي قيمة الفرص',sign_out:'تسجيل الخروج',no_company:'راجع مسؤول المبيعات لتعيين شركة نشطة لحسابك.',market_observations:'ملاحظات السوق',competitor_feedback:'ملاحظات المنافسين',achievements:'الإنجازات',business_opportunities:'فرص تطوير الأعمال',overdue:'متأخر',upcoming:'قادم',dashboard:'لوحة الأداء',tickets:'تذاكر المبيعات',pipeline:'مسار المبيعات',activities:'الأنشطة',tasks:'المهام',intelligence:'معلومات السوق',companies:'الشركات',members:'الأعضاء',targets:'الأهداف',reports:'التقارير',audit:'سجل التدقيق',export:'التصدير',
  company:'الشركة',employee:'الموظف',stage:'المرحلة',period:'الفترة',from:'من',to:'إلى',all:'الكل',search:'بحث',apply:'تطبيق',new:'إضافة',edit:'تعديل',save:'حفظ',cancel:'إلغاء',delete:'حذف',previous:'السابق',next:'التالي',timeline:'السجل',reason:'سبب التعديل',name:'الاسم',email:'البريد الإلكتروني',active:'نشط',role:'الدور',currency:'العملة',day:'التاريخ',value:'القيمة',owner_id:'الموظف المسؤول',credited_id:'الموظف المنسوب إليه',ticket_id:'التذكرة المرتبطة',prospect:'العميل المحتمل',contact:'جهة الاتصال',job_title:'المسمى الوظيفي',phone:'الهاتف',industry:'القطاع',product:'المنتج',channel:'القناة',result:'النتيجة',decision_maker:'صانع القرار',requirements:'المتطلبات',objections:'الاعتراضات',probability:'احتمال الإغلاق',expected_close:'تاريخ الإغلاق المتوقع',next_action:'الخطوة التالية',follow_up_at:'موعد المتابعة',notes:'الملاحظات',outcome_reason:'سبب النتيجة',event:'الحدث',hours:'الساعات الفعلية',challenges:'التحديات',next_day_action:'خطة اليوم التالي',title:'العنوان',due:'الموعد',priority:'الأولوية',status:'الحالة',type:'النوع',category:'الفئة',metric:'المؤشر',amount:'المبلغ',summary:'الملخص',management_notes:'ملاحظات الإدارة',evaluation:'التقييم',recommendations:'التوصيات',action_plan:'خطة العمل',client_decisions:'قرارات العميل',logo:'الشعار',contract_start:'بداية العقد',contract_end:'نهاية العقد',contracted_hours:'ساعات العقد',products:'المنتجات والخدمات',duplicates:'قاعدة التكرار',
  daily:'اليوم',yesterday:'أمس',weekly:'هذا الأسبوع',last_week:'الأسبوع الماضي',monthly:'هذا الشهر',last_month:'الشهر الماضي',custom:'فترة مخصصة',admin:'مسؤول المبيعات',client:'العميل',yes:'نعم',no:'لا',unknown:'غير معروف',open:'مفتوح',done:'مكتمل',normal:'عادي',high:'مرتفع',urgent:'عاجل',follow_up:'متابعة',meeting:'اجتماع',attempts:'محاولات الاتصال',answered:'المكالمات المجابة',unanswered:'المكالمات غير المجابة',conversations:'المحادثات',decision_makers:'محادثات صناع القرار',leads:'عملاء محتملون جدد',qualified:'عملاء مؤهلون',follow_ups:'المتابعات',booked:'الاجتماعات المحجوزة',completed:'الاجتماعات المكتملة',quotes:'عروض الأسعار',won:'الصفقات الرابحة',lost:'الصفقات الخاسرة',revenue:'الإيرادات المحققة',planned_hours:'الساعات المخططة',answer:'نسبة الإجابة',conversation:'نسبة المحادثات',qualification:'نسبة التأهيل',booking:'نسبة الحجز',attendance:'نسبة الحضور',quotation:'نسبة عروض الأسعار',win:'نسبة الفوز',average_deal:'متوسط قيمة الصفقة',
  'New Lead':'عميل محتمل جديد','Contact Attempted':'تمت محاولة الاتصال','Contacted':'تم الاتصال','Qualified':'مؤهل','Needs Identified':'تم تحديد الاحتياجات','Meeting Booked':'تم حجز اجتماع','Meeting Completed':'اكتمل الاجتماع','Quotation Sent':'أرسل عرض سعر','Negotiation':'التفاوض','Closed Won':'صفقة رابحة','Closed Lost':'صفقة خاسرة','Future Follow-up':'متابعة مستقبلية',
  actual_target:'الفعلي والمستهدف',daily_trend:'الاتجاه اليومي',funnel:'مسار التحويل',distribution:'توزيع المراحل',rates:'معدلات التحويل',ranking:'أداء الموظفين',comparison:'مقارنة الشركات',prior:'الفترة السابقة',download:'تنزيل',format:'الصيغة',datasets:'مجموعات البيانات',assignments:'الشركات المخصصة',calendar:'التقويم',complete:'إكمال',empty:'لا توجد سجلات لهذه الفترة.',required:'مطلوب',loading:'جار التحميل…',report_daily:'تقرير النشاط اليومي',report_weekly:'تقرير الأداء الأسبوعي',report_monthly:'تقرير المبيعات الشهري',details:'تفاصيل التقرير',employee_email:'بريد حساب eBook',assignment:'تخصيص شركة',unassign:'إزالة التخصيص',
  na:'غير متاح',sign_in:'سجّل الدخول عبر eBook.',unavailable:'تعذر تحميل مساحة المبيعات.',work_log:'سجل العمل',meeting_booked:'اجتماع محجوز',meeting_completed:'اجتماع مكتمل',objection:'اعتراض',pricing:'الأسعار',competitor:'منافس',requested_product:'منتج مطلوب',weakness:'نقطة ضعف',development:'تطوير الأعمال',improvement:'تحسين',off:'معطل',documents:'المستندات',logout:'العودة إلى eBook'
};
const english={
  dashboard:'Overview',excel_row:'Excel row',excel_bad_location:'Location is unavailable for this company',excel_ambiguous_location:'Location matches multiple options. Use its exact approved name',excel_bad_category:'Unknown business category',excel_allowed:'Available values',download_template:'Download Excel template',import_excel:'Import Excel',choose_excel:'Excel workbook',import_help:'Enter a phone, location and category for each row. Business name is optional. All rows go to the selected company.',staff_work:'Employee work',activity_log:'Activity log',call_queue:'Numbers awaiting a call',queue_numbers:'Add numbers',queue_remaining:'Numbers remaining',queue_empty:'No numbers are awaiting a call for this company.',queue_lines:'One phone number per line, optionally followed by a comma or Tab and the business name',queue_locations:'Allowed locations (one per line)',queue_location:'Location',queue_category:'Business category',data_entry:'Data entry only',queue_performance:'Employee performance',taken:'Numbers taken',taken_at:'Taken at',won_value:'Closed-won value',add_deal:'Record a won deal',queue_added:'Numbers added',skipped:'Duplicate or previously added',cafe:'Café',restaurant:'Restaurant',retail:'Retail',hotel:'Hotel',clinic:'Clinic',services:'Services',other:'Other',queue_finish_first:'Finish the current call first.',queue_detail_limit:'Details show the latest 500 numbers taken in the selected period.',ticket_number:'Ticket number',copy_ticket:'Copy',ticket_copied:'Copied',copy_manually:'Ticket number selected. Use your device’s copy command.',quick_call:'Quick call',pick_company:'Choose a company',assign_companies:'Assign companies',call_pending:'Awaiting outcome',call_started:'Call started',recorded_at:'Recorded at',call_answered:'Answered',call_unanswered:'No answer',start_call:'Open call ticket',finish_call:'Finish and start another call',call_results:'Call outcome',call_help:'Enter a name and phone number, then open the ticket. You can update the outcome during the call.',call_saved:'Call outcome saved',not_interested:'Not interested',callback_requested:'Requested a callback',call_empty_company:'Ask your Sales Hub administrator to assign a company to your account.',confirm_delete:'Remove this record from the workspace? Its audit history will be kept.',confirm_deactivate:'Deactivate access? Existing records and their history will be kept.',outreach:'Outreach',discovery:'Qualification & meetings',proposal:'Proposals & negotiation',outcomes:'Outcomes & follow-up',pipeline_help:'Track each opportunity and move it by dragging the card or using Move.',pipeline_empty:'No opportunities in this stage yet.',no_pipeline:'No matching opportunities. Change the filters or add an opportunity.',new_deal:'Add opportunity',move_deal:'Move',pipeline_value:'Total opportunity value',sign_out:'Sign out',no_company:'Ask your Sales Hub administrator to assign an active company to your account.',intelligence:'Market intelligence',members:'People & access',activities:'Sales activity',targets:'Targets',audit:'Audit log',export:'Export center',timeline:'Activity timeline',owner_id:'Assigned employee',credited_id:'Credited employee',employee_email:'eBook account email',ticket_id:'Linked ticket ID',attempts:'Call attempts',answered:'Answered calls',unanswered:'Unanswered calls',conversations:'Actual conversations',decision_makers:'Decision-maker conversations',leads:'New leads',qualified:'Qualified leads',booked:'Booked meetings',completed:'Completed meetings',quotes:'Sent quotations',won:'Closed won',lost:'Closed lost',revenue:'Closed revenue',hours:'Actual working hours',planned_hours:'Planned working hours',actual_target:'Actual vs. target',daily_trend:'Daily performance trend',distribution:'Deal status distribution',funnel:'Sales funnel',rates:'Conversion rates',ranking:'Employee performance',comparison:'Company performance',prior:'Previous period',daily:'Today',weekly:'This week',monthly:'This month',report_daily:'Daily Sales Activity Report',report_weekly:'Weekly Sales Performance Report',report_monthly:'Monthly Sales & Business Development Report',empty:'No records match this view.',loading:'Loading…',na:'N/A',sign_in:'Sign in through eBook.',unavailable:'Sales Hub could not load.',logout:'Return to eBook'
};
let lang=localStorage.getItem('salesHubLanguage')||'en', identity, companyNames={}, members=[], view='dashboard', page=1, requestVersion=0;
let callTicket=null, callResult=null, callBusy=false, callCompany='', queueCompany='', queueResult=null, queueMessage='';
let filter={period:'monthly'}, lastRows=[], lastDashboard, modalBusy=false, refreshing;
const tr=key=>lang==='ar'&&ar[key]?ar[key]:english[key]||key.replaceAll('_',' ').replace(/^./,character=>character.toUpperCase());
const number=value=>value==null?tr('na'):new Intl.NumberFormat(lang,{maximumFractionDigits:2}).format(value);
const localDateTime=value=>new Intl.DateTimeFormat(lang==='ar'?'ar-JO':'en-GB',{
  timeZone:'Asia/Amman',dateStyle:'medium',timeStyle:'short'
}).format(new Date(value));
const dayNow=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Amman',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const admin=()=>identity?.member.role==='admin';
const client=()=>identity?.member.role==='client';
const dataEntry=()=>identity?.member.role==='employee'&&identity.member.data_entry===1;
const person=id=>members.find(member=>member.user_id===id)?.name||(identity?.member.user_id===id?identity.member.name:id);
const company=id=>companyNames[id]||id;
const reportPeriod=()=>periods.includes(filter.period)?filter.period:{last_week:'weekly',last_month:'monthly',yesterday:'daily'}[filter.period];
const params=values=>new URLSearchParams(Object.entries(values).filter(([,value])=>value!==''&&value!=null));
const label=(name,control)=>'<label>'+html(tr(name))+control+'</label>';
const option=(value,name,selected)=>'<option value="'+html(value)+'"'+(String(value)===String(selected??'')?' selected':'')+'>'+html(name)+'</option>';
const select=(name,options,value)=>'<select name="'+html(name)+'">'+options.map(item=>Array.isArray(item)?option(item[0],item[1],value):option(item,tr(item),value)).join('')+'</select>';
const input=(name,value,type='text',extra='')=>'<input name="'+html(name)+'" type="'+type+'" value="'+html(value)+'" '+extra+'>';
const button=(caption,action,id='',style='')=>'<button type="button" class="'+style+'" data-action="'+action+'" data-id="'+html(id)+'">'+html(tr(caption))+'</button>';
const panel=(title,body)=>'<article class="panel"><h2>'+html(tr(title))+'</h2>'+body+'</article>';
const empty=()=>'<p class="empty">'+html(tr('empty'))+'</p>';
const table=(headers,rows)=>rows.length?'<div class="table-wrap"><table><thead><tr>'+headers.map(name=>'<th scope="col">'+html(tr(name))+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':empty();
const facts=items=>'<dl class="facts">'+items.map(([key,value])=>'<div><dt>'+html(tr(key))+'</dt><dd>'+html(value)+'</dd></div>').join('')+'</dl>';
const companyOptions=()=>identity.companies.map(row=>[row.id,row.name]);
const peopleOptions=()=>members.map(row=>[row.user_id,row.name]);

async function token(){
  const session=JSON.parse(localStorage.getItem('ebookAuthSession')||'null');
  if(!session?.access_token)throw new Error(tr('sign_in'));
  if(!session.expires_at||session.expires_at*1000>Date.now()+30000)return session.access_token;
  if(!refreshing)refreshing=(async()=>{
    const response=await fetch(backend+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({refresh_token:session.refresh_token})});
    if(!response.ok)throw new Error(tr('sign_in'));
    const fresh=await response.json();
    if(JSON.parse(localStorage.getItem('ebookAuthSession')||'null')?.access_token!==session.access_token)throw new Error(tr('sign_in'));
    localStorage.setItem('ebookAuthSession',JSON.stringify({access_token:fresh.access_token,refresh_token:fresh.refresh_token,expires_at:fresh.expires_at,user_id:fresh.user?.id}));
    return fresh.access_token;
  })().finally(()=>{refreshing=null;});
  return refreshing;
}
async function api(path,{method='GET',body,query,raw=false}={}){
  const response=await fetch(backend+'/functions/v1/sales-hub/'+path+(query?'?'+params(query):''),{
    method,headers:{Authorization:'Bearer '+await token(),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined
  });
  if(!response.ok)throw new Error((await response.json().catch(()=>null))?.message||tr('unavailable'));
  return raw?response:response.json();
}
function language(){
  document.documentElement.lang=lang;
  document.documentElement.dir=lang==='ar'?'rtl':'ltr';
  $('language').textContent=lang==='ar'?'English':'العربية';
  $('language').lang=lang==='ar'?'en':'ar';
  $('sign-out').textContent=tr('sign_out');
  for(const node of document.querySelectorAll('[data-copy]'))node.textContent=tr(node.dataset.copy);
}
function nav(){
  const views=client()?['dashboard','reports']:dataEntry()?['quick_call']:['dashboard','quick_call','tickets','pipeline','activities','tasks','intelligence','reports'];
  if(admin())views.push('queue_performance','companies','members','targets','audit','export');
  $('navigation').innerHTML=views.map(key=>'<button type="button" data-view="'+key+'"'+(key===view?' aria-current="page"':'')+'>'+html(tr(key))+'</button>').join('');
  $('identity').textContent=identity.member.name+' · '+tr(identity.member.role);
}
const analytical=()=>['dashboard','reports','export','queue_performance'].includes(view);
function filters(){
  const form=$('filters');
  form.hidden=['companies','members','quick_call'].includes(view);
  const periodOptions=['daily','yesterday','weekly','last_week','monthly','last_month','custom',...(view==='export'?['all']:[])];
  const filterCompany=client()?'':label('company',select('company',[['',tr('all')],...companyOptions()],filter.company));
  const filterEmployee=admin()?label('employee',select('employee',[['',tr('all')],...peopleOptions()],filter.employee)):'';
  const filterStage=label('stage',select('stage',[['',tr('all')],...stages],filter.stage));
  form.innerHTML=filterCompany+
    (analytical()?label('period',select('period',periodOptions,filter.period))+
      '<div id="custom-dates" class="row-actions"'+(filter.period!=='custom'?' hidden':'')+'>'+label('from',input('from',filter.from,'date'))+label('to',input('to',filter.to,'date'))+'</div>':'')+
    (!client()&&!['audit'].includes(view)?filterEmployee:'')+
    (['dashboard','tickets','pipeline','reports','export'].includes(view)?filterStage:'')+
    (['tickets','pipeline','activities','intelligence','tasks'].includes(view)?label('search',input('q',filter.q,'search')):'')+
    '<button class="primary">'+html(tr('apply'))+'</button>';
}
function bars(entries){
  return entries.length?entries.map(([key,actual,target],index)=>{
    const max=Math.max(actual||0,target||0,1);
    return '<div class="bar-row" style="--order:'+Math.min(index,16)+'"><span>'+html(tr(key))+'</span><div class="bars" aria-hidden="true"><span style="width:'+((actual||0)/max*100)+'%"></span>'+(target==null?'':'<span class="target" style="width:'+(target/max*100)+'%"></span>')+'</div><span>'+html(number(actual))+(target==null?'':' / '+html(number(target)))+'</span></div>';
  }).join(''):empty();
}
function kpi(data){
  return '<div class="cards">'+metrics.map((key,index)=>{
    const actual=data.totals[key];
    const currency=['revenue','pipeline'].includes(key);
    const secondary=currency?(data.currency||''):(data.achievement[key]==null?'':number(data.achievement[key])+'%');
    const motion=Number.isFinite(actual)?' data-count="'+actual+'" aria-label="'+html(number(actual))+'"':'';
    return '<article class="card" style="--order:'+index+'" data-metric="'+key+'"><small>'+html(tr(key))+
      '</small><strong'+motion+'>'+html(number(actual))+'</strong>'+(secondary?'<small>'+html(secondary)+'</small>':'')+'</article>';
  }).join('')+'</div>';
}
function periodBanner(data){
  const range='<bdi>'+html(data.from+' – '+data.to)+'</bdi>';
  const account=identity.companies.find(item=>item.id===filter.company)||
    (identity.companies.length===1?identity.companies[0]:null);
  const name=account?.name||'Out Cube';
  return '<section class="sales-summary" aria-label="'+html(tr('company'))+'"><div><small>'+html(tr(filter.period))+
    '</small><h2>'+html(name)+'</h2><p>'+range+'</p></div>'+
    '<div class="sales-orbit" aria-hidden="true"><span></span><span></span><span></span><i></i><b></b></div></section>';
}
function animateSalesCounters(content,version){
  if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const counters=Array.from(content.querySelectorAll('[data-count]'),node=>({node,value:Number(node.dataset.count)}));
  const started=performance.now();
  function tick(now){
    if(version!==requestVersion)return;
    const elapsed=now-started;
    for(const [index,{node,value}] of counters.entries()){
      const progress=Math.min(1,Math.max(0,(elapsed-index*22)/620));
      const rounded=Number((value*(1-(1-progress)**3)).toFixed(Number.isInteger(value)?0:2));
      node.textContent=number(rounded);
    }
    if(elapsed<620+(counters.length-1)*22)requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
function charts(data){
  const stats=Object.keys(data.targets).map(key=>[key,data.totals[key],data.targets[key]]);
  const distribution=Object.entries(data.pipeline).map(([key,item])=>[key,item.count]);
  const rankings=Object.entries(data.employees||{}).sort((a,b)=>b[1].won-a[1].won).map(([id,item])=>[person(id),item.won]);
  const comparison=Object.entries(data.companies||{}).sort((a,b)=>b[1].won-a[1].won).map(([id,item])=>[company(id),item.won]);
  return '<div class="panels">'+panel('actual_target',bars(stats))+
    panel('daily_trend',bars(Object.entries(data.daily).sort().map(([date,item])=>[date,item.attempts])))+
    panel('funnel',bars(['leads','qualified','booked','completed','quotes','won'].map(key=>[key,data.totals[key]])))+
    panel('distribution',bars(distribution))+
    panel('rates',facts(Object.entries(data.rates).map(([key,value])=>[key,value==null?tr('na'):number(value)+(key==='average_deal'?' '+data.currency:'%')])))+
    (admin()?panel('ranking',bars(rankings))+panel('comparison',bars(comparison)):'')+'</div>';
}
function report(data){
  const details=data.details.filter(row=>row.kind==='tickets'||row.day>=data.from&&row.day<=data.to);
  const records=details.map(row=>[html(company(row.company_id)),html(row.day),html(row.kind==='tickets'?row.data.prospect:tr(row.data.event||row.data.category)),html([row.data.title,row.data.objections,row.data.challenges,row.data.next_day_action,row.data.outcome_reason,row.data.notes].filter(Boolean).join(' · ')),html(row.kind==='tickets'?number(row.value)+' · '+number(row.data.probability)+'%':'')]);
  const notes=data.notes.map(row=>'<article class="panel stacked"><h2>'+html(company(row.company_id))+'</h2>'+facts(Object.entries(row.data).filter(([key,value])=>key!=='period'&&value))+ (admin()&&row.id?'<div class="row-actions">'+button('edit','report-note',row.id)+deleteAction('reports',row,'remove-note')+'</div>':'')+'</article>').join('');
  return periodBanner(data)+kpi(data)+
    '<div class="panels">'+panel('prior','<small>'+html(data.previous.from+' – '+data.previous.to)+'</small>'+
    table(['metric','value','prior'],metrics.map(key=>[html(tr(key)),html(number(data.totals[key])),html(number(data.previous.totals[key]))])))+'</div>'+
    charts(data)+(records.length?panel('details',table(['company','day','title','notes','value'],records)):'')+notes;
}
function rowTitle(row){return row.data.prospect||row.data.title||tr(row.data.event||row.data.metric||row.data.period||row.kind);}
function canDeleteRecord(kind,row){
  if(!row)return false;
  if(admin())return kind!=='members'||row.user_id!==identity.member.user_id;
  return !client()&&row.creator_id===identity.member.user_id&&row.owner_id===identity.member.user_id;
}
function deleteAction(kind,row,action='remove'){
  return canDeleteRecord(kind,row)?button('delete',action,row.id||row.user_id,'danger'):'';
}
function ticketNumber(id){
  return '<div class="ticket-number"><label><span>'+html(tr('ticket_number'))+'</span>'+
    '<input type="text" dir="ltr" readonly spellcheck="false" value="'+html(id)+'" title="'+html(id)+'"></label>'+
    button('copy_ticket','copy-ticket')+'<span class="ticket-copy-status" role="status"></span></div>';
}

async function copyTicket(button){
  const group=button.closest('.ticket-number');
  const input=group.querySelector('input');
  const status=group.querySelector('.ticket-copy-status');
  try{
    await navigator.clipboard.writeText(input.value);
    button.textContent=tr('ticket_copied');
    status.textContent=tr('ticket_copied');
    setTimeout(()=>{
      button.textContent=tr('copy_ticket');
      status.textContent='';
    },1800);
  }catch{
    input.focus({preventScroll:true});
    input.select();
    status.textContent=tr('copy_manually');
  }
}

function list(rows){
  return table(['title','company','day',...(view==='activities'?['recorded_at']:[]),view==='tickets'?'stage':view==='tasks'?'status':'notes',''],rows.map(row=>[
    html(rowTitle(row))+(view==='tickets'?ticketNumber(row.id):''),html(company(row.company_id)),html(row.day),...(view==='activities'?['<bdi>'+html(localDateTime(row.created_at))+'</bdi>']:[]),html(view==='tickets'?tr(row.stage):view==='tasks'?[tr(row.data.status==='done'?'done':row.data.due?.slice(0,10)<dayNow()?'overdue':'upcoming'),row.data.due,tr(row.data.priority||'normal')].join(' · '):row.data.notes||row.data.amount||''),'<div class="row-actions">'+button('edit','edit',row.id)+deleteAction(view,row)+(view==='tickets'?button('timeline','timeline',row.id):'')+(view==='tasks'&&row.data.status!=='done'?button('complete','complete',row.id):'')+'</div>'
  ]));
}
function kanban(data){
  const {rows,stats}=data;
  const sumCount=items=>items.reduce((total,item)=>total+item.count,0);
  function money(items){
    const byCurrency=new Map();
    for(const item of items)byCurrency.set(item.currency,(byCurrency.get(item.currency)||0)+item.value);
    return [...byCurrency].map(([currency,value])=>'<bdi>'+html(number(value)+' '+currency)+'</bdi>').join(' <span aria-hidden="true">·</span> ');
  }
  const tabs=Object.entries(salesPhases).map(([key,phaseStages])=>
    '<button type="button" class="pipeline-tab" data-action="phase" data-id="'+key+'" aria-pressed="'+(data.phase===key)+'">'+
    '<span>'+html(tr(key))+'</span><span class="stage-count">'+html(number(sumCount(stats.filter(item=>phaseStages.includes(item.stage)))))+'</span></button>'
  ).join('');
  const columns=data.stages.map(stage=>{
    const totals=stats.filter(item=>item.stage===stage);
    const cards=rows.filter(row=>row.stage===stage).map(row=>{
      const probability=row.data.probability;
      return '<article class="pipeline-card" draggable="true" data-ticket="'+html(row.id)+'">'+
        '<div class="pipeline-card-company">'+html(company(row.company_id))+'</div>'+
        '<h3>'+html(row.data.prospect)+'</h3>'+
        '<div class="pipeline-call-details">'+
        (row.data.phone?'<bdi>'+html(row.data.phone)+'</bdi>':'')+
        (row.data.location?'<span>'+html(row.data.location)+'</span>':'')+
        (row.data.industry?'<span>'+html(tr(row.data.industry))+'</span>':'')+'</div>'+
        '<div class="pipeline-card-value"><strong>'+money([{currency:row.currency,value:row.value}])+'</strong>'+
        (probability==null?'':'<small>'+html(tr('probability')+' '+number(probability)+'%')+'</small>')+'</div>'+
        (row.data.next_action?'<p>'+html(row.data.next_action)+'</p>':'')+
        (row.data.expected_close?'<small>'+html(tr('expected_close'))+' <bdi>'+html(row.data.expected_close)+'</bdi></small>':'')+
        ticketNumber(row.id)+'<div class="pipeline-card-actions">'+(row.data.phone?button('quick_call','ticket-call',row.id,'primary'):'')+button('edit','edit',row.id)+button('move_deal','move-deal',row.id)+deleteAction('tickets',row)+'</div></article>';
    }).join('');
    return '<section class="lane" data-stage="'+html(stage)+'"><header class="lane-heading"><div><h2>'+html(tr(stage))+'</h2>'+
      (totals.length?'<small>'+money(totals)+'</small>':'')+'</div><span class="stage-count">'+html(number(sumCount(totals)))+'</span></header>'+
      '<div class="lane-content">'+(cards||'<p class="lane-empty">'+html(tr('pipeline_empty'))+'</p>')+'</div>'+
      button('new_deal','new-deal',stage,'lane-add')+'</section>';
  }).join('');
  const visibleStats=stats.filter(item=>!filter.stage||filter.stage===item.stage);
  return '<div class="pipeline-overview"><div><small>'+html(tr('opportunities'))+'</small><strong>'+html(number(sumCount(visibleStats)))+'</strong></div>'+
    '<div><small>'+html(tr('pipeline_value'))+'</small><strong>'+(money(visibleStats)||'—')+'</strong></div></div>'+
    '<nav class="pipeline-tabs" aria-label="'+html(tr('stage'))+'">'+tabs+'</nav>'+
    (!sumCount(visibleStats)?'<p class="pipeline-empty">'+html(tr('no_pipeline'))+'</p>':'')+
    '<div class="board pipeline-board">'+columns+'</div>';
}
function calendar(rows){
  const month=(filter.calendar||dayNow()).slice(0,7);
  const start=new Date(month+'-01T00:00:00Z');
  const offset=(start.getUTCDay()+6)%7;
  const next=new Date(start);
  next.setUTCMonth(next.getUTCMonth()+1);
  const prev=new Date(start);
  prev.setUTCMonth(prev.getUTCMonth()-1);
  const end=Math.round((next-start)/86400000);
  return panel('calendar','<div class="pager">'+button('previous','calendar',prev.toISOString().slice(0,10))+'<strong>'+html(month)+'</strong>'+button('next','calendar',next.toISOString().slice(0,10))+'</div><div class="calendar">'+
    Array.from({length:offset},()=>'<span></span>').join('')+Array.from({length:end},(_,i)=>{
      const date=month+'-'+String(i+1).padStart(2,'0');
      return '<div class="day"><small>'+html(number(i+1))+'</small>'+rows.filter(row=>row.data.due?.startsWith(date)).map(row=>button(row.data.title,'edit',row.id)).join('')+'</div>';
    }).join('')+'</div>');
}
function listQuery(){
  return {company:filter.company,employee:filter.employee,stage:['tickets','pipeline'].includes(view)?filter.stage:'',q:filter.q,page};
}
function quickCallView(){
  if(callTicket){
    const choices=quickCallOutcomes.map(outcome=>
      '<button type="button" data-action="call-outcome" data-id="'+outcome+'" aria-pressed="'+(callResult?.event===outcome)+'">'+
      html(tr(outcome==='answered'?'call_answered':outcome==='unanswered'?'call_unanswered':outcome))+'</button>').join('');
    return '<section class="panel quick-call"><div class="quick-call-ticket"><div><small>'+html(company(callTicket.company_id))+'</small>'+
      '<h2>'+html(callTicket.data.prospect)+'</h2><bdi>'+html(callTicket.data.phone)+'</bdi></div>'+
      '<div><small>'+html(tr(callTicket.stage))+'</small><small>'+html(tr('call_started'))+'</small><bdi>'+html(localDateTime(callResult.created_at))+'</bdi></div></div>'+
      (callTicket.data.location?facts([['queue_location',callTicket.data.location],['queue_category',tr(callTicket.data.industry||'other')]]):'')+
      ticketNumber(callTicket.id)+'<h3>'+html(tr('call_results'))+'</h3><div class="call-outcomes">'+choices+'</div>'+
      '<p class="call-saved" role="status">'+html(tr(callResult.event==='call_pending'?'call_pending':'call_saved'))+'</p>'+
      '<div class="row-actions">'+button('finish_call','finish-call')+(callTicket.stage==='Closed Won'?'':button('add_deal','quick-win','','primary'))+'</div></section>';
  }
  if(dataEntry())return '';
  const choices=activeQueueCompanies();
  if(!choices.length)return panel('quick_call','<p>'+html(tr('call_empty_company'))+'</p>');
  const preferred=[queueCompany,callCompany,filter.company].find(id=>choices.some(([key])=>key===id))||'';
  return '<section class="panel quick-call"><p>'+html(tr('call_help'))+'</p><form id="quick-call-form">'+
    (choices.length===1?'<div class="quick-call-company"><small>'+html(tr('company'))+'</small><strong>'+html(choices[0][1])+'</strong>'+
      input('company_id',choices[0][0],'hidden')+'</div>':label('company',select('company_id',[['',tr('pick_company')],...choices],preferred).replace('<select ','<select required ')))+
    label('contact',input('name','','text','required maxlength="180" autocomplete="off"'))+
    label('phone',input('phone','','tel','required maxlength="60" dir="ltr" autocomplete="off"'))+
    '<button type="submit" class="primary">'+html(tr('start_call'))+'</button></form></section>';
}

const activeQueueCompanies=()=>identity.companies.filter(row=>row.active!==0).map(row=>[row.id,row.name]);

function queueView(){
  const companyChoices=activeQueueCompanies();
  if(!companyChoices.length||!queueResult)return '';
  const editable=admin()||dataEntry();
  const rows=queueResult.rows.map(row=>[
    '<bdi>'+html(row.phone)+'</bdi>',html(row.prospect===row.phone?'—':row.prospect),html(row.location),html(tr(row.category)),html(company(row.company_id)),
    '<div class="row-actions">'+(dataEntry()||callTicket?'':button('quick_call','queue-start',row.id,'primary'))+
    (editable?button('edit','queue-edit',row.id)+button('delete','queue-remove',row.id,'danger'):'')+'</div>'
  ]);
  const companyField=companyChoices.length===1?facts([['company',companyChoices[0][1]]]):label('company',select('queue_company',companyChoices,queueCompany));
  return '<section class="panel quick-queue">'+
    '<div class="queue-heading"><div><h2>'+html(tr('call_queue'))+'</h2><small>'+html(tr('queue_remaining'))+' <strong>'+html(number(queueResult.total))+'</strong></small></div>'+
    (editable&&queueResult.locations.length?button('queue_numbers','queue-add','','primary'):'')+'</div>'+
    '<div class="queue-company">'+companyField+'</div>'+
    (queueMessage?'<p class="call-saved" role="status">'+html(queueMessage)+'</p>':'')+
    (editable&&!queueResult.locations.length?'<p class="empty">'+html(tr('queue_locations'))+'</p>':'')+
    (rows.length?table(['phone','prospect','queue_location','queue_category','company',''],rows):'<p class="empty">'+html(tr('queue_empty'))+'</p>')+
    (page>1||queueResult.more?'<div class="pager">'+(page>1?button('previous','page',page-1):'')+
      '<span>'+html(number(page))+'</span>'+(queueResult.more?button('next','page',page+1):'')+'</div>':'')+'</section>';
}
function renderQuickCall(){
  $('content').innerHTML=quickCallView()+queueView();
}
function queueEditor(row){
  const locations=queueResult.locations;
  const controls=label('queue_location',select('location',locations.map(value=>[value,value]),row?.location))+
    label('queue_category',select('category',prospectCategories,row?.category||'cafe'))+
    (row?label('phone',input('phone',row.phone,'tel','required'))+label('contact',input('name',row.prospect===row.phone?'':row.prospect)):
      '<div class="wide">'+label('queue_lines','<textarea name="entries" rows="9" required></textarea>')+'</div>');
  dialog(row?'edit':'queue_numbers',controls,async values=>{
    const body={company_id:queueCompany,location:values.location,category:values.category};
    if(row){body.phone=values.phone;body.name=values.name;}
    else body.entries=values.entries.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
      const separator=line.search(/[,،\t]/);
      return {phone:separator<0?line:line.slice(0,separator).trim(),name:separator<0?'':line.slice(separator+1).trim()};
    });
    const result=await api('call-queue'+(row?'/'+row.id:''),{method:row?'PATCH':'POST',body});
    if(!row)queueMessage=tr('queue_added')+' '+number(result.added)+' · '+tr('skipped')+' '+number(result.skipped);
  });
}
async function takeQueuedCall(row){
  if(!row||callBusy)return;
  if(callTicket)throw new Error(tr('queue_finish_first'));
  callBusy=true;
  try{
    const {ticket,activity}=await api('call-queue/'+row.id+'/start',{method:'POST',body:{company_id:row.company_id}});
    callCompany=ticket.company_id;
    callTicket=ticket;
    callResult={...activity,event:activity.data.event};
    page=1;
    if(view==='quick_call')await load();
  }finally{callBusy=false;}
}
function openQueueImport(){
  const target=queueCompany;
  const locations=queueResult?.locations||[];
  if(!target||!locations.length)return;
  dialog('import_excel','<p class="wide">'+html(tr('import_help'))+'</p>'+
    '<strong class="wide">'+html(company(target))+'</strong>'+
    '<div class="wide">'+facts([['queue_location',locations.join(' · ')],['queue_category',prospectCategories.map(tr).join(' · ')]])+'</div>'+
    '<div class="wide">'+label('choose_excel','<input type="file" name="workbook" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required>')+'</div>',async values=>{
      const file=values.workbook;
      if(!file?.size||file.size>2*1024*1024)throw new Error('Select an XLSX file of 2 MB or less.');
      const categories=Object.fromEntries(prospectCategories.map(key=>[key,[english[key],ar[key]].filter(Boolean)]));
      const entries=readCallWorkbook(new Uint8Array(await file.arrayBuffer()),globalThis.fflate.unzipSync).map(entry=>{
        const {location,category,ambiguousLocation}=matchCallImportEntry(entry,locations,categories);
        const row=tr('excel_row')+' '+number(entry.row)+' · ';
        if(!location)throw new Error(row+tr(ambiguousLocation?'excel_ambiguous_location':'excel_bad_location')+
          ' «'+entry.location+'». '+tr('excel_allowed')+' · '+locations.join('، '));
        if(!category)throw new Error(row+tr('excel_bad_category')+' «'+entry.category+'». '+
          tr('excel_allowed')+' · '+prospectCategories.map(tr).join('، '));
        return {...entry,location,category};
      });
      const result=await api('call-queue',{method:'POST',body:{company_id:target,entries}});
      queueMessage=tr('queue_added')+' '+number(result.added)+' · '+tr('skipped')+' '+number(result.skipped);
      page=1;
    },null,'import_excel');
}

function queuePerformance(data){
  const totals=data.totals.map(row=>[
    html(person(row.taken_by)),html(company(row.company_id)),html(number(row.taken)),html(number(row.won)),
    '<bdi>'+html(number(row.won_value)+' '+row.currency)+'</bdi>'
  ]);
  const details=data.rows.map(row=>[
    html(person(row.taken_by)),html(company(row.company_id)),html(row.prospect),'<bdi>'+html(row.phone)+'</bdi>',
    html(row.location),html(localDateTime(row.taken_at)),html(row.outcome?tr(row.outcome):'—'),html(row.stage?tr(row.stage):'—'),
    row.ticket_id?ticketNumber(row.ticket_id):'—'
  ]);
  const staff=Object.entries(data.employees||{}).sort((a,b)=>b[1].attempts-a[1].attempts).map(([id,stats])=>[
    button(person(id),'filter-employee',id),...['attempts','answered','unanswered','conversations','follow_ups','booked','completed','won','hours'].map(key=>html(number(stats[key]))),
    data.currency?'<bdi>'+html(number(stats.revenue)+' '+data.currency)+'</bdi>':html(tr('na'))
  ]);
  const activities=(data.activity||[]).map(row=>[
    html(person(row.owner_id)),html(company(row.company_id)),html(row.prospect||'—'),html(tr(row.data.event)),
    html(localDateTime(row.created_at)),html(row.data.notes||row.data.next_day_action||'')
  ]);
  const limited=flag=>flag?'<p class="empty">'+html(tr('queue_detail_limit'))+'</p>':'';
  return panel('staff_work',table(['employee','attempts','answered','unanswered','conversations','follow_ups','booked','completed','won','hours','revenue'],staff))+
    '<div class="panels">'+panel('queue_performance',table(['employee','company','taken','won','won_value'],totals))+
    panel('activity_log',table(['employee','company','prospect','event','recorded_at','notes'],activities)+limited(data.more_activity))+'</div>'+
    panel('call_queue',table(['employee','company','prospect','phone','queue_location','taken_at','call_results','stage','ticket_number'],details)+limited(data.more));

}

async function beginTicketCall(ticket){
  const pending=await api('activities',{method:'POST',body:{
    company_id:ticket.company_id,ticket_id:ticket.id,reason:'Quick call started',data:{event:'call_pending'}
  }});
  callCompany=ticket.company_id;
  callTicket=ticket;
  callResult={...pending,event:'call_pending'};
}
async function startQuickCall(form){
  if(callBusy)return;
  callBusy=true;
  const submit=form.querySelector('button[type=submit]');
  submit.disabled=true;
  $('notice').textContent='';
  try{
    const values=Object.fromEntries(new FormData(form));
    const {ticket,phone}=await api('call-ticket',{method:'POST',body:{company_id:values.company_id,phone:values.phone}});
    let selected=ticket;
    if(!selected){
      const record=await api('tickets',{method:'POST',body:{company_id:values.company_id,reason:'Quick call ticket',data:{prospect:values.name,contact:values.name,phone,channel:'Phone'}}});
      selected={...record,company_id:values.company_id,stage:stages[0],data:{prospect:values.name,phone}};
    }
    await beginTicketCall(selected);
    if(view==='quick_call')renderQuickCall();
  }catch(error){$('notice').textContent=error.message;}
  finally{callBusy=false;submit.disabled=false;}
}

async function saveQuickCall(outcome){
  if(callBusy||!callTicket||!quickCallOutcomes.includes(outcome)||callResult?.event===outcome)return;
  callBusy=true;
  const buttons=$('content').querySelectorAll('.quick-call button');
  for(const button of buttons)button.disabled=true;
  $('notice').textContent='';
  try{
    const record=await api('activities/'+callResult.id,{method:'PATCH',
      body:{revision:callResult.revision,reason:'Quick call outcome',data:{event:outcome}}});
    callResult={...record,event:outcome};
    if(view==='quick_call'){
      for(const button of $('content').querySelectorAll('[data-action=call-outcome]'))button.setAttribute('aria-pressed',String(button.dataset.id===outcome));
      $('content').querySelector('.call-saved').textContent=tr('call_saved');
    }
  }catch(error){$('notice').textContent=error.message;}
  finally{callBusy=false;for(const button of buttons)button.disabled=false;}
}

async function load(){
  const version=++requestVersion;
  const content=$('content');
  $('notice').textContent='';
  document.querySelector('main').dataset.view=view;
  content.setAttribute('aria-busy','true');
  if(view!=='pipeline'||!content.querySelector('.pipeline-board'))content.innerHTML='<p class="empty">'+html(tr('loading'))+'</p>';
  nav();
  filters();
  $('title').textContent=view==='reports'&&reportPeriod()?tr('report_'+reportPeriod()):tr(view);
  $('pipeline-hint').hidden=view!=='pipeline';
  const adds=['tickets','activities','tasks','intelligence',...(admin()?['companies','members','targets','reports']:[])];
  $('actions').innerHTML=view==='quick_call'&&(admin()||dataEntry())?
    '<div class="row-actions"><a class="template-link" href="assets/templates/quick-call-template.xlsx" download>'+html(tr('download_template'))+'</a>'+button('import_excel','queue-import','','primary')+'</div>':view==='pipeline'?button('new_deal','new-deal',filter.stage||stages[0],'primary'):adds.includes(view)?button('new','new','','primary'):'';
  try{
    let markup;
    const query=Object.fromEntries(Object.entries(filter).filter(([key])=>['company','employee','stage','period','from','to'].includes(key)));
    if(view==='quick_call'){
      const choices=activeQueueCompanies();
      queueCompany=[queueCompany,callCompany,filter.company].find(id=>choices.some(([key])=>key===id))||choices[0]?.[0]||'';
      const result=queueCompany?await api('call-queue',{query:{company:queueCompany,page}}):null;
      if(version!==requestVersion)return;
      queueResult=result;
      const importer=$('actions').querySelector('[data-action=queue-import]');
      if(importer)importer.disabled=!result?.locations.length;
      markup=quickCallView()+queueView();
    }else if(view==='queue_performance'){
      const stats=await api('queue-performance',{query});
      if(version!==requestVersion)return;
      markup=queuePerformance(stats);
    }
    else if(view==='dashboard'||view==='reports'){
      const data=await api('dashboard',{query});
      if(version!==requestVersion)return;
      lastDashboard=data;
      markup=view==='dashboard'?periodBanner(data)+kpi(data)+charts(data):report(data);
    }else if(view==='companies'){
      const rows=await api('companies');
      if(version!==requestVersion)return;
      lastRows=rows;
      markup=table(['name','industry','currency','active',''],rows.map(row=>[html(row.name),html(row.data.industry),html(row.currency),html(tr(row.active?'yes':'no')),'<div class="row-actions">'+button('edit','edit',row.id)+deleteAction('companies',row)+'</div>']));
    }else if(view==='members'){
      const rows=await api('members');
      if(version!==requestVersion)return;
      members=rows;
      markup=table(['name','email','role','assignments','active',''],rows.map(row=>[html(row.name),html(row.email),html(tr(row.role)),html(JSON.parse(row.assignments).map(company).join(', ')),html(tr(row.active?'yes':'no')),'<div class="row-actions">'+button('edit','edit',row.user_id)+deleteAction('members',row)+(row.role==='employee'&&row.active?button('assign_companies','assignment',row.user_id):'')+'</div>']));
    }else if(view==='audit'){
      const rows=await api('audit',{query:{company:filter.company,before:filter.before}});
      if(version!==requestVersion)return;
      markup=table(['day','employee','title','reason','previous','next'],rows.map(row=>[html(row.at),html(person(row.actor_id)),html(tr(row.entity)),html(row.reason),'<code class="notes">'+html(row.previous)+'</code>','<code class="notes">'+html(row.current)+'</code>']))+
        (rows.length===100?button('next','audit-page',rows.at(-1).seq):'');
    }else if(view==='export'){
      const types=['tickets','activities','dashboard','pipeline','tasks','intelligence','targets','reports'];
      markup=panel('export','<form id="export-form"><div class="form-grid">'+label('format',select('format',[['xlsx','Excel XLSX'],['csv','CSV'],['pdf','PDF']]))+
        label('reason',input('reason','','text','required maxlength="500"'))+
        '<fieldset class="wide"><legend>'+html(tr('datasets'))+'</legend>'+types.map(type=>'<label class="row-actions"><input style="width:auto;min-height:0" type="checkbox" name="types" checked value="'+type+'">'+html(tr(type))+'</label>').join('')+'</fieldset></div><p class="row-actions"><button class="primary">'+html(tr('download'))+'</button></p></form>');
    }else{
      const kind=view;
      const queryList=listQuery();
      if(view==='tasks'&&filter.calendar){
        queryList.due_from=filter.calendar.slice(0,7)+'-01';
        const end=new Date(queryList.due_from);
        end.setUTCMonth(end.getUTCMonth()+1);
        end.setUTCDate(0);
        queryList.due_to=end.toISOString().slice(0,10);
      }
      const result=await api(kind,{query:{...queryList,...(view==='pipeline'?{phase:filter.phase}:{})}});
      if(version!==requestVersion)return;
      lastRows=result.rows;
      if(view==='pipeline')filter.phase=result.phase;
      markup=view==='pipeline'?kanban(result):(view==='tasks'?calendar(lastRows):'')+list(lastRows);
      if(page>1||result.more)markup+='<div class="pager">'+(page>1?button('previous','page',page-1):'')+'<span>'+html(number(page))+'</span>'+(result.more?button('next','page',page+1):'')+'</div>';
    }
    if(version===requestVersion){
      content.innerHTML=markup;
      animateSalesCounters(content,version);
    }
  }catch(error){
    if(version===requestVersion){content.innerHTML='';$('notice').textContent=error.message;}
  }finally{
    if(version===requestVersion)content.setAttribute('aria-busy','false');
  }
}

let submitEditor;
function dialog(title,controls,submit,remove,submitLabel='save'){
  submitEditor=submit;
  $('form').innerHTML='<h2>'+html(tr(title))+'</h2><div class="form-grid">'+controls+'</div><p id="form-error" role="alert"></p><div class="row-actions">'+
    (submit?'<button class="'+(submitLabel==='delete'?'danger':'primary')+'">'+html(tr(submitLabel))+'</button>':'')+(remove?button('delete','delete','','danger'):'')+button('cancel','close')+'</div>';
  $('form').querySelector('[data-action=delete]')?.addEventListener('click',()=>remove());
  if(!$('editor').open)$('editor').showModal();
}
function fieldControls(kind,data={},keys=Object.keys(fields[kind])){
  return keys.map(name=>{
    const type=fields[kind][name];
    const value=data[name];
    if(kind==='tickets'&&name==='industry')return label('queue_category',select(name,[['','—'],...prospectCategories,...(value&&!prospectCategories.includes(value)?[[value,value]]:[])],value));
    if(kind==='tickets'&&name==='location')return value?'<p class="wide">'+html(tr('queue_location')+' · '+value)+'</p>':'';
    if(kind==='companies'&&name==='locations')return '<div class="wide">'+label('queue_locations','<textarea name="locations" maxlength="4000">'+html(value)+'</textarea>')+'</div>';
    if(name==='period')return label(name,select(name,type.map(key=>[key,tr('report_'+key)]),value||reportPeriod()||'daily'));
    if(Array.isArray(type))return label(name,select(name,[['','—'],...type],value));
    if(type==='textarea')return '<div class="wide">'+label(name,'<textarea name="'+name+'" maxlength="4000">'+html(value)+'</textarea>')+'</div>';
    return label(name,input(name,value,type==='percent'?'number':type,['number','percent'].includes(type)?'min="0" step="any"':'maxlength="500"'));
  }).join('');
}
const why=()=>admin()?label('reason',input('reason','','text','required maxlength="500"')):'';
function edit(kind,row={},stageOverride){
  const id=row.id||row.user_id;
  const settings=['companies','members'].includes(kind);
  let controls='';
  if(kind==='members'){
    controls=(!id?label('employee_email',input('email','','email','required')):'')+
      label('name',input('name',row.name,'text','required'))+
      label('role',select('role',['employee','client','admin'],row.role||'employee'))+
      '<div id="client-company">'+label('company',select('client_company_id',[['','—'],...identity.companies.filter(company=>company.active).map(company=>[company.id,company.name])],JSON.parse(row.assignments||'[]')[0]))+'</div>'+
      '<div id="data-entry-field">'+label('data_entry',select('data_entry',[['0',tr('no')],['1',tr('yes')]],row.data_entry??0))+'</div>'+
      label('active',select('active',[['1',tr('yes')],['0',tr('no')]],row.active??1));
  }else{
    if(kind==='companies')controls=label('name',input('name',row.name,'text','required'))+label('currency',input('currency',row.currency||'JOD','text','required maxlength="3"'))+
      label('active',select('active',[['1',tr('yes')],['0',tr('no')]],row.active??1));
    else{
      controls=id?'<p>'+html(company(row.company_id))+'</p>':label('company',select('company_id',companyOptions(),filter.company));
      if(!id||admin())controls+=label('day',input('day',row.day||((kind==='reports'||kind==='targets')?lastDashboard?.from:dayNow())||dayNow(),'date','required'));
      if(admin()&&kind!=='reports')controls+=label('owner_id',select('owner_id',[['',tr('admin')],...members.filter(person=>person.role==='employee'&&person.active).map(person=>[person.user_id,person.name])],row.owner_id));
      if(kind==='tickets'){
        controls+=label('stage',select('stage',stages,stageOverride||row.stage||stages[0]))+label('value',input('value',row.value??0,'number','min="0" step="any"'));
        if(admin())controls+=label('credited_id',select('credited_id',[['','—'],...peopleOptions()],row.credited_id));
        if(id)controls+='<div class="wide">'+ticketNumber(id)+'<small>'+html(row.creator_name+' · '+row.created_at)+'</small></div>';
      }
      if(!id&&['activities','tasks','intelligence'].includes(kind))controls+=label('ticket_id',input('ticket_id',row.ticket_id||''));
    }
    if(kind==='tickets'){
      const main=['prospect','phone','location','industry','next_action','outcome_reason'];
      controls+=fieldControls(kind,row.data,main)+'<details class="wide ticket-extra"><summary>'+html(tr('details'))+'</summary>'+
        '<div class="form-grid">'+fieldControls(kind,row.data,Object.keys(fields.tickets).filter(key=>!main.includes(key)))+'</div></details>';
    }else controls+=fieldControls(kind,row.data);
  }
  const submit=async values=>{
    const body={...values,revision:row.revision};
    if(kind!=='members'){
      body.data=Object.fromEntries(Object.keys(fields[kind]).map(key=>[key,values[key]]));
      for(const key of Object.keys(body.data))delete body[key];
    }
    if(settings)body.active=values.active==='1';
    if(kind==='members')body.data_entry=values.data_entry==='1';
    if(!body.owner_id)delete body.owner_id;
    if(!body.credited_id)delete body.credited_id;
    await api(kind+(id?'/'+id:''),{method:id?'PATCH':'POST',body});
    if(settings)await reloadIdentity();
  };
  dialog(id?'edit':'new',controls+why(),submit,id&&canDeleteRecord(kind,row)?()=>confirmRemove(kind,row):null);
  if(kind==='members'){
    const role=$('form').elements.role, target=$('form').elements.client_company_id;
    const sync=()=>{
      const isClient=role.value==='client';
      $('client-company').hidden=!isClient;
      target.required=isClient;
      target.disabled=!isClient;
      $('data-entry-field').hidden=role.value!=='employee';
      $('form').elements.data_entry.disabled=role.value!=='employee';
    };
    role.addEventListener('change',sync);
    sync();
  }
}
function confirmRemove(kind,row){
  if(!canDeleteRecord(kind,row))return;
  const id=row.id||row.user_id;
  const settings=['companies','members'].includes(kind);
  dialog('delete','<p class="wide">'+html(tr(settings?'confirm_deactivate':'confirm_delete'))+'</p>'+
    '<strong class="wide">'+html(row.name||rowTitle(row))+'</strong>'+why(),async values=>{
      await api(kind+'/'+id,{method:'DELETE',body:{reason:values.reason,revision:row.revision}});
      if(settings)await reloadIdentity();
    },null,'delete');
}
async function reloadIdentity(){
  const session=await api('me');
  const profile=JSON.parse(localStorage.getItem('ebookUser')||'null');
  if(!profile?.id||String(profile.id)!==String(session.member.profile_id))throw new Error(tr('sign_in'));
  identity=session;
  if(dataEntry())view='quick_call';
  $('portal-link').hidden=client();
  $('client-brand').hidden=!client();
  $('sign-out').hidden=!client();
  $('sign-out').textContent=tr('sign_out');
  if(client()&&!identity.companies.length)throw new Error(tr('no_company'));
  companyNames=Object.fromEntries(identity.companies.map(row=>[row.id,row.name]));
  if(admin())members=await api('members');
}
$('form').addEventListener('submit',async event=>{
  event.preventDefault();
  if(!submitEditor||modalBusy)return;
  modalBusy=true;
  const submit=$('form').querySelector('button[type=submit],button:not([type])');
  if(submit)submit.disabled=true;
  try{
    await submitEditor(Object.fromEntries(new FormData(event.target)));
    $('editor').close();
    await load();
  }catch(error){$('form-error').textContent=error.message;}
  finally{modalBusy=false;if(submit)submit.disabled=false;}
});
$('navigation').addEventListener('click',event=>{
  const next=event.target.closest('[data-view]')?.dataset.view;
  if(!next)return;
  view=next;
  page=1;
  filter={company:filter.company,period:view==='export'?'all':'monthly'};
  load();
});
$('filters').addEventListener('change',event=>{
  if(event.target.name==='period')$('custom-dates').hidden=event.target.value!=='custom';
});
$('filters').addEventListener('submit',event=>{
  event.preventDefault();
  filter={...filter,...Object.fromEntries(new FormData(event.target)),before:null};
  page=1;
  load();
});
$('content').addEventListener('change',event=>{
  if(event.target.name!=='queue_company')return;
  queueCompany=event.target.value;
  callCompany=queueCompany;
  queueMessage='';
  page=1;
  load();
});
$('content').addEventListener('submit',async event=>{
  if(event.target.id==='quick-call-form'){event.preventDefault();await startQuickCall(event.target);return;}
  if(event.target.id!=='export-form')return;
  event.preventDefault();
  const form=new FormData(event.target),submit=event.submitter;
  submit.disabled=true;
  $('notice').textContent='';
  try{
    const query={...filter,...Object.fromEntries(new FormData($('filters')))};
    const response=await api('export',{method:'POST',query,raw:true,body:{reason:form.get('reason'),format:form.get('format'),types:form.getAll('types')}});
    const local=URL.createObjectURL(await response.blob());
    const link=document.createElement('a');
    link.href=local;
    link.download='sales-hub.'+form.get('format');
    link.click();
    setTimeout(()=>URL.revokeObjectURL(local),1000);
  }catch(error){$('notice').textContent=error.message;}
  finally{submit.disabled=false;}
});
document.addEventListener('click',async event=>{
  const item=event.target.closest('[data-action]');
  if(!item)return;
  const {action,id}=item.dataset;
  const kind=view==='pipeline'?'tickets':view;
  try{
    if(action==='close'&&!modalBusy)$('editor').close();
    if(action==='new')edit(kind,kind==='reports'?{data:{period:reportPeriod()||'daily'}}:{});
    if(action==='new-deal')edit('tickets',{},id);
    if(action==='call-outcome')await saveQuickCall(id);
    if(action==='queue-add')queueEditor();
    if(action==='queue-import')openQueueImport();
    if(action==='filter-employee'){
      filter.employee=id;
      await load();
    }
    if(action==='ticket-call'){
      if(callBusy)return;
      if(callTicket)throw new Error(tr('queue_finish_first'));
      const ticket=lastRows.find(row=>row.id===id);
      if(!ticket)return;
      callBusy=true;
      try{
        await beginTicketCall(ticket);
        queueCompany=ticket.company_id;
        view='quick_call';
        page=1;
        await load();
      }finally{callBusy=false;}
    }
    if(action==='queue-edit'){
      const row=queueResult?.rows.find(item=>item.id===id);
      if(row)queueEditor(row);
    }
    if(action==='queue-remove'){
      const row=queueResult?.rows.find(item=>item.id===id);
      if(row)dialog('delete','<p class="wide">'+html(tr('confirm_delete'))+'</p>',async()=>{
        await api('call-queue/'+id,{method:'DELETE',body:{company_id:row.company_id}});
      },null,'delete');
    }
    if(action==='queue-start')await takeQueuedCall(queueResult?.rows.find(item=>item.id===id));
    if(action==='quick-win'){
      const ticket=callTicket;
      if(!ticket||callBusy)return;
      dialog('add_deal',label('value',input('value',ticket.value||0,'number','required min="0" step="any"'))+
        label('outcome_reason',input('outcome_reason','','text','required maxlength="500"')),async values=>{
        const result=await api('tickets/'+ticket.id,{method:'PATCH',body:{revision:ticket.revision,stage:'Closed Won',
          value:values.value,reason:'Quick call: won deal',data:{outcome_reason:values.outcome_reason}}});
        callTicket={...ticket,...result,stage:'Closed Won'};
        if(callResult.event==='call_pending')await saveQuickCall('answered');
      });
    }
    if(action==='copy-ticket')await copyTicket(item);
    if(action==='finish-call'&&!callBusy){
      callTicket=null;
      callResult=null;
      $('notice').textContent='';
      renderQuickCall();
      $('content').querySelector('[name=name]')?.focus();
    }
    if(action==='phase'){
      filter={...filter,phase:id,stage:''};
      page=1;
      await load();
    }
    if(action==='move-deal'){
      const row=lastRows.find(ticket=>ticket.id===id);
      if(row)openMoveDialog(row);
    }
    if(action==='edit')edit(kind,(kind==='members'?members:lastRows).find(row=>(row.id||row.user_id)===id));
    if(action==='report-note')edit('reports',lastDashboard.notes.find(row=>row.id===id));
    if(action==='remove')confirmRemove(kind,(kind==='members'?members:lastRows).find(row=>(row.id||row.user_id)===id));
    if(action==='remove-note')confirmRemove('reports',lastDashboard.notes.find(row=>row.id===id));
    if(action==='page'){page=Number(id);await load();}
    if(action==='calendar'){filter.calendar=id;page=1;await load();}
    if(action==='audit-page'){filter.before=id;await load();}
    if(action==='timeline'){
      const timeline=await api('tickets/'+id+'/timeline');
      const rows=timeline.map(row=>{
        const change=row.current?.stage||row.current?.data?.event||row.current?.data?.title||row.activity||
          (typeof row.current==='string'?row.current:row.reason);
        return [html(row.at),html(tr(row.entity)),html(change?tr(change):'')];
      });
      dialog('timeline','<div class="wide">'+table(['day','type','stage'],rows)+'</div>');
    }
    if(action==='assignment'){
      const member=members.find(row=>row.user_id===id);
      if(!member)return;
      const assigned=new Set(JSON.parse(member.assignments));
      const choices=identity.companies.filter(row=>row.active||assigned.has(row.id)).map(row=>
        '<label class="company-check"><input type="checkbox" name="company_ids" value="'+html(row.id)+'"'+
        (assigned.has(row.id)?' checked':'')+'><span>'+html(row.name)+'</span></label>').join('');
      dialog('assign_companies','<div class="wide"><strong>'+html(member.name)+'</strong><fieldset class="company-checklist"><legend>'+
        html(tr('companies'))+'</legend>'+(choices||empty())+'</fieldset></div>'+why(),async values=>{
        const company_ids=new FormData($('form')).getAll('company_ids');
        await api('assignments/'+id,{method:'PATCH',body:{company_ids,reason:values.reason}});
      });
    }
    if(action==='complete'){
      const row=lastRows.find(task=>task.id===id);
      const complete=values=>api('tasks/'+id,{method:'PATCH',body:{revision:row.revision,reason:values.reason,data:{status:'done'}}});
      if(admin())dialog('complete',why(),complete);
      else{await complete({});await load();}
    }
  }catch(error){$('notice').textContent=error.message;}
});
const closingStage=stage=>['Closed Won','Closed Lost'].includes(stage);
async function movePipelineTicket(row,stage,reason,outcomeReason){
  if(stage===row.stage)return;
  await api('tickets/'+row.id,{method:'PATCH',body:{stage,reason,revision:row.revision,
    ...(outcomeReason?{data:{outcome_reason:outcomeReason}}:{})}});
  filter.phase=Object.keys(salesPhases).find(key=>salesPhases[key].includes(stage));
  filter.stage='';
  page=1;
}

function openMoveDialog(row,droppedStage){
  const stageControl=droppedStage
    ? '<p class="wide">'+html(tr(droppedStage))+'</p>'
    : label('stage',select('stage',stages,row.stage));
  const outcomeField='<div id="move-outcome" class="wide">'+
    label('outcome_reason',input('outcome_reason',row.data.outcome_reason,'text','maxlength="500"'))+'</div>';
  dialog('move_deal',stageControl+outcomeField+(droppedStage?'':why()),values=>
    movePipelineTicket(row,droppedStage||values.stage,
      droppedStage?'Pipeline drag and drop':values.reason,values.outcome_reason));
  const form=$('form');
  const syncOutcome=()=>{
    const closing=closingStage(droppedStage||form.elements.stage.value);
    $('move-outcome').hidden=!closing;
    form.elements.outcome_reason.required=closing;
    form.elements.outcome_reason.disabled=!closing;
  };
  form.elements.stage?.addEventListener('change',syncOutcome);
  syncOutcome();
}

function clearDropTarget(){
  $('content').querySelector('.is-drop-target')?.classList.remove('is-drop-target');
}
$('content').addEventListener('dragstart',event=>{
  const ticket=event.target.closest('[data-ticket]');
  if(!ticket)return;
  event.dataTransfer.effectAllowed='move';
  event.dataTransfer.setData('text/plain',ticket.dataset.ticket);
  ticket.classList.add('is-dragging');
});
$('content').addEventListener('dragend',event=>{
  event.target.closest('[data-ticket]')?.classList.remove('is-dragging');
  clearDropTarget();
});
$('content').addEventListener('dragover',event=>{
  const lane=event.target.closest('[data-stage]');
  if(!lane||!$('content').querySelector('.is-dragging'))return;
  event.preventDefault();
  event.dataTransfer.dropEffect='move';
  if(!lane.classList.contains('is-drop-target')){
    clearDropTarget();
    lane.classList.add('is-drop-target');
  }
});
$('content').addEventListener('dragleave',event=>{
  const lane=event.target.closest('[data-stage]');
  if(lane&&!lane.contains(event.relatedTarget))clearDropTarget();
});
$('content').addEventListener('drop',async event=>{
  const lane=event.target.closest('[data-stage]');
  if(!lane)return;
  event.preventDefault();
  clearDropTarget();
  const row=lastRows.find(ticket=>ticket.id===event.dataTransfer.getData('text/plain'));
  if(!row||row.stage===lane.dataset.stage)return;
  const stage=lane.dataset.stage;
  if(closingStage(stage)&&!row.data.outcome_reason){
    openMoveDialog(row,stage);
    return;
  }
  try{
    await movePipelineTicket(row,stage,'Pipeline drag and drop');
    await load();
  }catch(error){$('notice').textContent=error.message;}
});
$('language').addEventListener('click',()=>{lang=lang==='en'?'ar':'en';localStorage.setItem('salesHubLanguage',lang);language();if(identity)load();});
$('sign-out').addEventListener('click',async()=>{
  try{
    const response=await fetch(backend+'/auth/v1/logout',{method:'POST',headers:{Authorization:'Bearer '+await token()}});
    if(!response.ok)throw new Error(tr('unavailable'));
  }catch(error){$('notice').textContent=error.message;return;}
  for(const key of ['ebookUser','ebookPermissions','ebookAuthSession','ebookProjectLaunch'])localStorage.removeItem(key);
  location.replace('ebook.html');
});
$('theme').addEventListener('click',()=>{
  const next=document.documentElement.dataset.theme==='dark'?'light':'dark';
  document.documentElement.dataset.theme=next;
  localStorage.setItem('ebookThemeModeV3',next);
});
window.addEventListener('storage',event=>{if(event.key==='ebookAuthSession'&&!event.newValue)location.replace('ebook.html');});
document.documentElement.dataset.theme=localStorage.getItem('ebookThemeModeV3')||'light';
language();
try{await reloadIdentity();await load();}
catch(error){
  $('notice').textContent=error.message;
  $('content').setAttribute('aria-busy','false');
  $('content').innerHTML='<a href="ebook.html">'+html(tr('logout'))+'</a>';
}
