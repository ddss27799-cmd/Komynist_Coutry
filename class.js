import { supabase, state, onAuth, CLASSES, ROLE_LABEL, byClass, escapeHtml, toast, spinner } from './common.js';

const $ = (id) => document.getElementById(id);
let profiles = [];
let awardsByStudent = {};
let selected = 'all';

async function load() {
  $('table').innerHTML = spinner();
  const [p, a] = await Promise.all([
    supabase.from('profiles').select('id,full_name,class_name,role').order('full_name'),
    supabase.from('awards').select('student_id, award:awards_catalog(name,icon)'),
  ]);
  if (p.error) {
    toast('Ошибка загрузки: ' + p.error.message);
    return;
  }
  profiles = p.data ?? [];
  awardsByStudent = {};
  (a.data ?? []).forEach((r) => { (awardsByStudent[r.student_id] ??= []).push(r.award); });
  renderTabs();
  renderTable();
}

function renderTabs() {
  const classes = [...new Set(profiles.map((p) => p.class_name).filter(Boolean))].sort(byClass);
  $('tabs').innerHTML = ['all', ...classes].map((c) => `
    <button data-class="${c}" class="rounded-md px-4 py-2 text-sm font-bold ${c === selected ? 'bg-brand text-white' : 'bg-white text-[#52525B] hover:bg-zinc-100'}">
      ${c === 'all' ? 'Все классы' : escapeHtml(c)}
    </button>`).join('');
}

function renderTable() {
  const list = selected === 'all' ? profiles : profiles.filter((p) => p.class_name === selected);
  if (!list.length) {
    $('table').innerHTML = '<p class="p-6 text-[#52525B]">В этом классе пока нет участников.</p>';
    return;
  }
  const isAdmin = state.profile?.role === 'admin';
  $('table').innerHTML = `
    <table class="w-full text-left text-sm">
      <thead class="bg-zinc-100 text-[#52525B]">
        <tr>
          <th class="px-4 py-3">ФИО</th>
          <th class="px-4 py-3">Класс</th>
          <th class="px-4 py-3">Роль</th>
          <th class="px-4 py-3">Награды</th>
        </tr>
      </thead>
      <tbody>${list.map((p) => row(p, isAdmin)).join('')}</tbody>
    </table>`;
}

function row(p, isAdmin) {
  const awards = awardsByStudent[p.id] ?? [];
  const icons = awards.map((x) => `<span title="${escapeHtml(x.name)}">${escapeHtml(x.icon)}</span>`).join(' ');
  const classCell = isAdmin
    ? `<select data-field="class_name" data-id="${p.id}" class="rounded-md border border-zinc-300 px-2 py-1">
         <option value="">—</option>
         ${CLASSES.map((c) => `<option ${c === p.class_name ? 'selected' : ''}>${c}</option>`).join('')}
       </select>`
    : escapeHtml(p.class_name || '—');
  const roleCell = isAdmin
    ? `<select data-field="role" data-id="${p.id}" class="rounded-md border border-zinc-300 px-2 py-1">
         ${Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}" ${k === p.role ? 'selected' : ''}>${v}</option>`).join('')}
       </select>`
    : ROLE_LABEL[p.role];
  return `
    <tr class="border-t">
      <td class="px-4 py-3 font-medium">${escapeHtml(p.full_name)}</td>
      <td class="px-4 py-3">${classCell}</td>
      <td class="px-4 py-3">${roleCell}</td>
      <td class="px-4 py-3">${awards.length ? `${awards.length} ${icons}` : '—'}</td>
    </tr>`;
}

$('tabs').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-class]');
  if (!btn) return;
  selected = btn.dataset.class;
  renderTabs();
  renderTable();
});

// Админ меняет класс или роль участника
$('table').addEventListener('change', async (e) => {
  const sel = e.target.closest('select[data-field]');
  if (!sel) return;
  const { error } = await supabase.from('profiles')
    .update({ [sel.dataset.field]: sel.value })
    .eq('id', sel.dataset.id);
  if (error) toast('Ошибка: ' + error.message);
  else { toast('Изменения сохранены'); load(); }
});

onAuth(({ session }) => {
  $('notice').hidden = !!session;
  if (session) load();
  else $('table').innerHTML = '';
});
