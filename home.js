import { supabase, formatDate, escapeHtml } from './common.js';

async function loadHome() {
  const [a, p, w, l] = await Promise.all([
    supabase.from('activities').select('*', { count: 'exact', head: true }),
    supabase.from('profiles').select('*', { count: 'exact', head: true }).eq('role', 'student'),
    supabase.from('awards').select('*', { count: 'exact', head: true }),
    supabase.from('activities').select('id,title,image_url,created_at').order('created_at', { ascending: false }).limit(3),
  ]);
  document.getElementById('stat-activities').textContent = a.count ?? 0;
  document.getElementById('stat-participants').textContent = p.count ?? 0;
  document.getElementById('stat-awards').textContent = w.count ?? 0;
  document.getElementById('latest').innerHTML = (l.data ?? []).map((item) => `
    <article class="overflow-hidden rounded-lg bg-white shadow-sm">
      ${item.image_url ? `<img src="${escapeHtml(item.image_url)}" alt="" class="h-40 w-full object-cover">` : ''}
      <div class="p-5">
        <div class="text-xs text-[#52525B]">${formatDate(item.created_at)}</div>
        <h3 class="mt-1 font-bold">${escapeHtml(item.title)}</h3>
      </div>
    </article>`).join('');
}

loadHome();
