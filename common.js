import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Publishable (anon) ключ безопасен в клиенте: данные защищают RLS-политики из schema.sql.
const SUPABASE_URL = 'https://ofvgvdduvxpvjdkvbsdg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_zx-5BHJDkn0B_C17RuoiJg_QpSmhgK8';
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const ROLE_LABEL = { student: 'Ученик', teacher: 'Педагог', admin: 'Администратор' };
export const LOGIN_PATTERN = /^[a-z0-9_]{3,20}$/;
export const byClass = (a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b);

export const ui = {
  input: 'field',
  btn: 'btn',
  btnGhost: 'btn btn-ghost',
  card: 'card',
  label: 'label',
};

export const state = { session: null, profile: null };
let ready = false;
const waiters = [];

// ---------- утилиты ----------
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
export const formatTime = (iso) =>
  new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
export function shortName(fullName) {
  const [last, ...rest] = (fullName ?? '').split(' ');
  return rest.length ? `${last} ${rest.map((p) => p[0] + '.').join('')}` : last;
}
export const displayName = (p) => p?.nickname || shortName(p?.full_name) || '—';
export const skeleton = (n = 3) => Array.from({ length: n }, () => '<div class="skeleton h-20 w-full"></div>').join('');

export function avatarHtml(p, cls = 'h-10 w-10') {
  if (p?.avatar_url) {
    return `<img src="${escapeHtml(p.avatar_url)}" alt="" class="${cls} shrink-0 rounded-full object-cover ring-2 ring-white/30">`;
  }
  const letters = (p?.nickname || p?.full_name || '?').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  return `<span class="${cls} inline-flex shrink-0 items-center justify-center rounded-full bg-white/15 font-bold text-white ring-2 ring-white/30">${escapeHtml(letters)}</span>`;
}

export function toast(message, type = 'success') {
  let wrap = document.getElementById('toasts');
  if (!wrap) {
    wrap = document.createElement('div');
    wrap.id = 'toasts';
    wrap.className = 'fixed right-4 top-24 z-[60] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2';
    document.body.appendChild(wrap);
  }
  const el = document.createElement('div');
  el.className = `toast-in rounded-xl px-4 py-3 text-sm font-medium shadow-2xl ${type === 'error'
    ? 'bg-[#3b0000] text-rose-100 ring-1 ring-rose-300/40'
    : 'bg-white text-[#A00000]'}`;
  el.textContent = message;
  wrap.appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .3s'; el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 3200);
}

export function translateAuthError(msg = '') {
  if (msg.includes('Invalid login')) return 'Неверный логин или пароль';
  if (msg.includes('already registered') || msg.includes('duplicate key')) return 'Такой логин уже занят';
  if (msg.includes('Password should be') || msg.includes('не менее 6')) return 'Пароль должен содержать не менее 6 символов';
  return msg;
}

// ---------- авторизация ----------
// Логин без почты: Supabase требует email, поэтому логин превращается во внутренний адрес. Письма не отправляются.
const toEmail = (login) => `${login.trim().toLowerCase()}@school49.app`;

supabase.auth.onAuthStateChange(async (_event, session) => {
  state.session = session;
  state.profile = null;
  if (session) {
    const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
    state.profile = data;
  }
  renderNavbar();
  renderStaffBar();
  if (location.hash) setTimeout(scrollToHash, 500);
  if (!ready) {
    ready = true;
    waiters.splice(0).forEach((fn) => fn(state));
  } else {
    window.dispatchEvent(new CustomEvent('auth-changed'));
  }
});

export function onAuth(fn) {
  if (ready) fn(state); else waiters.push(fn);
  window.addEventListener('auth-changed', () => fn(state));
}

export async function signIn(login, password) {
  const { error } = await supabase.auth.signInWithPassword({ email: toEmail(login), password });
  if (error) throw new Error(translateAuthError(error.message));
}

export async function signUp(login, password, meta) {
  const { data, error } = await supabase.auth.signUp({
    email: toEmail(login),
    password,
    options: { data: { ...meta, login: login.trim().toLowerCase() } },
  });
  if (error) throw new Error(translateAuthError(error.message));
  return !!data.session;
}

export async function signOut() {
  await supabase.auth.signOut();
  toast('Вы вышли из аккаунта');
}

export async function reloadProfile() {
  if (!state.session) return;
  const { data } = await supabase.from('profiles').select('*').eq('id', state.session.user.id).single();
  state.profile = data;
  renderNavbar();
  window.dispatchEvent(new CustomEvent('auth-changed'));
}

// ---------- шапка и меню профиля ----------
function renderNavbar() {
  const el = document.getElementById('navbar');
  if (!el) return;
  const cur = location.pathname.split('/').pop() || 'index.html';
  const p = state.profile;
  const pages = [
    ['index.html', 'Главная'],
    ['activities.html', 'Активности'],
    ['board.html', 'Доска'],
    ['class.html', 'Класс'],
    ['awards.html', 'Награды'],
  ];
  if (p?.role === 'admin') pages.push(['admin.html', 'Админ']);
  const links = pages.map(([href, label]) =>
    `<a href="${href}" class="rounded-lg px-3 py-2 text-sm font-medium transition ${href === cur ? 'bg-white/15 text-white' : 'text-white/75 hover:bg-white/10 hover:text-white'}">${label}</a>`
  ).join('');

  const right = p ? `
    <div class="relative">
      <button id="profile-btn" class="flex items-center gap-2.5 rounded-full bg-white/10 py-1 pl-1 pr-3 transition hover:bg-white/20">
        ${avatarHtml(p, 'h-9 w-9 text-xs')}
        <span class="hidden text-left leading-tight sm:block">
          <span class="block text-sm font-semibold">${escapeHtml(displayName(p))}</span>
          <span class="block text-[11px] text-white/65">${ROLE_LABEL[p.role]}${p.class_name ? ' • ' + escapeHtml(p.class_name) : ''}</span>
        </span>
      </button>
      <div id="profile-menu" hidden class="menu-panel absolute right-0 mt-2 w-60 overflow-hidden rounded-2xl py-1 shadow-2xl">
        <div class="border-b border-white/10 px-4 py-3">
          <div class="font-semibold">${escapeHtml(p.full_name)}</div>
          <div class="text-xs text-white/65">${ROLE_LABEL[p.role]}${p.class_name ? ' • ' + escapeHtml(p.class_name) : ''}</div>
        </div>
        <button data-action="profile" class="menu-item">Профиль и аватар</button>
        <button data-action="logout" class="menu-item text-rose-200">Выйти</button>
      </div>
    </div>`
    : `<a href="login.html" class="rounded-xl border border-white/70 px-4 py-2 text-sm font-semibold transition hover:bg-white hover:text-[#A00000]">Вход</a>`;

  el.innerHTML = `
    <div class="mx-auto flex h-[72px] max-w-7xl items-center justify-between gap-4 px-5">
      <a href="index.html" class="flex items-center gap-3">
        <span class="flex h-10 w-10 items-center justify-center rounded-full border border-white/70">
          <svg viewBox="0 0 24 24" class="h-5 w-5 fill-current" aria-hidden="true"><path d="M12 2l2.9 6.9 7.1.6-5.4 4.7 1.6 7L12 17.8 5.8 21.2l1.6-7L2 9.5l7.1-.6z"/></svg>
        </span>
        <span class="leading-tight">
          <span class="block text-base font-black tracking-tight">ШКОЛА 49</span>
          <span class="block text-[10px] tracking-[0.25em] text-white/70">СПЕЦИАЛЬНАЯ АКЦИЯ</span>
        </span>
      </a>
      <nav class="hidden items-center gap-1 md:flex">${links}</nav>
      <div class="flex items-center gap-2">
        ${right}
        <button id="burger" class="rounded-lg p-2 hover:bg-white/10 md:hidden" aria-label="Меню">
          <svg viewBox="0 0 24 24" class="h-6 w-6" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
        </button>
      </div>
    </div>
    <nav id="mobile-nav" hidden class="flex flex-col gap-1 border-t border-white/10 px-5 py-3 md:hidden">${links}</nav>`;
}

document.addEventListener('click', (e) => {
  if (e.target.closest('#burger')) {
    document.getElementById('mobile-nav')?.toggleAttribute('hidden');
    return;
  }
  const menu = document.getElementById('profile-menu');
  if (e.target.closest('#profile-btn')) { menu?.toggleAttribute('hidden'); return; }
  if (menu && !menu.hidden && !e.target.closest('#profile-menu')) menu.hidden = true;
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'logout') { if (menu) menu.hidden = true; signOut(); }
  if (action === 'profile') { if (menu) menu.hidden = true; openProfileModal(); }
  if (action === 'new-class') openClassModal();
});

export function openProfileModal() {
  const p = state.profile;
  if (!p) return;
  document.getElementById('profile-modal')?.remove();
  const m = document.createElement('div');
  m.id = 'profile-modal';
  m.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm';
  m.innerHTML = `
    <form class="modal-panel toast-in w-full max-w-md space-y-5 p-6">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-bold">Профиль</h2>
        <button type="button" data-close class="text-2xl leading-none text-white/60 hover:text-white">×</button>
      </div>
      <div class="flex items-center gap-5">
        <div id="pm-avatar">${avatarHtml(p, 'h-20 w-20 text-xl')}</div>
        <label class="btn btn-ghost cursor-pointer">Выбрать фото
          <input id="pm-file" type="file" accept="image/*" hidden>
        </label>
      </div>
      <div>
        <label class="label">Ник</label>
        <input id="pm-nick" maxlength="24" class="field" value="${escapeHtml(p.nickname)}" placeholder="Как вас показывать">
      </div>
      <div class="rounded-xl bg-black/20 p-4 text-sm text-white/80">
        <div><span class="text-white/50">ФИО:</span> ${escapeHtml(p.full_name)}</div>
        <div><span class="text-white/50">Роль:</span> ${ROLE_LABEL[p.role]}</div>
        <div><span class="text-white/50">Класс:</span> ${escapeHtml(p.class_name || '—')}</div>
      </div>
      <div class="flex justify-end gap-2">
        <button type="button" data-close class="btn btn-ghost">Отмена</button>
        <button id="pm-save" class="btn">Сохранить</button>
      </div>
    </form>`;

  let file = null;
  m.querySelector('#pm-file').addEventListener('change', (e) => {
    file = e.target.files[0] ?? null;
    if (file) {
      m.querySelector('#pm-avatar').innerHTML =
        `<img src="${URL.createObjectURL(file)}" alt="" class="h-20 w-20 rounded-full object-cover">`;
    }
  });
  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.remove(); });
  m.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = m.querySelector('#pm-save');
    btn.disabled = true;
    btn.textContent = 'Сохраняем…';
    try {
      const update = { nickname: m.querySelector('#pm-nick').value.trim() };
      if (file) {
        const ext = file.name.split('.').pop().toLowerCase();
        const path = `${state.session.user.id}/${crypto.randomUUID()}.${ext}`;
        const { error: upErr } = await supabase.storage.from('avatars').upload(path, file);
        if (upErr) throw upErr;
        update.avatar_url = supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
      }
      const { error } = await supabase.from('profiles').update(update).eq('id', state.session.user.id);
      if (error) throw error;
      m.remove();
      await reloadProfile();
      toast('Профиль сохранён');
    } catch (err) {
      toast('Ошибка: ' + err.message, 'error');
      btn.disabled = false;
      btn.textContent = 'Сохранить';
    }
  });
  document.body.appendChild(m);
}

// ---------- панель педагога и администратора (сверху на каждой странице) ----------
function renderStaffBar() {
  const navbar = document.getElementById('navbar');
  if (!navbar) return;
  let bar = document.getElementById('staffbar');
  const p = state.profile;
  if (!p || !['teacher', 'admin'].includes(p.role)) { bar?.remove(); return; }
  // Панель живёт внутри закреплённой шапки, поэтому всегда видна сверху страницы
  bar?.remove();
  bar = document.createElement('div');
  bar.id = 'staffbar';
  navbar.appendChild(bar);
  const isAdmin = p.role === 'admin';
  const items = isAdmin
    ? [
        ['Создать аккаунт', 'admin.html#create-form'],
        ['Классы', 'admin.html#classes'],
        ['Пользователи', 'admin.html#user-search'],
        ['Награды', 'awards.html#give-section'],
        ['Доска', 'board.html#post-form'],
      ]
    : [
        ['Задания', 'class.html#tasks'],
        ['Ученики класса', 'class.html#members'],
        ['Выдать награду', 'awards.html#give-section'],
        ['Доска', 'board.html#post-form'],
        ['Активности', 'activities.html#publish-form'],
      ];
  bar.className = 'border-b border-white/10 bg-black/25 backdrop-blur';
  bar.innerHTML = `
    <div class="mx-auto flex max-w-7xl flex-wrap items-center gap-2 px-5 py-3">
      <span class="mr-2 text-xs font-semibold uppercase tracking-[0.2em] text-white/60">${isAdmin ? 'Панель администратора' : 'Панель педагога'}</span>
      <button data-action="new-class" class="btn !py-1.5 !text-xs">+ Создать класс</button>
      ${items.map(([label, href]) => `<a href="${href}" class="btn btn-ghost !py-1.5 !text-xs">${label}</a>`).join('')}
    </div>`;
}

// ---------- создание класса (педагог — себя педагогом, админ — любого) ----------
export async function openClassModal() {
  const p = state.profile;
  if (!p || !['teacher', 'admin'].includes(p.role)) return;
  document.getElementById('class-modal')?.remove();
  const isAdmin = p.role === 'admin';

  let teacherField = `<p class="text-sm text-white/70">Вы станете педагогом этого класса. Учеников добавляйте на странице «Класс».</p>`;
  if (isAdmin) {
    const { data } = await supabase.from('profiles').select('id,full_name,role')
      .in('role', ['teacher', 'admin']).order('full_name');
    teacherField = `
      <div>
        <label class="label">Педагог</label>
        <select id="cm-teacher" class="field">
          <option value="">Без педагога</option>
          ${(data ?? []).map((t) => `<option value="${t.id}">${escapeHtml(t.full_name)} (${ROLE_LABEL[t.role]})</option>`).join('')}
        </select>
      </div>`;
  }

  const m = document.createElement('div');
  m.id = 'class-modal';
  m.className = 'fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm';
  m.innerHTML = `
    <form class="modal-panel toast-in w-full max-w-md space-y-5 p-6">
      <div class="flex items-center justify-between">
        <h2 class="text-lg font-bold">Создать класс</h2>
        <button type="button" data-close class="text-2xl leading-none text-white/60 hover:text-white">×</button>
      </div>
      <div>
        <label class="label">Название класса</label>
        <input id="cm-name" required class="field" placeholder="Например, 10Б">
      </div>
      ${teacherField}
      <div class="flex justify-end gap-2">
        <button type="button" data-close class="btn btn-ghost">Отмена</button>
        <button class="btn">Создать</button>
      </div>
    </form>`;

  m.addEventListener('click', (e) => { if (e.target === m || e.target.closest('[data-close]')) m.remove(); });
  m.querySelector('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = m.querySelector('#cm-name').value.trim();
    const teacher_id = isAdmin ? (m.querySelector('#cm-teacher').value || null) : p.id;
    const { error } = await supabase.from('classes').insert({ name, teacher_id });
    if (error) return toast(error.code === '23505' ? 'Такой класс уже есть' : 'Ошибка: ' + error.message, 'error');
    m.remove();
    toast(`Класс «${name}» создан`);
    window.dispatchEvent(new CustomEvent('auth-changed'));
  });
  document.body.appendChild(m);
}

// ---------- переход по якорям (#...) ----------
function scrollToHash() {
  const id = location.hash.slice(1);
  if (!id) return;
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
window.addEventListener('hashchange', scrollToHash);

// ---------- подвал (на всех страницах) ----------
document.body.insertAdjacentHTML('beforeend', `
  <footer class="mt-16 border-t border-white/10 bg-black/20">
    <div class="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-6 py-6 text-xs text-white/60 sm:flex-row">
      <span>© ${new Date().getFullYear()} Школа 49 • Специальная акция</span>
      <span class="flex gap-5">
        <a href="index.html" class="hover:text-white">Главная</a>
        <a href="board.html" class="hover:text-white">Доска</a>
        <a href="awards.html" class="hover:text-white">Награды</a>
        <a href="login.html" class="hover:text-white">Вход</a>
      </span>
    </div>
  </footer>`);
