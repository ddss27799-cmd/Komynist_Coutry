import { supabase, formatDate, escapeHtml, skeleton } from './common.js';

const $latest = () => document.getElementById('latest');

async function loadHome() {
  $latest().innerHTML = skeleton(3);
  const [a, p, w, l] = await Promise.all([
    supabase.from('activities').select('*', { count: 'exact', head: true }),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'student'),
    supabase.from('awards').select('*', { count: 'exact', head: true }),
    supabase.from('activities').select('id,title,image_url,created_at').order('created_at', { ascending: false }).limit(3),
  ]);
  document.getElementById('stat-activities').textContent = a.count ?? 0;
  document.getElementById('stat-participants').textContent = p.count ?? 0;
  document.getElementById('stat-awards').textContent = w.count ?? 0;

  const items = l.data ?? [];
  $latest().innerHTML = items.length ? items.map((item) => `
    <a href="activities.html" class="card card-hover group overflow-hidden">
      <div class="h-44 overflow-hidden bg-black/25">
        ${item.image_url ? `<img src="${escapeHtml(item.image_url)}" alt="" class="h-full w-full object-cover transition duration-500 group-hover:scale-105">` : ''}
      </div>
      <div class="p-5">
        <div class="text-xs font-medium text-white/60">${formatDate(item.created_at)}</div>
        <h3 class="mt-1.5 font-bold leading-snug">${escapeHtml(item.title)}</h3>
      </div>
    </a>`).join('')
    : '<p class="text-white/70">Пока нет публикаций.</p>';
}

loadHome();
