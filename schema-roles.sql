-- Педагог создаёт и ведёт свои классы; админ — любые. Выполните один раз в SQL Editor.
drop policy if exists "classes_write_admin" on public.classes;
drop policy if exists "classes_insert" on public.classes;
drop policy if exists "classes_update" on public.classes;
drop policy if exists "classes_delete" on public.classes;

create policy "classes_insert" on public.classes for insert to authenticated
  with check (public.current_role_name() = 'admin'
              or (public.current_role_name() = 'teacher' and teacher_id = auth.uid()));

create policy "classes_update" on public.classes for update to authenticated
  using (public.current_role_name() = 'admin' or teacher_id = auth.uid())
  with check (public.current_role_name() = 'admin' or teacher_id = auth.uid());

create policy "classes_delete" on public.classes for delete to authenticated
  using (public.current_role_name() = 'admin' or teacher_id = auth.uid());
