import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm';

// Publishable (anon) ключ можно хранить в клиентском коде: доступ ограничивают RLS-политики из schema.sql.
const SUPABASE_URL = 'https://ofvgvdduvxpvjdkvbsdg.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_zx-5BHJDkn0B_C17RuoiJg_QpSmhgK8';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

export const ROLE_LABEL = { student: 'Ученик', teacher: 'Педагог', admin: 'Администратор' };
export const CLASSES = ['8А', '9А', '9Б', '10А', '11А'];
export const LOGIN_PATTERN = /^[a-z0-9_]{3,20}$/;
export const byClass = (a, b) => parseInt(a, 10) - parseInt(b, 10) || a.localeCompare(b);

// Логин без почты: Supabase требует email, поэтому логин превращается во внутренний адрес.
// Письма на него не отправляются (в Supabase выключено подтверждение email).
const LOGIN_DOMAIN = 'school49.app';
const toEmail = (login) => `${login.trim().toLowerCase()}@${LOGIN_DOMAIN}`;

export const state = { session: null, profile: null };
let ready = false;
const waiters = [];

// Срабатывает при загрузке страницы (INITIAL_SESSION), поэтому сессия сохраняется после перезагрузки.
supabase.auth.onAuthStateChange(async (_event, session) => {
  state.session = session;
  state.profile = null;
  if (session) {
    const { data } = await supabase.from('profiles').select('*').eq('id', session.user.id).single();
    state.profile = data;
  }
  renderNavbar();
  if (!ready) {
    ready = true;
    waiters.splice(0).forEach((fn) => fn(state));
  } else {
    window.dispatchEvent(new CustomEvent('auth-changed'));
  }
});

// fn вызывается после загрузки сессии и при каждом входе/выходе.
export function onAuth(fn) {
  if (ready) fn(state); else waiters.push(fn);
  window.addEventListener('auth-changed', () => fn(state));
}

export async function signIn(login, password) {
  const { error } = await supabase.auth.signInWithPassword({ email: toEmail(login), password });
  if (error) throw new Error(translateAuthError(error.message));
}

export async function signUp(login, password, meta) {
  const { data, error } = await supabase.auth.signUp({ email: toEmail(login), password, options: { data: meta } });
  if (error) throw new Error(translateAuthError(error.message));
  return !!data.session;
}

export async function signOut() {
  await supabase.auth.signOut();
  toast('Вы вышли из аккаунта');
}

export function translateAuthError(msg) {
  if (msg.includes('Invalid login')) return 'Неверный логин или пароль';
  if (msg.includes('already registered')) return 'Такой логин уже занят';
  if (msg.includes('Password should be')) return 'Пароль должен содержать не менее 6 символов';
  return msg;
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const formatDate = (iso) =>
  new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

export function shortName(fullName) {
  const [last, ...rest] = (fullName ?? '').split(' ');
  return rest.length ? `${last} ${rest.map((p) => p[0] + '.').join('')}` : last;
}

export const spinner = () => '<p class="text-[#52525B]">Loading...</p>';

export function toast(message) {
  const el = document.createElement('div');
  el.className = 'fixed right-6 top-24 z-50 rounded-md bg-zinc-900 px-5 py-3 text-sm text-white shadow-lg';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

const NAV_LINKS = [
  ['index.html', 'Главная'],
  ['activities.html', 'Активности'],
  ['class.html', 'Класс'],
  ['awards.html', 'Награды'],
];

function renderNavbar() {
  const el = document.getElementById('navbar');
  if (!el) return;
  const current = location.pathname.split('/').pop() || 'index.html';
  const links = NAV_LINKS.map(([href, label]) =>
    `<a href="${href}" class="text-sm font-medium ${current === href ? 'text-white underline underline-offset-8' : 'text-white/85 hover:text-white'}">${label}</a>`
  ).join('');
  const right = state.profile
    ? `<div class="flex items-center gap-3">
         <span class="rounded-md bg-white/15 px-3 py-1 text-xs text-white">${escapeHtml(shortName(state.profile.full_name))} • ${ROLE_LABEL[state.profile.role]}</span>
         <button id="logout" class="rounded-md border border-white px-3 py-1.5 text-sm text-white hover:bg-white/10">Выйти</button>
       </div>`
    : `<a href="login.html" class="rounded-md border border-white px-4 py-1.5 text-sm font-semibold text-white hover:bg-white/10">Вход</a>`;

  el.innerHTML = `
    <div class="mx-auto flex h-full max-w-6xl items-center justify-between gap-6 px-6">
      <a href="index.html" class="flex items-center gap-3 text-white">
        <svg viewBox="0 0 24 24" class="h-9 w-9 fill-white" aria-hidden="true">
          <path d="M12 2l2.9 6.9 7.1.6-5.4 4.7 1.6 7L12 17.8 5.8 21.2l1.6-7L2 9.5l7.1-.6z"/>
        </svg>
        <div class="leading-tight">
          <div class="text-lg font-black">ШКОЛА 49</div>
          <div class="text-[11px] tracking-widest text-white/80">СПЕЦИАЛЬНАЯ АКЦИЯ</div>
        </div>
      </a>
      <nav class="hidden gap-6 md:flex">${links}</nav>
      ${right}
    </div>`;
  document.getElementById('logout')?.addEventListener('click', signOut);
}
