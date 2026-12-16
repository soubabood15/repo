function validDate(value){
  return /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}

function localDateTime(value){
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(value)||!validDate(value.slice(0,10)))return null;
  return value.length===16?value+':00':value;
}

const textFields={
  ticket_number:120,
  mistake:250,
  mistake_type:250,
  customer_suggestions:4000,
  contact_category:120,
  notes:4000,
  employee_username:100
};

export function createQualityChatHandler({authenticate,json}){
  return async (request,env,url)=>{
    const reply=(value,status=200)=>json(value,status,{'Cache-Control':'no-store'},request.headers.get('Origin')||'*');
    const profile=await authenticate(request,env);
    if(!profile)return reply({message:'Sign in to access chat evaluations.'},401);
    const role=String(profile.role).trim().toLowerCase();
    if(!['trainer','quality','admin'].includes(role))return reply({message:'Quality access required.'},403);

    const db=env.trainer_kb;
    if(request.method==='GET'){
      const action=url.searchParams.get('action')||'list';
      if(action==='employees'){
        const {results}=await db.prepare("SELECT username, full_name FROM trainer_users WHERE active=1 AND lower(role)='agent' ORDER BY full_name, username").all();
        return reply({role,username:profile.username,employees:results||[]});
      }
      if(!['list','export'].includes(action))return reply({message:'Invalid action.'},400);
      if(action==='export'&&role!=='admin')return reply({message:'Administrator access required to export.'},403);

      const from=url.searchParams.get('from')||'',to=url.searchParams.get('to')||'';
      if((from&&!validDate(from))||(to&&!validDate(to))||(from&&to&&from>to)||(action==='export'&&(!from||!to))){
        return reply({message:'Choose a valid opening date range.'},400);
      }
      const offset=Number(url.searchParams.get('offset')||0);
      if(!Number.isSafeInteger(offset)||offset<0)return reply({message:'Invalid page.'},400);
      const conditions=[],values=[];
      if(from){conditions.push('opened_at >= ?');values.push(from+'T00:00:00')}
      if(to){conditions.push('opened_at <= ?');values.push(to+'T23:59:59')}
      const where=conditions.length?' WHERE '+conditions.join(' AND '):'';
      const {results=[]}=await db.prepare('SELECT * FROM quality_chat_evaluations'+where+' ORDER BY opened_at DESC, id DESC LIMIT 251 OFFSET ?').bind(...values,offset).all();
      return reply({evaluations:results.slice(0,250),has_more:results.length>250});
    }

    const method=request.method;
    if(!['POST','PATCH','DELETE'].includes(method))return reply({message:'Method not allowed.'},405);
    let existing;
    if(method!=='POST'){
      const id=Number(url.searchParams.get('id'));
      if(!Number.isSafeInteger(id)||id<1)return reply({message:'Choose a valid evaluation.'},400);
      existing=await db.prepare('SELECT * FROM quality_chat_evaluations WHERE id=?').bind(id).first();
      if(!existing)return reply({message:'Evaluation not found.'},404);
      if(role!=='admin'&&existing.evaluator_username!==profile.username){
        return reply({message:'You can only change your own evaluations.'},403);
      }
      if(method==='DELETE'){
        const deleted=await db.prepare('DELETE FROM quality_chat_evaluations WHERE id=? AND created_at=? AND evaluator_username=? RETURNING id').bind(id,existing.created_at,existing.evaluator_username).first();
        return deleted?reply(deleted):reply({message:'Evaluation not found.'},404);
      }
    }
    let body;
    try{body=await request.json()}catch{return reply({message:'Invalid evaluation.'},400)}
    const input={};
    for(const [key,max] of Object.entries(textFields)){
      const value=body?.[key]??'';
      if(typeof value!=='string'||value.trim().length>max)return reply({message:'Check the length of the evaluation fields.'},400);
      input[key]=value.trim();
    }
    const delay=body?.delay_minutes??null;
    if(delay!==null&&(!Number.isSafeInteger(delay)||delay<0)){
      return reply({message:'Enter the delay as a whole number of minutes.'},400);
    }
    const requestedDate=body?.opened_at;
    const normalizedDate=typeof requestedDate==='string'&&validDate(requestedDate)?requestedDate+'T00:00:00':requestedDate;
    let opened=localDateTime(normalizedDate);
    if(opened&&existing?.opened_at.slice(0,10)===opened.slice(0,10))opened=existing.opened_at;
    const responded=body?.first_response_at?localDateTime(body.first_response_at):null;
    if(!input.ticket_number||!input.employee_username||!input.contact_category||!opened){
      return reply({message:'Enter the ticket number, opening date, employee, and contact category.'},400);
    }
    if(body?.first_response_at&&(!responded||responded<opened))return reply({message:'The first response must be at or after the opening time.'},400);

    const employee=existing?.employee_username===input.employee_username
      ? {username:existing.employee_username,full_name:existing.employee_name}
      : await db.prepare("SELECT username, full_name FROM trainer_users WHERE username=? AND active=1 AND lower(role)='agent'").bind(input.employee_username).first();
    if(!employee)return reply({message:'Choose an active employee.'},400);
    if(existing){
      const updated=await db.prepare(`UPDATE quality_chat_evaluations SET
        ticket_number=?, opened_at=?, first_response_at=CASE WHEN first_response_at>=? THEN first_response_at END,
        delay_minutes=?, mistake=?, mistake_type=?, customer_suggestions=?, contact_category=?, notes=?, employee_username=?, employee_name=?
        WHERE id=? AND created_at=? AND evaluator_username=? AND NOT EXISTS (
          SELECT 1 FROM quality_chat_evaluations WHERE ticket_number=? AND id<>?
        ) RETURNING id`).bind(
        input.ticket_number,opened,opened,delay,input.mistake,input.mistake_type,input.customer_suggestions,input.contact_category,input.notes,
        employee.username,employee.full_name||employee.username,existing.id,existing.created_at,existing.evaluator_username,input.ticket_number,existing.id
      ).first();
      if(updated)return reply(updated);
      const stillExists=await db.prepare('SELECT id FROM quality_chat_evaluations WHERE id=? AND created_at=? AND evaluator_username=?').bind(existing.id,existing.created_at,existing.evaluator_username).first();
      return stillExists?reply({message:'This ticket has already been evaluated.'},409):reply({message:'Evaluation not found.'},404);
    }
    const saved=await db.prepare(`INSERT INTO quality_chat_evaluations
      (ticket_number, opened_at, first_response_at, delay_minutes, mistake, mistake_type, customer_suggestions, contact_category, notes, employee_username, employee_name, evaluator_username)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(ticket_number) DO NOTHING RETURNING id`).bind(
      input.ticket_number,opened,responded,delay,input.mistake,input.mistake_type,input.customer_suggestions,input.contact_category,input.notes,
      employee.username,employee.full_name||employee.username,profile.username
    ).first();
    if(!saved)return reply({message:'This ticket has already been evaluated.'},409);
    return reply(saved,201);
  };
}
