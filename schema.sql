-- =====================================================================
-- Школа 49: полная схема. Выполните целиком в Supabase SQL Editor.
-- Можно запускать поверх предыдущей версии.
-- =====================================================================

-- ---------- ТАБЛИЦЫ ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '',
  class_name text not null default '',
  role text not null default 'student' check (role in ('student','teacher','admin')),
  nickname text not null default '',
  avatar_url text,
  created_at timestamptz not null default now()
);
alter table public.profiles add column if not exists nickname text not null default '';
alter table public.profiles add column if not exists avatar_url text;

create table if not exists public.classes (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  teacher_id uuid references public.profiles(id) on delete set null,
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

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  class_name text not null,
  author_id uuid not null references public.profiles(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);

create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  class_name text not null,
  author_id uuid not null references public.profiles(id) on delete cascade,
  due_date date,
  created_at timestamptz not null default now()
);

-- ---------- ФУНКЦИИ ----------
create or replace function public.current_role_name()
returns text language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid();
$$;

-- Доступ к классу: админ — любой; педагог — свой класс; ученик — свой класс
create or replace function public.can_access_class(p_class text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_role_name() = 'admin'
    or exists (select 1 from public.classes c where c.name = p_class and c.teacher_id = auth.uid())
    or exists (select 1 from public.profiles p where p.id = auth.uid() and p.class_name = p_class and p_class <> '');
$$;

-- Роль и класс нельзя менять напрямую с клиента: только через RPC (или SQL Editor)
create or replace function public.guard_profile_update()
returns trigger language plpgsql as $$
begin
  if auth.uid() is null or current_setting('app.bypass', true) = 'on' then
    return new;
  end if;
  if new.role is distinct from old.role or new.class_name is distinct from old.class_name then
    raise exception 'Роль и класс меняет только администратор или педагог';
  end if;
  return new;
end $$;

drop trigger if exists profiles_guard on public.profiles;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- При регистрации с сайта роль всегда «ученик»
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, full_name, class_name, role, nickname)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(new.raw_user_meta_data->>'class_name', ''),
    'student',
    coalesce(new.raw_user_meta_data->>'login', '')
  )
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Админ создаёт аккаунт (любой роли) прямо с сайта
create or replace function public.admin_create_user(
  p_login text, p_password text, p_full_name text, p_role text, p_class text
) returns uuid language plpgsql security definer set search_path = public, auth, extensions as $$
declare
  uid uuid := gen_random_uuid();
  v_email text := lower(p_login) || '@school49.app';
begin
  if public.current_role_name() is distinct from 'admin' then
    raise exception 'Только администратор может создавать аккаунты';
  end if;
  if p_role not in ('student','teacher','admin') then raise exception 'Неверная роль'; end if;
  if char_length(p_password) < 6 then raise exception 'Пароль должен содержать не менее 6 символов'; end if;

  insert into auth.users (
    id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change
  ) values (
    uid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_password, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}',
    jsonb_build_object('full_name', p_full_name, 'class_name', coalesce(p_class, ''), 'login', lower(p_login)),
    now(), now(), '', '', '', ''
  );

  insert into auth.identities (id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at)
  values (gen_random_uuid(), uid, jsonb_build_object('sub', uid::text, 'email', v_email), 'email', uid::text, now(), now(), now());

  perform set_config('app.bypass', 'on', true);
  update public.profiles set role = p_role, class_name = coalesce(p_class, '') where id = uid;
  return uid;
end $$;

create or replace function public.admin_set_role(p_profile uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.current_role_name() is distinct from 'admin' then raise exception 'Только администратор'; end if;
  if p_role not in ('student','teacher','admin') then raise exception 'Неверная роль'; end if;
  perform set_config('app.bypass', 'on', true);
  update public.profiles set role = p_role where id = p_profile;
end $$;

-- Админ — в любой класс (или убрать, p_class = ''); педагог — ученика в свой класс
create or replace function public.assign_class(p_profile uuid, p_class text)
returns void language plpgsql security definer set search_path = public as $$
declare me text := public.current_role_name();
begin
  if me = 'admin' then
    null;
  elsif me = 'teacher' then
    if not exists (select 1 from public.classes where name = p_class and teacher_id = auth.uid()) then
      raise exception 'Это не ваш класс';
    end if;
    if not exists (select 1 from public.profiles where id = p_profile and role = 'student') then
      raise exception 'Можно добавлять только учеников';
    end if;
  else
    raise exception 'Нет прав';
  end if;
  perform set_config('app.bypass', 'on', true);
  update public.profiles set class_name = coalesce(p_class, '') where id = p_profile;
end $$;

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.classes enable row level security;
alter table public.activities enable row level security;
alter table public.awards_catalog enable row level security;
alter table public.awards enable row level security;
alter table public.messages enable row level security;
alter table public.tasks enable row level security;

drop policy if exists "profiles_select" on public.profiles;
drop policy if exists "profiles_update_admin" on public.profiles;
drop policy if exists "profiles_update_self" on public.profiles;
drop policy if exists "activities_select" on public.activities;
drop policy if exists "activities_insert_teacher" on public.activities;
drop policy if exists "activities_delete_admin" on public.activities;
drop policy if exists "catalog_select" on public.awards_catalog;
drop policy if exists "catalog_write_admin" on public.awards_catalog;
drop policy if exists "catalog_write_staff" on public.awards_catalog;
drop policy if exists "awards_select" on public.awards;
drop policy if exists "awards_insert_staff" on public.awards;
drop policy if exists "awards_delete_admin" on public.awards;
drop policy if exists "classes_select" on public.classes;
drop policy if exists "classes_write_admin" on public.classes;
drop policy if exists "messages_select" on public.messages;
drop policy if exists "messages_insert" on public.messages;
drop policy if exists "messages_delete" on public.messages;
drop policy if exists "tasks_select" on public.tasks;
drop policy if exists "tasks_insert" on public.tasks;
drop policy if exists "tasks_delete" on public.tasks;

create policy "profiles_select" on public.profiles for select to authenticated using (true);
create policy "profiles_update_self" on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

create policy "classes_select" on public.classes for select to authenticated using (true);
create policy "classes_write_admin" on public.classes for all to authenticated
  using (public.current_role_name() = 'admin') with check (public.current_role_name() = 'admin');

create policy "activities_select" on public.activities for select to anon, authenticated using (true);
create policy "activities_insert_teacher" on public.activities for insert to authenticated
  with check (public.current_role_name() = 'teacher' and author_id = auth.uid());
create policy "activities_delete_admin" on public.activities for delete to authenticated
  using (public.current_role_name() = 'admin');

create policy "catalog_select" on public.awards_catalog for select to anon, authenticated using (true);
create policy "catalog_write_staff" on public.awards_catalog for all to authenticated
  using (public.current_role_name() in ('teacher','admin'))
  with check (public.current_role_name() in ('teacher','admin'));

create policy "awards_select" on public.awards for select to anon, authenticated using (true);
create policy "awards_insert_staff" on public.awards for insert to authenticated
  with check (public.current_role_name() in ('teacher','admin') and given_by = auth.uid());
create policy "awards_delete_admin" on public.awards for delete to authenticated
  using (public.current_role_name() = 'admin');

create policy "messages_select" on public.messages for select to authenticated
  using (public.can_access_class(class_name));
create policy "messages_insert" on public.messages for insert to authenticated
  with check (author_id = auth.uid() and public.can_access_class(class_name));
create policy "messages_delete" on public.messages for delete to authenticated
  using (author_id = auth.uid() or public.current_role_name() = 'admin');

create policy "tasks_select" on public.tasks for select to authenticated
  using (public.can_access_class(class_name));
create policy "tasks_insert" on public.tasks for insert to authenticated
  with check (author_id = auth.uid() and public.current_role_name() in ('teacher','admin')
              and public.can_access_class(class_name));
create policy "tasks_delete" on public.tasks for delete to authenticated
  using (author_id = auth.uid() or public.current_role_name() = 'admin');

-- ---------- STORAGE ----------
insert into storage.buckets (id, name, public) values ('activities', 'activities', true)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('avatars', 'avatars', true)
  on conflict (id) do nothing;

drop policy if exists "storage_activities_read" on storage.objects;
drop policy if exists "storage_activities_upload_teacher" on storage.objects;
drop policy if exists "storage_avatars_read" on storage.objects;
drop policy if exists "storage_avatars_upload" on storage.objects;

create policy "storage_activities_read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'activities');
create policy "storage_activities_upload_teacher" on storage.objects for insert to authenticated
  with check (bucket_id = 'activities' and public.current_role_name() = 'teacher');
create policy "storage_avatars_read" on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');
create policy "storage_avatars_upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- РЕАЛТАЙМ ДЛЯ ЧАТА ----------
do $$ begin
  alter publication supabase_realtime add table public.messages;
exception when duplicate_object then null;
end $$;

-- ---------- НАЧАЛЬНЫЕ ДАННЫЕ ----------
insert into public.classes (name) values ('8А'), ('9А'), ('9Б'), ('10А'), ('11А')
  on conflict (name) do nothing;
insert into public.awards_catalog (name, description, icon) values
  ('Активист акции', 'Участие в 5 и более активностях', '🥇'),
  ('Волонтёр года', 'Не менее 10 часов добровольческой работы', '🎖️'),
  ('Благодарность педагога', 'За инициативу и помощь классу', '📜')
on conflict (name) do nothing;

-- ---------- ПЕРВЫЙ АДМИНИСТРАТОР ----------
-- Зарегистрируйтесь на сайте с логином admin1, затем выполните:
-- update public.profiles set role = 'admin'
--   where id = (select id from auth.users where email = 'admin1@school49.app');
