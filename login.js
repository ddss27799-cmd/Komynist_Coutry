import { supabase, signIn, signUp, LOGIN_PATTERN, onAuth, toast, escapeHtml } from './common.js';

const $ = (id) => document.getElementById(id);
let mode = 'login';

supabase.from('classes').select('name').order('name').then(({ data }) => {
  $('class-list').innerHTML = (data ?? []).map((c) => `<option value="${escapeHtml(c.name)}">`).join('');
});

function setMode(m) {
  mode = m;
  document.querySelectorAll('[data-mode]').forEach((b) => {
    const active = b.dataset.mode === m;
    b.textContent = b.dataset.mode === 'login' ? 'Вход' : 'Регистрация';
    b.className = `rounded-xl py-2.5 text-sm font-bold transition ${active ? 'bg-white text-[#A00000] shadow' : 'text-white/70 hover:text-white'}`;
  });
  $('register-fields').hidden = m !== 'register';
  $('f-name').required = m === 'register';
  $('submit').textContent = m === 'login' ? 'Войти' : 'Зарегистрироваться';
  $('error').textContent = '';
}
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
setMode('login');

$('auth-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const login = $('f-login').value.trim().toLowerCase();
  if (!LOGIN_PATTERN.test(login)) {
    $('error').textContent = 'Логин: 3–20 символов, латинские буквы, цифры или «_»';
    return;
  }
  const password = $('f-password').value;
  $('submit').disabled = true;
  $('submit').textContent = 'Подождите…';
  $('error').textContent = '';
  try {
    if (mode === 'login') {
      await signIn(login, password);
      toast('Вход выполнен');
    } else {
      await signUp(login, password, { full_name: $('f-name').value.trim(), class_name: $('f-class').value.trim() });
      toast('Регистрация прошла успешно');
    }
  } catch (err) {
    $('error').textContent = err.message;
  } finally {
    $('submit').disabled = false;
    setMode(mode);
  }
});

onAuth(({ session }) => {
  if (session) setTimeout(() => { location.href = 'index.html'; }, 700);
});
