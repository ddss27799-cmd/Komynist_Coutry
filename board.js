import { supabase, state, onAuth, escapeHtml, displayName, formatDate, toast, skeleton, ROLE_LABEL } from './common.js';

const $ = (id) => document.getElementById(id);
const esc = escapeHtml;

async function load() {
  $('posts').innerHTML = skeleton(3);
  const { data, error } = await supabase
    .from('board_posts')
    .select('id,title,body,created_at,author_id,author:profiles(full_name,nickname,role)')
    .order('created_at', { ascending: false });
  if (error) {
    $('posts').innerHTML = '';
    toast('Доска: ' + error.message, 'error');
    return;
  }
  const me = state.profile;
  $('posts').innerHTML = (data ?? []).map((p) => {
    const canDelete = me && (p.author_id === me.id || me.role === 'admin');
    return `
      <article class="card p-6">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <h2 class="text-xl font-bold">${esc(p.title)}</h2>
          <span class="text-xs text-white/55">${formatDate(p.created_at)}</span>
        </div>
        <p class="mt-3 whitespace-pre-line leading-relaxed text-white/85">${esc(p.body)}</p>
        <div class="mt-5 flex items-center justify-between border-t border-white/10 pt-4 text-xs text-white/60">
          <span>${esc(displayName(p.author))}${p.author?.role ? ' • ' + ROLE_LABEL[p.author.role] : ''}</span>
          ${canDelete ? `<button data-del="${p.id}" class="font-semibold text-rose-200 hover:text-white">Удалить</button>` : ''}
        </div>
      </article>`;
  }).join('') || '<p class="text-white/70">Объявлений пока нет.</p>';
}

$('posts').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-del]');
  if (!btn || !confirm('Удалить объявление?')) return;
  const { error } = await supabase.from('board_posts').delete().eq('id', btn.dataset.del);
  if (error) toast('Ошибка: ' + error.message, 'error');
  else { toast('Объявление удалено'); load(); }
});

$('post-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await supabase.from('board_posts').insert({
    title: $('p-title').value.trim(),
    body: $('p-body').value.trim(),
    author_id: state.profile.id,
  });
  if (error) return toast('Ошибка: ' + error.message, 'error');
  e.target.reset();
  toast('Объявление опубликовано');
  load();
});

onAuth(({ profile }) => {
  $('post-form').hidden = !['teacher', 'admin'].includes(profile?.role);
  load();
});
