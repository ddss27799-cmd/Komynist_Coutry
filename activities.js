import { supabase, state, onAuth, escapeHtml, formatDate, toast, spinner } from './common.js';

const $ = (id) => document.getElementById(id);
const feed = $('feed');
const form = $('publish-form');
const modal = $('modal');
const fileInput = $('a-file');
const urlInput = $('a-url');
const preview = $('a-preview');
let items = [];

async function load() {
  feed.innerHTML = spinner();
  const { data, error } = await supabase
    .from('activities')
    .select('id,title,description,image_url,created_at,author:profiles(full_name)')
    .order('created_at', { ascending: false });
  if (error) {
    feed.innerHTML = '';
    toast('Ошибка загрузки: ' + error.message);
    return;
  }
  items = data ?? [];
  feed.innerHTML = items.length
    ? items.map(card).join('')
    : '<p class="text-[#52525B]">Публикаций пока нет.</p>';
}

function card(a) {
  return `
    <article data-id="${a.id}" class="cursor-pointer overflow-hidden rounded-lg bg-white shadow-sm transition hover:shadow-md">
      ${a.image_url ? `<img src="${escapeHtml(a.image_url)}" alt="${escapeHtml(a.title)}" class="max-h-96 w-full object-cover">` : ''}
      <div class="p-6">
        <div class="text-xs text-[#52525B]">${formatDate(a.created_at)} • ${escapeHtml(a.author?.full_name ?? 'Педагог')}</div>
        <h3 class="mt-2 text-xl font-bold">${escapeHtml(a.title)}</h3>
        <p class="mt-2 line-clamp-3 whitespace-pre-line text-[#18181B]/85">${escapeHtml(a.description)}</p>
      </div>
    </article>`;
}

// Открытие публикации в модальном окне
feed.addEventListener('click', (e) => {
  const el = e.target.closest('[data-id]');
  if (!el) return;
  const a = items.find((x) => x.id === el.dataset.id);
  if (!a) return;
  $('modal-body').innerHTML = `
    ${a.image_url ? `<img src="${escapeHtml(a.image_url)}" alt="" class="max-h-96 w-full object-cover">` : ''}
    <div class="p-6">
      <div class="text-xs text-[#52525B]">${formatDate(a.created_at)} • ${escapeHtml(a.author?.full_name ?? 'Педагог')}</div>
      <h2 class="mt-2 text-2xl font-black">${escapeHtml(a.title)}</h2>
      <p class="mt-4 whitespace-pre-line">${escapeHtml(a.description)}</p>
    </div>`;
  modal.hidden = false;
});
const closeModal = () => { modal.hidden = true; };
$('modal-close').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

// Предпросмотр картинки: файл или ссылка
const showPreview = (src) => { preview.src = src; preview.hidden = !src; };
fileInput.addEventListener('change', () => {
  const f = fileInput.files[0];
  showPreview(f ? URL.createObjectURL(f) : '');
});
urlInput.addEventListener('input', () => showPreview(urlInput.value.trim()));

// Публикация: только для педагога
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = form.querySelector('button');
  btn.disabled = true;
  btn.textContent = 'Загрузка...';
  try {
    let image_url = urlInput.value.trim() || null;
    const file = fileInput.files[0];
    if (file) {
      const ext = file.name.split('.').pop().toLowerCase();
      const path = `${crypto.randomUUID()}.${ext}`; // без кириллицы в имени файла
      const { error: upErr } = await supabase.storage.from('activities').upload(path, file);
      if (upErr) throw upErr;
      image_url = supabase.storage.from('activities').getPublicUrl(path).data.publicUrl;
    }
    const { error } = await supabase.from('activities').insert({
      title: $('a-title').value.trim(),
      description: $('a-desc').value.trim(),
      image_url,
      author_id: state.profile.id,
    });
    if (error) throw error;
    form.reset();
    showPreview('');
    toast('Активность опубликована');
    await load();
  } catch (err) {
    toast('Ошибка публикации: ' + err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = 'Опубликовать';
  }
});

onAuth(({ profile }) => {
  form.hidden = profile?.role !== 'teacher';
});

load();
