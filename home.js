import { supabase, state, onAuth, formatDate, escapeHtml, displayName, skeleton, ROLE_LABEL } from './common.js';

const $ = (id) => document.getElementById(id);
const esc = escapeHtml;

async function loadStats() {
  $('latest').innerHTML = skeleton(3);
  const [a, p, w, l] = await Promise.all([
    supabase.from('activities').select('*', { count: 'exact', head: true }),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'student'),
    supabase.from('awards').select('*', { count: 'exact', head: true }),
    supabase.from('activities').select('id,title,image_url,created_at').order('created_at', { ascending: false }).limit(3),
  ]);
  $('stat-activities').textContent = a.count ?? 0;
  $('stat-participants').textContent = p.count ?? 0;
  $('stat-awards').textContent = w.count ?? 0;

  const items = l.data ?? [];
  $('latest').innerHTML = items.length ? items.map((item) => `
    <a href="activities.html" class="card card-hover group overflow-hidden">
      <div class="h-44 overflow-hidden bg-black/25">
        ${item.image_url ? `<img src="${esc(item.image_url)}" alt="" class="h-full w-full object-cover transition duration-500 group-hover:scale-105">` : ''}
      </div>
      <div class="p-5">
        <div class="text-xs font-medium text-white/60">${formatDate(item.created_at)}</div>
        <h3 class="mt-1.5 font-bold leading-snug">${esc(item.title)}</h3>
      </div>
    </a>`).join('')
    : '<div class="empty col-span-full">Пока нет публикаций.</div>';
}

async function loadCabinet() {
  const me = state.profile;
  $('cabinet').hidden = !me;
  if (!me) return;
  $('cabinet-meta').textContent = `${ROLE_LABEL[me.role]}${me.class_name ? ' • класс ' + me.class_name : ''}`;
  $('cabinet-greeting').textContent = `Здравствуйте, ${displayName(me)}!`;

  const [tasks, done, awards] = await Promise.all([
    me.class_name
      ? supabase.from('tasks').select('id,title,due_date').eq('class_name', me.class_name)
          .order('due_date', { ascending: true, nullsFirst: false })
      : Promise.resolve({ data: [] }),
    supabase.from('task_completions').select('task_id').eq('student_id', me.id),
    supabase.from('awards').select('*', { count: 'exact', head: true }).eq('student_id', me.id),
  ]);
  const doneIds = new Set((done.data ?? []).map((r) => r.task_id));
  const pending = (tasks.data ?? []).filter((t) => !doneIds.has(t.id));
  $('cab-pending').textContent = pending.length;
  $('cab-done').textContent = doneIds.size;
  $('cab-awards').textContent = awards.count ?? 0;
  $('cab-list').innerHTML = pending.slice(0, 4).map((t) => `
    <li class="flex items-center justify-between gap-3 py-3 text-sm">
      <span class="truncate font-medium">${esc(t.title)}</span>
      <span class="shrink-0 text-white/60">${t.due_date ? formatDate(t.due_date + 'T00:00:00') : 'без срока'}</span>
    </li>`).join('')
    || '<li class="py-3 text-sm text-white/65">Все задания выполнены. Отлично!</li>';
}

onAuth(() => { loadCabinet(); });
loadStats();
