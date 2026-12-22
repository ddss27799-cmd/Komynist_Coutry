-- Отметки «выполнено» для заданий. Выполните один раз в SQL Editor.
create table if not exists public.task_completions (
  task_id uuid not null references public.tasks(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (task_id, student_id)
);

alter table public.task_completions enable row level security;

drop policy if exists "tc_select" on public.task_completions;
drop policy if exists "tc_insert_own" on public.task_completions;
drop policy if exists "tc_delete_own" on public.task_completions;

-- Видеть отметки может тот, кто видит задания класса
create policy "tc_select" on public.task_completions for select to authenticated
  using (exists (select 1 from public.tasks t where t.id = task_id and public.can_access_class(t.class_name)));
-- Ставить и снимать отметку может только сам ученик, и только в своём классе
create policy "tc_insert_own" on public.task_completions for insert to authenticated
  with check (student_id = auth.uid()
    and exists (select 1 from public.tasks t where t.id = task_id and public.can_access_class(t.class_name)));
create policy "tc_delete_own" on public.task_completions for delete to authenticated
  using (student_id = auth.uid());
