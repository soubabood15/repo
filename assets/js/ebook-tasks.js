(() => {
  const endpoint = 'https://trainer-kb.alisoub60.workers.dev/functions/v1/ebook-tasks';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  async function request(view, method = 'GET', body, id, day) {
    const token = document.getElementById('adminSideMenu')
      ? (await authDb.auth.getSession()).data.session?.access_token
      : await NewtelHrApi.token();
    if (!token) throw Error('Sign in first.');
    const url = new URL(endpoint);
    url.searchParams.set('view',view);
    if (id) url.searchParams.set('id',id);
    if (day) url.searchParams.set('day',day);
    const response = await fetch(url,{method,cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
    const data = await response.json();
    if (response.status === 404 && data.message === 'Not found') {
      throw Error('EJARJAR Tasks is unavailable. The backend needs the Tasks update.');
    }
    if (!response.ok) throw Error(data.message || 'Task request failed.');
    return data;
  }

  document.querySelectorAll('[data-task-view]').forEach(root => {
    const parentView = root.dataset.taskView;
    const employee = parentView === 'employee';
    const notice = document.getElementById('ebookTaskNotice');
    if (notice) notice.innerHTML = '<span></span> <button type="button">View tasks</button><button type="button" aria-label="Dismiss">×</button>';
    notice?.querySelector('button')?.addEventListener('click', () => {
      notice.hidden = true;
      if (view === 'leader') modeButton.click();
      document.querySelector('[data-portal-section="tasks"]')?.click();
    });
    notice?.querySelector('button:last-child')?.addEventListener('click', () => { notice.hidden = true; });
    root.innerHTML = `<div class="task-workspace">
      <button type="button" data-switch hidden>Leader Tasks</button>
      <h2 class="task-title">${parentView === 'leader' ? 'Leader Tasks' : 'EJARJAR TASKS'}</h2>
      ${employee ? `<div class="task-columns handover-composer" data-handover>
        <section class="handover-card" data-kind="completed">
          <h3 class="handover-label"><span aria-hidden="true">✓</span> Completed work</h3>
          <form data-kind="completed">
            <textarea name="body" maxlength="2000" required aria-label="What I completed" placeholder="What did you finish? Example: Completed order #1234."></textarea>
            <button type="submit">Post completed work</button>
          </form>
          <div class="handover-history" data-history="completed"></div>
        </section>
        <section class="handover-card" data-kind="handover">
          <h3 class="handover-label"><span aria-hidden="true">→</span> Next shift</h3>
          <form data-kind="handover">
            <textarea name="body" maxlength="2000" required aria-label="What the next shift needs to do" placeholder="What needs to happen next? Example: Finish invoice #5678."></textarea>
            <button type="submit">Post next shift request</button>
          </form>
          <div class="handover-history" data-history="handover"></div>
        </section>
      </div>` : ''}
      <label data-day hidden>Assignment date<input type="date"></label>
      <form data-create hidden>
        <label>Type<select name="kind"></select></label>
        <label data-person hidden>Employee<select name="assignee"></select></label>
        <label>Task<textarea name="body" maxlength="2000" required></textarea></label>
        <label data-target hidden>Target calls<input name="target" type="number" min="1" max="100000" value="20"></label>
        <button type="submit">Add task</button>
      </form>
      <div role="status" data-status></div>
      <form data-edit hidden>
        <label>Task<textarea name="body" maxlength="2000" required></textarea></label>
        <label data-target hidden>Target calls<input name="target" type="number" min="1" max="100000"></label>
        <button type="submit">Save changes</button><button type="button" data-cancel>Cancel</button>
      </form>
      <div data-list></div>
    </div>`;
    const find = selector => root.querySelector(selector);
    const create = find('[data-create]'), edit = find('[data-edit]'), list = find('[data-list]'), status = find('[data-status]');
    const modeButton = find('[data-switch]'), dayField = find('[data-day] input'), handover = find('[data-handover]');
    const histories = [...root.querySelectorAll('[data-history]')];
    const rendered = new WeakMap();
    let reviewDay = '';
    let view = parentView, data, busy = false, refreshing = false, previousTasks, lastError;
    function configure() {
      root.querySelector('h2').textContent = view === 'leader' ? 'Leader Tasks' : 'EJARJAR TASKS';
      create.hidden = employee && view === 'employee';
      if (handover) handover.hidden = view !== 'employee';
      find('[data-day]').hidden = view !== 'leader';
      edit.hidden = true;
      list.replaceChildren();
      rendered.delete(list);
      create.elements.kind.innerHTML = view === 'leader'
        ? '<option value="checklist">Checklist</option><option value="calls">Call target</option>'
        : '<option value="completed">Completed work</option><option value="handover">Next shift requests</option>';
      find('[data-person]').hidden = view !== 'leader';
      create.elements.assignee.required = view === 'leader';
      create.elements.kind.onchange = () => { create.querySelector('[data-target]').hidden = create.elements.kind.value !== 'calls'; };
      create.elements.kind.onchange();
    }
    function card(task, assigned) {
      const canManage = (data.admin || task.author_id === data.user) && (assigned ? view === 'leader' : task.created_at > data.cutoff);
      const label = assigned && view === 'leader' ? task.assignee_name || task.assignee_id : task.author_name;
      const progress = assigned ? (task.kind === 'calls' ? `${task.progress} / ${task.target} calls` : task.progress ? 'Done' : 'Pending') : '';
      return `<article data-id="${escape(task.id)}"><div class="task-entry-meta"><strong>${escape(label)}</strong><small>${escape(new Date(task.created_at).toLocaleString())}</small></div>
        <p>${escape(task.body)}</p>
        ${assigned ? `<strong>${progress}</strong>` : ''}
        ${assigned && view === 'employee' ? `<div class="task-fields">
          ${task.kind === 'calls' ? `<label>Completed calls<input type="number" min="0" max="${task.target}" value="${task.progress}" data-progress></label><button type="button" data-action="progress">Save progress</button>` : ''}
          <label><span>Done</span><input type="checkbox" data-action="done" ${task.progress === task.target ? 'checked' : ''}></label></div>` : ''}
        ${canManage ? '<button type="button" data-action="edit">Edit</button> <button type="button" data-action="delete">Delete</button>' : ''}
      </article>`;
    }
    function updateList(container,html) {
      if (rendered.get(container) === html || container.contains(document.activeElement)) return;
      container.innerHTML = html;
      rendered.set(container,html);
    }
    function render() {
      const assigned = (data.assigned || []).map(task => card(task,true)).join('') || '<p>No daily assignments.</p>';
      const entries = kind => data.board.filter(task => task.kind === kind).map(task => card(task,false)).join('') || '<p class="task-empty">No entries yet.</p>';
      const section = (title, kind) => `<div class="handover-entries" data-kind="${kind}"><h3>${title}</h3>${entries(kind)}</div>`;
      if (view === 'employee') histories.forEach(history => updateList(history,entries(history.dataset.history)));
      const html = view === 'leader' ? assigned : employee
        ? '<h2>Daily assignments</h2>'+assigned
        : `<div class="task-columns">${section('Completed work','completed')}${section('Next shift requests','handover')}</div>`;
      updateList(list,html);
      if (data.people) {
        dayField.max = data.today;
        dayField.value = data.day;
        create.hidden = data.day !== data.today;
        const select = create.elements.assignee, selected = select.value;
        const options = '<option value="">Choose employee</option>'+data.people.map(person => `<option value="${escape(person.id)}">${escape(person.full_name || person.username)}</option>`).join('');
        if (select.dataset.options !== options) {
          select.innerHTML = options;
          select.dataset.options = options;
          select.value = selected;
        }
      }
    }
    async function refresh() {
      const active = employee ? document.body.classList.contains('ebook-authenticated') : root.classList.contains('active');
      if (!active) {
        if (employee && previousTasks) {
          previousTasks = undefined;
          data = undefined;
          create.hidden = edit.hidden = notice.hidden = true;
          create.elements.kind.replaceChildren();
          status.textContent = '';
          [list,...histories].forEach(container => {
            container.replaceChildren();
            rendered.delete(container);
          });
        }
        return;
      }
      if (refreshing || busy || document.hidden) return;
      refreshing = true;
      const requested = view, requestedDay = reviewDay;
      const visible = !employee || root.classList.contains('portal-view-active');
      try {
        const results = await request(visible ? requested : 'inbox','GET',undefined,undefined,visible && requested === 'leader' ? requestedDay : '');
        const inbox = employee && visible && requested === 'leader' ? await request('inbox') : results;
        if (employee && !document.body.classList.contains('ebook-authenticated')) return;
        if (employee) {
          const tasks = new Set(inbox.assigned.map(task => task.id));
          if (previousTasks?.user === inbox.user) {
            const incoming = [...tasks].filter(id => !previousTasks.ids.has(id));
            if (incoming.length) {
              notice.querySelector('span').textContent = incoming.length === 1 ? 'You have a new daily task.' : `You have ${incoming.length} new daily tasks.`;
              notice.hidden = false;
            }
          }
          previousTasks = {user:inbox.user,ids:tasks};
          modeButton.hidden = !results.leader;
        }
        if (!visible || view !== requested || reviewDay !== requestedDay || busy) return;
        data = results;
        if (lastError) { status.textContent = ''; lastError = false; }
        if (!create.elements.kind.options.length) configure();
        render();
      } catch (error) {
        status.textContent = error.message;
        lastError = true;
      } finally { refreshing = false; }
    }
    async function mutate(method, body, id, after) {
      if (busy) return;
      if ([list,...histories].some(container => container.contains(document.activeElement))) document.activeElement.blur();
      busy = true;
      status.textContent = '';
      try {
        await request(view,method,body,id);
        after?.();
        status.textContent = 'Saved.';
      } catch (error) { status.textContent = error.message; }
      finally { busy = false; void refresh(); }
    }
    dayField.onchange = () => {
      if (!dayField.reportValidity()) return;
      reviewDay = dayField.value === dayField.max ? '' : dayField.value;
      edit.hidden = true;
      void refresh();
    };
    modeButton.onclick = () => {
      view = view === 'leader' ? 'employee' : 'leader';
      modeButton.textContent = view === 'leader' ? 'My tasks' : 'Leader Tasks';
      configure();
      void refresh();
    };
    create.onsubmit = event => {
      event.preventDefault();
      const input = Object.fromEntries(new FormData(create));
      input.target = Number(input.target);
      void mutate('POST',input,undefined,() => { create.elements.body.value = ''; });
    };
    handover?.querySelectorAll('form').forEach(form => {
      form.onsubmit = event => {
        event.preventDefault();
        void mutate('POST',{kind:form.dataset.kind,body:form.elements.body.value},undefined,() => form.reset());
      };
    });
    edit.onsubmit = event => {
      event.preventDefault();
      void mutate('PATCH',{body:edit.elements.body.value,target:Number(edit.elements.target.value)},edit.dataset.id,() => { edit.hidden = true; });
    };
    find('[data-cancel]').onclick = () => { edit.hidden = true; };
    root.addEventListener('click', event => {
      const action = event.target.dataset.action;
      if (!action || action === 'done') return;
      const row = event.target.closest('[data-id]');
      const task = [...(data.board || []),...(data.assigned || [])].find(item => item.id === row.dataset.id);
      if (!task) return;
      if (action === 'delete' && confirm('Delete this task?')) void mutate('DELETE',undefined,task.id);
      if (action === 'progress') {
        const field = row.querySelector('[data-progress]');
        if (field.value !== '' && field.reportValidity()) void mutate('PATCH',{progress:field.valueAsNumber},task.id);
      }
      if (action === 'edit') {
        edit.dataset.id = task.id;
        edit.elements.body.value = task.body;
        edit.elements.target.value = task.target;
        edit.querySelector('[data-target]').hidden = task.kind !== 'calls';
        edit.hidden = false;
        edit.elements.body.focus();
      }
    });
    list.addEventListener('change', event => {
      if (event.target.dataset.action !== 'done') return;
      const task = data.assigned.find(item => item.id === event.target.closest('[data-id]').dataset.id);
      const progress = event.target.checked ? task.target : 0;
      event.target.checked = task.progress === task.target;
      void mutate('PATCH',{progress},task.id);
    });
    root.addEventListener('focusout', () => setTimeout(() => { if (data && !busy) render(); },0));
    new MutationObserver(() => {
      if (employee && root.classList.contains('task-home') && view === 'leader') modeButton.click();
      else void refresh();
    }).observe(root,{attributes:true,attributeFilter:['class']});
    setInterval(refresh,4000);
    document.addEventListener('visibilitychange',refresh);
    void refresh();
  });
})();
