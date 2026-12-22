import { supabase, state, onAuth, ROLE_LABEL, byClass, escapeHtml, formatDate, toast, skeleton, ui } from './common.js';

const $ = (id) => document.getElementById(id);
const esc = escapeHtml;
let students = [];

const isStaff = () => ['teacher', 'admin'].includes(state.profile?.role);

async function loadCatalog() {
  $('catalog').innerHTML = skeleton(3);
  const { data, error } = await supabase.from('awards_catalog').select('*').order('name');
  if (error) { toast('Каталог: ' + error.message, 'error'); return; }
  const catalog = data ?? [];
  const staff = isStaff();
  $('catalog').innerHTML = catalog.map((c) => `
    <div class="card card-hover group relative p-6">
      <div class="flex h-16 w-16 items-center justify-center rounded-2xl bg-white/10 text-4xl">${esc(c.icon)}</div>
      <h3 class="mt-4 font-bold">${esc(c.name)}</h3>
      <p class="mt-1 text-sm leading-relaxed text-white/65">${esc(c.description)}</p>
      ${staff ? `<button data-cat-del="${c.id}" class="absolute right-4 top-4 hidden text-xs font-semibold text-rose-200 hover:text-white group-hover:block">Удалить</button>` : ''}
    </div>`).join('') || '<p class="text-white/70">Каталог пуст.</p>';
  $('give-award').innerHTML = catalog.map((c) => `<option value="${c.id}">${esc(c.icon)} ${esc(c.name)}</option>`).join('');
}

async function loadStudents() {
  const { data } = await supabase.from('profiles').select('id,full_name,class_name').eq('role', 'student').order('full_name');
  students = data ?? [];
  const classes = [...new Set(students.map((s) => s.class_name).filter(Boolean))].sort(byClass);
  $('give-class').innerHTML = ['<option value="">Все классы</option>',
    ...classes.map((c) => `<option value="${esc(c)}">${esc(c)}</option>`)].join('');
  fillStudents();
}

function fillStudents() {
  const cls = $('give-class').value;
  const list = cls ? students.filter((s) => s.class_name === cls) : students;
  $('give-student').innerHTML = list.length
    ? list.map((s) => `<option value="${s.id}">${esc(s.full_name)} (${esc(s.class_name || '—')})</option>`).join('')
    : '<option value="">Учеников нет</option>';
}
$('give-class').addEventListener('change', fillStudents);

async function loadBoard() {
  $('board').innerHTML = skeleton(4);
  const { data, error } = await supabase.from('awards')
    .select(`id, comment, created_at,
             student:profiles!awards_student_id_fkey(full_name, class_name),
             giver:profiles!awards_given_by_fkey(full_name, role),
             award:awards_catalog(name, icon)`)
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) { $('board').innerHTML = ''; toast('Доска почёта: ' + error.message, 'error'); return; }
  $('board').innerHTML = (data ?? []).map((r) => `
    <article class="card flex gap-4 p-5">
      <div class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-3xl">${esc(r.award?.icon ?? '🏅')}</div>
      <div class="min-w-0 flex-1">
        <div class="font-bold">${esc(r.award?.name ?? '')}</div>
        <div class="text-sm text-white/85">${esc(r.student?.full_name ?? '—')}${r.student?.class_name ? ` • ${esc(r.student.class_name)}` : ''}</div>
        ${r.comment ? `<p class="mt-2 text-sm leading-relaxed text-white/65">${esc(r.comment)}</p>` : ''}
        <div class="mt-3 text-xs text-white/50">Выдал: ${esc(r.giver?.full_name ?? '—')} ${r.giver?.role ? `(${ROLE_LABEL[r.giver.role]})` : ''} • ${formatDate(r.created_at)}</div>
      </div>
    </article>`).join('') || '<p class="text-white/70">Наград пока нет.</p>';
}

$('give-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  if (!$('give-student').value) return toast('Выберите ученика', 'error');
  const { error } = await supabase.from('awards').insert({
    student_id: $('give-student').value,
    award_id: $('give-award').value,
    given_by: state.profile.id,
    comment: $('give-comment').value.trim(),
  });
  if (error) return toast('Ошибка: ' + error.message, 'error');
  $('give-comment').value = '';
  toast('Награда выдана');
  loadBoard();
});

$('cat-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await supabase.from('awards_catalog').insert({
    name: $('c-name').value.trim(),
    icon: $('c-icon').value.trim() || '🏅',
    description: $('c-desc').value.trim(),
  });
  if (error) return toast(error.code === '23505' ? 'Такое достижение уже есть' : error.message, 'error');
  e.target.reset();
  $('c-icon').value = '🏅';
  toast('Достижение добавлено в каталог');
  loadCatalog();
});

$('catalog').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-cat-del]');
  if (!btn || !confirm('Удалить достижение из каталога?')) return;
  const { error } = await supabase.from('awards_catalog').delete().eq('id', btn.dataset.catDel);
  if (error) toast('Ошибка: ' + error.message, 'error');
  else { toast('Достижение удалено'); loadCatalog(); }
});

onAuth(({ profile }) => {
  const staff = ['teacher', 'admin'].includes(profile?.role);
  $('give-section').hidden = !staff;
  $('catalog-section').hidden = !staff;
  if (staff) loadStudents();
  loadCatalog();
  loadBoard();
});
