import {
  supabase, state, onAuth, ROLE_LABEL, byClass, escapeHtml, displayName, avatarHtml,
  formatDate, formatTime, toast, skeleton, ui,
} from './common.js';

const $ = (id) => document.getElementById(id);
const esc = escapeHtml;
const TABS = [['members', 'Участники'], ['chat', 'Чат класса'], ['tasks', 'Задания']];
let classes = [];
let current = null;
let tab = 'members';
let channel = null;

const isStaff = () => ['teacher', 'admin'].includes(state.profile?.role);

function visibleClasses() {
  const p = state.profile;
  if (!p) return [];
  if (p.role === 'admin') return classes.map((c) => c.name);
  if (p.role === 'teacher') return classes.filter((c) => c.teacher_id === p.id).map((c) => c.name);
  return p.class_name ? [p.class_name] : [];
}

function renderPicker() {
  const list = visibleClasses().sort(byClass);
  if (!list.includes(current)) current = list[0] ?? null;
  $('picker').innerHTML = list.length
    ? list.map((c) => `
        <button data-cls="${esc(c)}" class="rounded-full px-4 py-1.5 text-sm font-semibold transition ${c === current
          ? 'bg-white text-[#A00000] shadow-lg'
          : 'bg-black/20 text-white/80 ring-1 ring-white/20 hover:bg-white/10'}">${esc(c)}</button>`).join('')
    : '<p class="text-sm text-white/70">Вам пока не назначен ни один класс. Обратитесь к администратору.</p>';
  $('tabs').innerHTML = TABS.map(([k, label]) => `
    <button data-tab="${k}" class="rounded-lg px-4 py-2 text-sm font-semibold transition ${k === tab
      ? 'bg-white text-[#A00000] shadow-sm'
      : 'text-white/70 hover:text-white'}">${label}</button>`).join('');
}

async function render() {
  renderPicker();
  unsubscribe();
  if (!current) { $('panel').innerHTML = ''; return; }
  $('panel').innerHTML = skeleton(3);
  if (tab === 'members') await renderMembers();
  if (tab === 'chat') { renderChatShell(); await loadChat(); subscribe(); }
  if (tab === 'tasks') await renderTasks();
}

// ---------- участники ----------
async function renderMembers() {
  const [{ data: members }, { data: aw }, { data: students }] = await Promise.all([
    supabase.from('profiles').select('id,full_name,nickname,avatar_url,role,class_name').eq('class_name', current).order('full_name'),
    supabase.from('awards').select('student_id, award:awards_catalog(name,icon)'),
    isStaff()
      ? supabase.from('profiles').select('id,full_name,nickname,class_name').eq('role', 'student').neq('class_name', current).order('full_name')
      : Promise.resolve({ data: [] }),
  ]);
  const awards = {};
  (aw ?? []).forEach((r) => { (awards[r.student_id] ??= []).push(r.award); });
  const admin = state.profile.role === 'admin';

  const assign = isStaff() && (students ?? []).length ? `
    <form id="assign-form" class="card mb-6 flex flex-col gap-3 p-5 sm:flex-row sm:items-end">
      <div class="flex-1">
        <label class="label">Добавить ученика в класс ${esc(current)}</label>
        <select id="assign-student" class="field">
          ${students.map((s) => `<option value="${s.id}">${esc(s.full_name)} (${esc(s.class_name || 'без класса')})</option>`).join('')}
        </select>
      </div>
      <button class="btn">Добавить</button>
    </form>` : '';

  $('panel').innerHTML = `${assign}
    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      ${(members ?? []).map((m) => memberCard(m, awards[m.id] ?? [], admin)).join('')
        || '<p class="text-white/70">В этом классе пока нет участников.</p>'}
    </div>`;
}

function memberCard(m, awards, admin) {
  const icons = awards.map((a) => `<span title="${esc(a.name)}" class="text-base">${esc(a.icon)}</span>`).join(' ');
  return `
    <div class="card card-hover flex items-center gap-4 p-5">
      ${avatarHtml(m, 'h-12 w-12 text-sm')}
      <div class="min-w-0 flex-1">
        <div class="truncate font-semibold">${esc(displayName(m))}</div>
        <div class="truncate text-xs text-white/60">${esc(m.full_name)} • ${ROLE_LABEL[m.role]}</div>
        <div class="mt-1.5 text-sm">${icons || '<span class="text-white/50">Наград пока нет</span>'}</div>
      </div>
      ${admin ? `<button data-remove="${m.id}" class="btn btn-ghost danger !px-3 !py-1.5 text-xs">Убрать</button>` : ''}
    </div>`;
}

async function assignClass(profileId, className) {
  const { error } = await supabase.rpc('assign_class', { p_profile: profileId, p_class: className });
  if (error) toast('Ошибка: ' + error.message, 'error');
  else { toast(className ? 'Ученик добавлен в класс' : 'Ученик убран из класса'); renderMembers(); }
}

// ---------- чат ----------
function renderChatShell() {
  $('panel').innerHTML = `
    <div class="card flex flex-col overflow-hidden" style="height:64vh">
      <div id="chat-list" class="flex-1 space-y-4 overflow-y-auto bg-black/15 p-5"></div>
      <form id="chat-form" class="flex gap-2 border-t border-white/10 bg-black/10 p-3">
        <input id="chat-input" maxlength="2000" placeholder="Написать в чат класса…" class="field">
        <button class="btn">Отправить</button>
      </form>
    </div>`;
}

async function loadChat() {
  const { data, error } = await supabase.from('messages')
    .select('id,body,created_at,author_id,author:profiles(full_name,nickname,avatar_url,role)')
    .eq('class_name', current)
    .order('created_at', { ascending: true })
    .limit(200);
  const list = $('chat-list');
  if (!list) return;
  if (error) { toast('Чат: ' + error.message, 'error'); return; }
  list.innerHTML = (data ?? []).map(msgHtml).join('')
    || '<p class="py-10 text-center text-sm text-white/60">Сообщений пока нет. Начните беседу!</p>';
  list.scrollTop = list.scrollHeight;
}

function msgHtml(m) {
  const mine = m.author_id === state.profile.id;
  const a = m.author ?? {};
  return `
    <div class="flex gap-3 ${mine ? 'flex-row-reverse' : ''}">
      ${avatarHtml(a, 'h-9 w-9 text-xs')}
      <div class="max-w-[75%] rounded-2xl px-4 py-2.5 shadow-sm ${mine ? 'rounded-tr-sm bg-white text-[#A00000]' : 'rounded-tl-sm bg-black/30'}">
        <div class="text-xs font-semibold ${mine ? 'text-[#A00000]/70' : 'text-white/60'}">${esc(displayName(a))} • ${ROLE_LABEL[a.role] ?? ''}</div>
        <div class="mt-0.5 whitespace-pre-wrap break-words text-sm leading-relaxed">${esc(m.body)}</div>
        <div class="mt-1 text-[10px] ${mine ? 'text-[#A00000]/55' : 'text-white/45'}">${formatTime(m.created_at)}</div>
      </div>
    </div>`;
}

async function sendChat() {
  const input = $('chat-input');
  const body = input.value.trim();
  if (!body) return;
  input.value = '';
  const { error } = await supabase.from('messages').insert({ class_name: current, author_id: state.profile.id, body });
  if (error) { toast('Не отправлено: ' + error.message, 'error'); input.value = body; return; }
  loadChat();
}

function subscribe() {
  channel = supabase.channel('class-chat')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
      if (payload.new?.class_name === current && tab === 'chat') loadChat();
    })
    .subscribe();
}
function unsubscribe() {
  if (channel) { supabase.removeChannel(channel); channel = null; }
}

// ---------- задания ----------
async function renderTasks() {
  const form = isStaff() ? `
    <form id="task-form" class="card mb-6 grid gap-4 p-6 md:grid-cols-3">
      <div class="md:col-span-2">
        <label class="label">Название задания</label>
        <input id="t-title" required placeholder="Например: эссе о истории школы" class="field">
      </div>
      <div>
        <label class="label">Срок сдачи</label>
        <input id="t-due" type="date" class="field">
      </div>
      <div class="md:col-span-3">
        <label class="label">Описание и условия</label>
        <textarea id="t-desc" rows="3" class="field"></textarea>
      </div>
      <div class="flex justify-end md:col-span-3">
        <button class="btn">Выдать задание классу ${esc(current)}</button>
      </div>
    </form>` : '';

  $('panel').innerHTML = `${form}<div id="task-list" class="grid gap-4">${skeleton(2)}</div>`;
  const [t, c, m] = await Promise.all([
    supabase.from('tasks')
      .select('id,title,description,due_date,created_at,author_id,author:profiles(full_name,nickname)')
      .eq('class_name', current)
      .order('created_at', { ascending: false }),
    supabase.from('task_completions').select('task_id,student_id'),
    supabase.from('profiles').select('id').eq('class_name', current).eq('role', 'student'),
  ]);
  if (t.error) { toast('Задания: ' + t.error.message, 'error'); return; }
  const total = (m.data ?? []).length;
  const doneBy = {};
  (c.data ?? []).forEach((r) => { (doneBy[r.task_id] ??= new Set()).add(r.student_id); });
  $('task-list').innerHTML = (t.data ?? []).map((task) => taskCard(task, doneBy[task.id] ?? new Set(), total)).join('')
    || '<div class="card empty"><div class="text-4xl">📝</div><p class="mt-3">Заданий пока нет.</p></div>';
}

function taskCard(t, doneSet, total) {
  const me = state.profile;
  const canDelete = t.author_id === me.id || me.role === 'admin';
  const doneCount = doneSet.size;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  const overdue = t.due_date && new Date(t.due_date + 'T23:59:59') < new Date();
  const due = t.due_date
    ? `<span class="shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${overdue ? 'bg-rose-900/70 text-rose-100' : 'bg-white/15'}">${overdue ? 'просрочено · ' : 'до '}${formatDate(t.due_date + 'T00:00:00')}</span>`
    : '';
  const progress = isStaff() ? `
    <div class="mt-5">
      <div class="mb-1.5 flex justify-between text-xs text-white/70"><span>Выполнили</span><span>${doneCount} из ${total} • ${pct}%</span></div>
      <div class="h-2 overflow-hidden rounded-full bg-black/30"><div class="h-full rounded-full bg-white transition-all duration-500" style="width:${pct}%"></div></div>
    </div>` : '';
  const toggle = me.role === 'student' ? `
    <label class="mt-5 inline-flex cursor-pointer items-center gap-3 rounded-xl bg-black/20 px-4 py-2.5 text-sm font-semibold transition hover:bg-black/30">
      <input type="checkbox" data-done="${t.id}" ${doneSet.has(me.id) ? 'checked' : ''} class="h-4 w-4 accent-white">
      ${doneSet.has(me.id) ? 'Выполнено' : 'Отметить выполненным'}
    </label>` : '';
  return `
    <article class="card p-6">
      <div class="flex items-start justify-between gap-4">
        <div>
          <h3 class="text-lg font-bold">${esc(t.title)}</h3>
          <div class="mt-1 text-xs text-white/60">${esc(displayName(t.author))} • ${formatDate(t.created_at)}</div>
        </div>
        ${due}
      </div>
      ${t.description ? `<p class="mt-3 whitespace-pre-line leading-relaxed text-white/80">${esc(t.description)}</p>` : ''}
      ${progress}
      ${toggle}
      ${canDelete ? `<button data-task-del="${t.id}" class="mt-4 block text-sm font-semibold text-rose-200 hover:text-white">Удалить</button>` : ''}
    </article>`;
}

async function createTask() {
  const { error } = await supabase.from('tasks').insert({
    title: $('t-title').value.trim(),
    description: $('t-desc').value.trim(),
    due_date: $('t-due').value || null,
    class_name: current,
    author_id: state.profile.id,
  });
  if (error) { toast('Ошибка: ' + error.message, 'error'); return; }
  toast('Задание выдано');
  renderTasks();
}

// ---------- события ----------
$('picker').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cls]');
  if (!b) return;
  current = b.dataset.cls;
  render();
});
$('tabs').addEventListener('click', (e) => {
  const b = e.target.closest('[data-tab]');
  if (!b) return;
  tab = b.dataset.tab;
  render();
});
$('panel').addEventListener('click', async (e) => {
  const rm = e.target.closest('[data-remove]');
  if (rm) return assignClass(rm.dataset.remove, '');
  const del = e.target.closest('[data-task-del]');
  if (del) {
    const { error } = await supabase.from('tasks').delete().eq('id', del.dataset.taskDel);
    if (error) toast('Ошибка: ' + error.message, 'error');
    else { toast('Задание удалено'); renderTasks(); }
  }
});
$('panel').addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'assign-form') return assignClass($('assign-student').value, current);
  if (e.target.id === 'chat-form') return sendChat();
  if (e.target.id === 'task-form') return createTask();
});

onAuth(async ({ session, profile }) => {
  $('notice').hidden = !!session;
  unsubscribe();
  if (!session || !profile) {
    $('picker').innerHTML = ''; $('tabs').innerHTML = ''; $('panel').innerHTML = '';
    return;
  }
  const h = location.hash.slice(1);
  if (TABS.some(([k]) => k === h)) tab = h;
  const { data } = await supabase.from('classes').select('id,name,teacher_id').order('name');
  classes = data ?? [];
  if (!current) current = visibleClasses().includes(profile.class_name) ? profile.class_name : null;
  render();
});

// Переход по ссылкам панели (class.html#tasks и т.п.), когда страница уже открыта
window.addEventListener('hashchange', () => {
  const h = location.hash.slice(1);
  if (TABS.some(([k]) => k === h) && h !== tab) { tab = h; render(); }
});

// Ученик отмечает задание выполненным
$('panel').addEventListener('change', async (e) => {
  const cb = e.target.closest('[data-done]');
  if (!cb) return;
  const id = cb.dataset.done;
  const res = cb.checked
    ? await supabase.from('task_completions').insert({ task_id: id, student_id: state.profile.id })
    : await supabase.from('task_completions').delete().eq('task_id', id).eq('student_id', state.profile.id);
  if (res.error) {
    toast('Ошибка: ' + res.error.message, 'error');
    cb.checked = !cb.checked;
    return;
  }
  toast(cb.checked ? 'Задание отмечено как выполненное' : 'Отметка снята');
  renderTasks();
});
