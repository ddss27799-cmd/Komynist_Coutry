import { supabase, state, onAuth, escapeHtml, formatDate, toast, skeleton } from './common.js';

const $ = (id) => document.getElementById(id);
const feed = $('feed');
const form = $('publish-form');
const modal = $('modal');
const fileInput = $('a-file');
const urlInput = $('a-url');
const preview = $('a-preview');
let items = [];

const authorOf = (a) => a.author?.nickname || a.author?.full_name || 'Педагог';

async function load() {
  feed.innerHTML = skeleton(4);
  const { data, error } = await supabase
    .from('activities')
    .select('id,title,description,image_url,created_at,author:profiles(full_name,nickname)')
    .order('created_at', { ascending: false });
  if (error) {
    feed.innerHTML = '';
    toast('Ошибка загрузки: ' + error.message, 'error');
    return;
  }
  items = data ?? [];
  renderFeed();
}

function card(a) {
  return `
    <article data-id="${a.id}" class="card card-hover group cursor-pointer overflow-hidden">
      <div class="overflow-hidden bg-black/25">
        ${a.image_url ? `<img src="${escapeHtml(a.image_url)}" alt="${escapeHtml(a.title)}" class="h-52 w-full object-cover transition duration-500 group-hover:scale-105">` : ''}
      </div>
      <div class="p-6">
        <div class="text-xs font-medium text-white/60">${formatDate(a.created_at)} • ${escapeHtml(authorOf(a))}</div>
        <h3 class="mt-2 text-xl font-bold leading-snug">${escapeHtml(a.title)}</h3>
        <p class="mt-2 line-clamp-3 whitespace-pre-line text-white/75">${escapeHtml(a.description)}</p>
      </div>
    </article>`;
}

feed.addEventListener('click', (e) => {
  const el = e.target.closest('[data-id]');
  const a = items.find((x) => x.id === el?.dataset.id);
  if (!a) return;
  $('modal-body').innerHTML = `
    ${a.image_url ? `<img src="${escapeHtml(a.image_url)}" alt="" class="max-h-96 w-full object-cover">` : ''}
    <div class="p-7">
      <div class="text-xs font-medium text-white/60">${formatDate(a.created_at)} • ${escapeHtml(authorOf(a))}</div>
      <h2 class="mt-2 text-2xl font-black">${escapeHtml(a.title)}</h2>
      <p class="mt-4 whitespace-pre-line leading-relaxed text-white/85">${escapeHtml(a.description)}</p>
    </div>`;
  modal.hidden = false;
});
const closeModal = () => { modal.hidden = true; };
$('modal-close').addEventListener('click', closeModal);
modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

const showPreview = (src) => { preview.src = src; preview.hidden = !src; };
fileInput.addEventListener('change', () => {
  const f = fileInput.files[0];
  showPreview(f ? URL.createObjectURL(f) : '');
});
urlInput.addEventListener('input', () => showPreview(urlInput.value.trim()));

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = form.querySelector('button[type=submit]');
  btn.disabled = true;
  btn.textContent = 'Публикуем…';
  try {
    let image_url = urlInput.value.trim() || null;
    const file = fileInput.files[0];
    if (file) {
      const ext = file.name.split('.').pop().toLowerCase();
      const path = `${crypto.randomUUID()}.${ext}`;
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
    toast('Ошибка публикации: ' + err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Опубликовать';
  }
});

onAuth(({ profile }) => { form.hidden = profile?.role !== 'teacher'; });
load();

function renderFeed() {
  const q = $('a-search').value.trim().toLowerCase();
  const list = items.filter((a) => !q || `${a.title} ${a.description}`.toLowerCase().includes(q));
  feed.innerHTML = list.length
    ? list.map(card).join('')
    : `<div class="empty col-span-full">${items.length ? 'Ничего не найдено.' : 'Публикаций пока нет.'}</div>`;
}
$('a-search').addEventListener('input', renderFeed);
