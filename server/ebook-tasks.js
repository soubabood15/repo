const DAY_MS = 86400000;
const HANDOVER_KINDS = "kind IN ('completed','handover')";

export function cleanupExpiredHandover(db, now = Date.now()) {
  return db.prepare(`DELETE FROM ebook_tasks WHERE ${HANDOVER_KINDS} AND created_at<=?`)
    .bind(now - 2 * DAY_MS).run();
}

export function createEbookTasksHandler({json, currentAccount, ammanDateKey}) {
  return async (request, env, url) => {
    const send = (data, status = 200) => json(data, status, {'Cache-Control':'private, no-store'}, request.headers.get('Origin') || '*');
    const auth = await currentAccount(request, env);
    if (!auth) return send({message:'Sign in first.'}, 401);
    const db = env.trainer_kb;
    const profile = await db.prepare('SELECT username, full_name, role FROM trainer_users WHERE auth_user_id=? AND active=1').bind(auth.account.id).first();
    const role = profile?.role?.toLowerCase();
    if (!['admin','trainer','agent','quality'].includes(role)) return send({message:'Employee access required.'}, 403);
    const user = auth.account.id, admin = role === 'admin', leader = admin || role === 'trainer';
    const today = ammanDateKey(), now = Date.now(), cutoff = now - DAY_MS;
    const expiresBefore = now - 2 * DAY_MS;
    const method = request.method;

    if (method === 'GET') {
      const view = url.searchParams.get('view');
      if ((view === 'leader' && !leader) || (view === 'admin' && !admin)) return send({message:'Access denied.'}, 403);
      if (view === 'admin') {
        const handover = await db.prepare(`SELECT * FROM ebook_tasks WHERE ${HANDOVER_KINDS} AND created_at>? ORDER BY created_at DESC LIMIT 200`).bind(expiresBefore).all();
        return send({board:handover.results, user, admin, leader, cutoff});
      }
      if (view === 'leader') {
        const day = url.searchParams.get('day') || today;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) return send({message:'Choose today or a past date.'},400);
        const [tasks, people] = await Promise.all([
          db.prepare("SELECT t.*, u.full_name AS assignee_name FROM ebook_tasks t LEFT JOIN trainer_users u ON u.auth_user_id=t.assignee_id WHERE t.task_day=? AND t.assignee_id IS NOT NULL AND (? OR t.author_id=?) ORDER BY t.created_at DESC").bind(day, admin ? 1 : 0, user).all(),
          db.prepare("SELECT auth_user_id AS id, username, full_name FROM trainer_users WHERE active=1 AND auth_user_id IS NOT NULL AND role IN ('agent','trainer','quality') ORDER BY full_name,username").all()
        ]);
        return send({assigned:tasks.results, people:people.results, user, admin, leader, cutoff, today, day});
      }
      if (view === 'inbox') {
        const tasks = await db.prepare('SELECT id FROM ebook_tasks WHERE task_day=? AND assignee_id=?').bind(today,user).all();
        return send({assigned:tasks.results,user,admin,leader});
      }
      const [board, tasks] = await Promise.all([
        db.prepare(`SELECT * FROM ebook_tasks WHERE ${HANDOVER_KINDS} AND created_at>? ORDER BY created_at DESC LIMIT 100`).bind(expiresBefore).all(),
        db.prepare('SELECT * FROM ebook_tasks WHERE task_day=? AND assignee_id=? ORDER BY created_at DESC').bind(today, user).all()
      ]);
      return send({board:board.results, assigned:tasks.results, user, admin, leader, cutoff});
    }

    if (!['POST','PATCH','DELETE'].includes(method)) return send({message:'Method not allowed.'},405);
    const input = method === 'DELETE' ? {} : await request.json();
    if (!input || typeof input !== 'object') return send({message:'Invalid task.'},400);
    const body = typeof input.body === 'string' ? input.body.trim() : '';
    const id = url.searchParams.get('id');
    if (method === 'POST') {
      const kind = input.kind;
      const assigned = ['calls','checklist'].includes(kind);
      if (!['completed','handover','calls','checklist'].includes(kind) || !body || body.length > 2000) return send({message:'Enter a task of up to 2,000 characters.'},400);
      const target = kind === 'calls' ? input.target : 1;
      if (!Number.isInteger(target) || target < 1 || target > 100000) return send({message:'Enter a valid call target.'},400);
      if (assigned && !leader) return send({message:'Leader access required.'},403);
      if (assigned && (typeof input.assignee !== 'string' || !await db.prepare("SELECT 1 FROM trainer_users WHERE auth_user_id=? AND active=1 AND role IN ('agent','trainer','quality')").bind(input.assignee).first())) return send({message:'Choose an active employee.'},400);
      await db.prepare('INSERT INTO ebook_tasks(id,kind,body,author_id,author_name,assignee_id,task_day,target,created_at) VALUES(?,?,?,?,?,?,?,?,?)')
        .bind(crypto.randomUUID(),kind,body,user,profile.full_name || profile.username,assigned ? input.assignee : null,today,target,now).run();
      return send({ok:true},201);
    }

    const task = id && await db.prepare('SELECT * FROM ebook_tasks WHERE id=?').bind(id).first();
    if (!task) return send({message:'Task unavailable.'},404);
    const assigned = Boolean(task.assignee_id);
    if (method === 'PATCH' && Object.hasOwn(input,'progress')) {
      if (task.assignee_id !== user || task.task_day !== today) return send({message:'Task unavailable.'},404);
      if (!Number.isInteger(input.progress) || input.progress < 0 || input.progress > task.target) return send({message:'Enter progress within the task target.'},400);
      const result = await db.prepare('UPDATE ebook_tasks SET progress=? WHERE id=? AND assignee_id=? AND task_day=? AND target>=?').bind(input.progress,id,user,today,input.progress).run();
      return result.meta.changes ? send({ok:true}) : send({message:'The task changed. Refresh and retry.'},409);
    }
    if (!admin && (task.author_id !== user || (assigned && !leader))) return send({message:'Task unavailable.'},404);
    if (!assigned && task.created_at <= cutoff) return send({message:'EJARJAR entries are locked after 24 hours.'},409);
    const guard = '(assignee_id IS NOT NULL OR created_at>?)';
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM ebook_tasks WHERE id=? AND '+guard).bind(id,cutoff).run();
      return send({ok:true});
    }
    const target = task.kind === 'calls' ? input.target : 1;
    if (!body || body.length > 2000 || !Number.isInteger(target) || target < 1 || target > 100000) return send({message:'Enter valid task text and target.'},400);
    const result = await db.prepare('UPDATE ebook_tasks SET body=?,target=?,progress=MIN(progress,?) WHERE id=? AND '+guard).bind(body,target,target,id,cutoff).run();
    return result.meta.changes ? send({ok:true}) : send({message:'Task unavailable.'},409);
  };
}
