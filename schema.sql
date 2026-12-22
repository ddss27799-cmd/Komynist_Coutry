-- ===== 1. ТАБЛИЦЫ =====
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  class_name text not null default '',
  role text not null default 'student' check (role in ('student','teacher','admin')),
  created_at timestamptz not null default now()
);

create table if not exists public.activities (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  image_url text,
  author_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.awards_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  description text not null default '',
  icon text not null default '🏅'
);

create table if not exists public.awards (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  award_id uuid not null references public.awards_catalog(id) on delete cascade,
  given_by uuid not null references public.profiles(id) on delete cascade,
  comment text not null default '',
  created_at timestamptz not null default now()
);

-- ===== 2. ФУНКЦИЯ РОЛИ (security definer, чтобы RLS не зацикливался) =====
create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- ===== 3. АВТОСОЗДАНИЕ ПРОФИЛЯ ПРИ РЕГИСТРАЦИИ =====
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, class_name, role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'class_name', ''),
    case when new.raw_user_meta_data->>'role' in ('student','teacher','admin')
         then new.raw_user_meta_data->>'role' else 'student' end
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===== 4. RLS =====
alter table public.profiles enable row level security;
alter table public.activities enable row level security;
alter table public.awards_catalog enable row level security;
alter table public.awards enable row level security;

create policy "profiles_select" on public.profiles for select to authenticated using (true);
create policy "profiles_update_admin" on public.profiles for update to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

create policy "activities_select" on public.activities for select to anon, authenticated using (true);
create policy "activities_insert_teacher" on public.activities for insert to authenticated
  with check (public.current_role_name() = 'teacher' and author_id = auth.uid());
create policy "activities_delete_admin" on public.activities for delete to authenticated
  using (public.current_role_name() = 'admin');

create policy "catalog_select" on public.awards_catalog for select to anon, authenticated using (true);
create policy "catalog_write_admin" on public.awards_catalog for all to authenticated
  using (public.current_role_name() = 'admin')
  with check (public.current_role_name() = 'admin');

create policy "awards_select" on public.awards for select to anon, authenticated using (true);
create policy "awards_insert_staff" on public.awards for insert to authenticated
  with check (public.current_role_name() in ('teacher','admin') and given_by = auth.uid());

-- ===== 5. STORAGE: бакет для картинок =====
insert into storage.buckets (id, name, public)
values ('activities', 'activities', true)
on conflict (id) do nothing;

create policy "storage_activities_read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'activities');
create policy "storage_activities_upload_teacher" on storage.objects for insert to authenticated
  with check (bucket_id = 'activities' and public.current_role_name() = 'teacher');

-- ===== 6. ТЕСТОВЫЕ ДАННЫЕ: каталог наград =====
insert into public.awards_catalog (name, description, icon) values
  ('Активист акции', 'Участие в 5 и более активностях', '🥇'),
  ('Волонтёр года', 'Не менее 10 часов добровольческой работы', '🎖️'),
  ('Благодарность педагога', 'За инициативу и помощь классу', '📜')
on conflict (name) do nothing;
