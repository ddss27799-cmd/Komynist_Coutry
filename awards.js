import { supabase, state, onAuth, ROLE_LABEL, byClass, escapeHtml, formatDate, toast, spinner } from './common.js';

const $ = (id) => document.getElementById(id);
let students = [];

async function loadCatalog() {
  const { data, error } = await supabase.from('awards_catalog').select('*').order('name');
  if (error) {
    toast('Ошибка каталога: ' + error.message);
    return;
  }
  const catalog = data ?? [];
  $('catalog').innerHTML = catalog.map((c) => `
    <div class="rounded-lg bg-white p-6 shadow-sm">
      <div class="text-4xl">${escapeHtml(c.icon)}</div>
      <h3 class="mt-3 font-bold">${escapeHtml(c.name)}</h3>
      <p class="mt-1 text-sm text-[#52525B]">${escapeHtml(c.description)}</p>
    </div>`).join('');
  $('give-award').innerHTML = catalog
    .map((c) => `<option value="${c.id}">${escapeHtml(c.icon)} ${escapeHtml(c.name)}</option>`).join('');
}

async function loadStudents() {
  const { data } = await supabase.from('profiles').select('id,full_name,class_name').eq('role', 'student').order('full_name');
  students = data ?? [];
  const classes = [...new Set(students.map((s) => s.class_name).filter(Boolean))].sort(byClass);
  $('give-class').innerHTML = ['<option value="">Все классы</option>', ...classes.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`)].join('');
  fillStudents();
}

function fillStudents() {
  const cls = $('give-class').value;
  const list = cls ? students.filter((s) => s.class_name === cls) : students;
  $('give-student').innerHTML = list.length
    ? list.map((s) => `<option value="${s.id}">${escapeHtml(s.full_name)} (${escapeHtml(s.class_name || '—')})</option>`).join('')
    : '<option value="">Учеников нет</option>';
}
$('give-class').addEventListener('change', fillStudents);

async function loadBoard() {
  $('board').innerHTML = spinner();
  const { data, error } = await supabase.from('awards')
    .select(`id, comment, created_at,
             student:profiles!awards_student_id_fkey(full_name, class_name),
             giver:profiles!awards_given_by_fkey(full_name, role),
             award:awards_catalog(name, icon)`)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) {
    $('board').innerHTML = '';
    toast('Ошибка загрузки: ' + error.message);
    return;
  }
  const rows = data ?? [];
  $('board').innerHTML = rows.length ? rows.map((r) => `
    <article class="flex gap-4 rounded-lg bg-white p-5 shadow-sm">
      <div class="text-4xl">${escapeHtml(r.award?.icon ?? '🏅')}</div>
      <div class="flex-1">
        <div class="font-bold">${escapeHtml(r.award?.name ?? '')}</div>
        <div class="text-sm">${escapeHtml(r.student?.full_name ?? '—')}${r.student?.class_name ? `, ${escapeHtml(r.student.class_name)}` : ''}</div>
        ${r.comment ? `<p class="mt-2 text-sm text-[#52525B]">${escapeHtml(r.comment)}</p>` : ''}
        <div class="mt-2 text-xs text-[#52525B]">Выдал: ${escapeHtml(r.giver?.full_name ?? '—')} (${ROLE_LABEL[r.giver?.role] ?? ''}) • ${formatDate(r.created_at)}</div>
      </div>
    </article>`).join('') : '<p class="text-[#52525B]">Наград пока нет.</p>';
}

$('give-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!$('give-student').value) {
    toast('Выберите ученика');
    return;
  }
  const { error } = await supabase.from('awards').insert({
    student_id: $('give-student').value,
    award_id: $('give-award').value,
    given_by: state.profile.id,
    comment: $('give-comment').value.trim(),
  });
  if (error) {
    toast('Ошибка: ' + error.message);
    return;
  }
  $('give-comment').value = '';
  toast('Награда выдана');
  loadBoard();
});

onAuth(({ profile }) => {
  const canGive = profile && (profile.role === 'teacher' || profile.role === 'admin');
  $('give-section').hidden = !canGive;
  if (canGive) loadStudents();
  loadBoard();
});

loadCatalog();
