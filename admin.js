import { supabase, onAuth, ROLE_LABEL, escapeHtml, displayName, avatarHtml, toast, translateAuthError, ui } from './common.js';

const $ = (id) => document.getElementById(id);
const esc = escapeHtml;
let classes = [];
let users = [];

onAuth(({ profile }) => {
  const ok = profile?.role === 'admin';
  $('denied').hidden = ok;
  $('admin-area').hidden = !ok;
  if (ok) loadAll();
});

async function loadAll() {
  const [c, u] = await Promise.all([
    supabase.from('classes').select('id,name,teacher_id').order('name'),
    supabase.from('profiles').select('id,full_name,nickname,avatar_url,role,class_name').order('full_name'),
  ]);
  classes = c.data ?? [];
  users = u.data ?? [];
  renderClasses();
  renderUsers();
  fillSelects();
}

const teachers = () => users.filter((u) => u.role !== 'student');

function fillSelects() {
  $('class-list').innerHTML = classes.map((c) => `<option value="${esc(c.name)}">`).join('');
  $('c-teacher').innerHTML = '<option value="">Без педагога</option>' +
    teachers().map((t) => `<option value="${t.id}">${esc(t.full_name)} (${ROLE_LABEL[t.role]})</option>`).join('');
}

function renderClasses() {
  $('classes').innerHTML = classes.map((c) => `
    <div class="flex flex-wrap items-center gap-3 rounded-xl bg-black/20 p-4 ring-1 ring-white/10">
      <div class="w-20 text-lg font-black">${esc(c.name)}</div>
      <select data-teacher="${c.id}" class="field !w-auto min-w-[12rem] flex-1">
        <option value="">Без педагога</option>
        ${teachers().map((t) => `<option value="${t.id}" ${t.id === c.teacher_id ? 'selected' : ''}>${esc(t.full_name)}</option>`).join('')}
      </select>
      <button data-class-del="${c.id}" class="btn btn-ghost danger !px-3">Удалить</button>
    </div>`).join('') || '<p class="text-white/70">Классов пока нет.</p>';
}

function renderUsers() {
  const q = $('user-search').value.trim().toLowerCase();
  const list = users.filter((u) => !q || `${u.full_name} ${u.nickname} ${u.class_name}`.toLowerCase().includes(q));
  $('users').innerHTML = list.map((u) => {
    const classOpts = ['<option value="">—</option>',
      ...classes.map((c) => `<option ${c.name === u.class_name ? 'selected' : ''}>${esc(c.name)}</option>`)];
    if (u.class_name && !classes.some((c) => c.name === u.class_name)) {
      classOpts.push(`<option selected>${esc(u.class_name)}</option>`);
    }
    return `
      <tr class="border-t border-white/10 transition hover:bg-white/5">
        <td class="px-4 py-3">
          <div class="flex items-center gap-3">
            ${avatarHtml(u, 'h-9 w-9 text-xs')}
            <div>
              <div class="font-semibold">${esc(u.full_name)}</div>
              <div class="text-xs text-white/60">${esc(displayName(u))}</div>
            </div>
          </div>
        </td>
        <td class="px-4 py-3">
          <select data-role="${u.id}" class="field !py-2">
            ${Object.entries(ROLE_LABEL).map(([k, v]) => `<option value="${k}" ${k === u.role ? 'selected' : ''}>${v}</option>`).join('')}
          </select>
        </td>
        <td class="px-4 py-3">
          <select data-class="${u.id}" class="field !py-2">${classOpts.join('')}</select>
        </td>
      </tr>`;
  }).join('') || '<tr><td colspan="3" class="px-4 py-8 text-center text-white/60">Никого не найдено</td></tr>';
}

async function rpc(fn, args, okMsg) {
  const { error } = await supabase.rpc(fn, args);
  if (error) toast('Ошибка: ' + translateAuthError(error.message), 'error');
  else { toast(okMsg); loadAll(); }
}

$('create-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const login = $('n-login').value.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(login)) return toast('Логин: 3–20 символов, латиница, цифры или «_»', 'error');
  const { error } = await supabase.rpc('admin_create_user', {
    p_login: login,
    p_password: $('n-password').value,
    p_full_name: $('n-name').value.trim(),
    p_role: $('n-role').value,
    p_class: $('n-class').value.trim(),
  });
  if (error) return toast('Ошибка: ' + translateAuthError(error.message), 'error');
  e.target.reset();
  toast('Аккаунт создан');
  loadAll();
});

$('class-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await supabase.from('classes').insert({
    name: $('c-name').value.trim(),
    teacher_id: $('c-teacher').value || null,
  });
  if (error) return toast(error.code === '23505' ? 'Такой класс уже есть' : error.message, 'error');
  e.target.reset();
  toast('Класс создан');
  loadAll();
});

$('classes').addEventListener('change', async (e) => {
  const sel = e.target.closest('[data-teacher]');
  if (!sel) return;
  const { error } = await supabase.from('classes').update({ teacher_id: sel.value || null }).eq('id', sel.dataset.teacher);
  if (error) toast('Ошибка: ' + error.message, 'error');
  else { toast('Педагог назначен'); loadAll(); }
});

$('classes').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-class-del]');
  if (!btn || !confirm('Удалить класс? Ученики останутся с этим названием.')) return;
  const { error } = await supabase.from('classes').delete().eq('id', btn.dataset.classDel);
  if (error) toast('Ошибка: ' + error.message, 'error');
  else { toast('Класс удалён'); loadAll(); }
});

$('user-search').addEventListener('input', renderUsers);

$('users').addEventListener('change', (e) => {
  const roleSel = e.target.closest('[data-role]');
  const classSel = e.target.closest('[data-class]');
  if (roleSel) return rpc('admin_set_role', { p_profile: roleSel.dataset.role, p_role: roleSel.value }, 'Роль обновлена');
  if (classSel) return rpc('assign_class', { p_profile: classSel.dataset.class, p_class: classSel.value }, 'Класс обновлён');
});
