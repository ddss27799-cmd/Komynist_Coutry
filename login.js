import { signIn, signUp, LOGIN_PATTERN, CLASSES, onAuth, toast } from './common.js';

const $ = (id) => document.getElementById(id);
let mode = 'login';

$('f-class').innerHTML = CLASSES.map((c) => `<option>${c}</option>`).join('');

function setMode(m) {
  mode = m;
  document.querySelectorAll('[data-mode]').forEach((b) => {
    const active = b.dataset.mode === m;
    b.className = `py-3 font-bold ${active ? 'bg-brand text-white' : 'bg-zinc-100 text-[#52525B]'}`;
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
  const login = $('f-login').value.trim();
  if (!LOGIN_PATTERN.test(login)) {
    $('error').textContent = 'Логин: 3–20 символов, латинские буквы, цифры или «_»';
    return;
  }
  const password = $('f-password').value;
  $('submit').disabled = true;
  $('submit').textContent = 'Loading...';
  $('error').textContent = '';
  try {
    if (mode === 'login') {
      await signIn(login, password);
      toast('Вход выполнен');
    } else {
      await signUp(login, password, {
        full_name: $('f-name').value.trim(),
        class_name: $('f-class').value,
        role: $('f-role').value,
      });
      toast('Регистрация прошла успешно');
    }
  } catch (err) {
    $('error').textContent = err.message;
  } finally {
    $('submit').disabled = false;
    setMode(mode);
  }
});

// Если сессия уже есть (или вход только что выполнен) — переходим на главную
onAuth(({ session }) => {
  if (session) setTimeout(() => { location.href = 'index.html'; }, 800);
});
