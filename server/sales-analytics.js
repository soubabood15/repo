import {metrics, stages} from '../assets/js/sales-fields.js';

const dateFormatter = new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Amman',year:'numeric',month:'2-digit',day:'2-digit'});
export const salesDay = (date = new Date()) => dateFormatter.format(date);
export function moveDay(day, count) {
  const date = new Date(day+'T00:00:00Z');
  date.setUTCDate(date.getUTCDate()+count);
  return date.toISOString().slice(0,10);
}
export function salesRange(period, today = salesDay()) {
  const monday = moveDay(today,-((new Date(today).getUTCDay()+6)%7));
  const first = today.slice(0,7)+'-01';
  const month = new Date(first);
  month.setUTCMonth(month.getUTCMonth()+1);
  const next = month.toISOString().slice(0,10);
  switch(period){
    case 'yesterday': return [moveDay(today,-1),moveDay(today,-1)];
    case 'weekly': return [monday,moveDay(monday,6)];
    case 'last_week': return [moveDay(monday,-7),moveDay(monday,-1)];
    case 'monthly': return [first,moveDay(next,-1)];
    case 'last_month': {
      const end=moveDay(first,-1);
      return [end.slice(0,7)+'-01',end];
    }
    default: return [today,today];
  }
}
const empty = () => Object.fromEntries(metrics.map(key=>[key,0]));
const percent = (n,d) => d>0 ? Math.round(n/d*1000)/10 : null;
const closed = ['Closed Won','Closed Lost'];

export function salesAnalytics(rows, snapshots, from, to, currency, status) {
  const totals=empty(), targets={}, daily={}, employees={}, companies={};
  const pipeline=Object.fromEntries(stages.map(stage=>[stage,{count:0,value:0}]));
  const history=new Map(), cohorts={booked:new Set(),completed:new Set(),quoted:new Set(),qualified:new Set(),conversation:new Set()};
  for (const entry of snapshots) {
    const events=history.get(entry.id)||[];
    events.push(entry);
    history.set(entry.id,events);
  }
  function count(row, day, key, amount=1, owner=row.owner_id){
    totals[key]+=amount;
    (daily[day]??=empty())[key]+=amount;
    (employees[owner]??=empty())[key]+=amount;
    (companies[row.company_id]??=empty())[key]+=amount;
  }
  const selectedTickets=new Set();
  for (const row of rows) {
    if(row.kind!=='tickets')continue;
    const events=history.get(row.id)||[];
    const last=events.at(-1);
    if(!last || last.deleted || (status && last.stage!==status))continue;
    selectedTickets.add(row.id);
    const created=last.created_at? salesDay(new Date(last.created_at)):row.day;
    if(created>=from&&created<=to)count(row,created,'leads',1,last.credited_id);
    const stage=pipeline[last.stage];
    stage.count++;
    if(currency)stage.value+=last.value;
    if(!closed.includes(last.stage)){
      if(currency)count(row,to,'pipeline',last.value);
    }else{
      const closing=events.filter((event,index)=>event.stage===last.stage&&events[index-1]?.stage!==last.stage).at(-1);
      if(closing.day>=from&&closing.day<=to){
        count(row,closing.day,last.stage==='Closed Won'?'won':'lost',1,last.credited_id);
        if(currency&&last.stage==='Closed Won')count(row,closing.day,'revenue',last.value,last.credited_id);
      }
    }
    const qualification=events.find(event=>event.stage==='Qualified');
    if(qualification&&qualification.day>=from&&qualification.day<=to){
      cohorts.qualified.add(row.id);
      count(row,qualification.day,'qualified',1,last.credited_id);
    }
  }
  for (const row of rows) {
    if(row.deleted || row.day<from || row.day>to || (status && !selectedTickets.has(row.ticket_id)))continue;
    if(row.kind==='targets'){
      targets[row.data.metric]=(targets[row.data.metric]||0)+row.data.amount;
      continue;
    }
    if(row.kind!=='activities'||(status&&!selectedTickets.has(row.ticket_id)))continue;
    const event=row.data.event;
    if(event==='work_log'){count(row,row.day,'hours',row.data.hours);continue;}
    if(event==='call_pending'){count(row,row.day,'attempts');continue;}
    if(['unanswered','answered','conversation','decision_maker','not_interested','callback_requested'].includes(event)){
      count(row,row.day,'attempts');
      count(row,row.day,event==='unanswered'?'unanswered':'answered');
      if(['conversation','decision_maker','not_interested','callback_requested'].includes(event)){
        count(row,row.day,'conversations');
        if(row.ticket_id)cohorts.conversation.add(row.ticket_id);
      }
      if(event==='decision_maker')count(row,row.day,'decision_makers');
    }
    const metric={follow_up:'follow_ups',meeting_booked:'booked',meeting_completed:'completed',quotation:'quotes'}[event];
    if(metric)count(row,row.day,metric);
    const cohort={meeting_booked:'booked',meeting_completed:'completed',quotation:'quoted'}[event];
    if(cohort&&row.ticket_id)cohorts[cohort].add(row.ticket_id);
  }
  totals.planned_hours=targets.planned_hours??null;
  if(!currency){totals.revenue=null;totals.pipeline=null;}
  const overlap=(first,second)=>percent([...first].filter(id=>second.has(id)).length,first.size);
  return {
    totals,targets,daily,employees,companies,pipeline,currency,
    achievement:Object.fromEntries(Object.entries(targets).map(([key,target])=>[key,totals[key]===null?null:percent(totals[key],target)])),
    rates:{
      answer:percent(totals.answered,totals.attempts),conversation:percent(totals.conversations,totals.answered),
      qualification:overlap(cohorts.conversation,cohorts.qualified),booking:overlap(cohorts.qualified,cohorts.booked),
      attendance:overlap(cohorts.booked,cohorts.completed),quotation:overlap(cohorts.completed,cohorts.quoted),
      win:percent(totals.won,totals.won+totals.lost),hours:percent(totals.hours,totals.planned_hours),
      average_deal:currency&&totals.won?totals.revenue/totals.won:null
    }
  };
}
