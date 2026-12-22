-- Доска объявлений. Выполните один раз в Supabase SQL Editor.
create table if not exists public.board_posts (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null default '',
  author_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.board_posts enable row level security;

drop policy if exists "board_select" on public.board_posts;
drop policy if exists "board_insert_staff" on public.board_posts;
drop policy if exists "board_delete" on public.board_posts;

-- Читать может любой, в том числе гость
create policy "board_select" on public.board_posts for select to anon, authenticated using (true);
-- Публиковать могут только педагоги и администраторы
create policy "board_insert_staff" on public.board_posts for insert to authenticated
  with check (author_id = auth.uid() and public.current_role_name() in ('teacher', 'admin'));
-- Удалять может автор записи или администратор
create policy "board_delete" on public.board_posts for delete to authenticated
  using (author_id = auth.uid() or public.current_role_name() = 'admin');
