create table if not exists public.check_ins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  logged_on date not null,
  inputs jsonb not null check (jsonb_typeof(inputs) = 'object'),
  created_at timestamptz not null default now()
);
create index if not exists check_ins_user_date on public.check_ins(user_id, logged_on desc, created_at desc);
alter table public.check_ins enable row level security;
revoke all on public.check_ins from anon, authenticated;
grant select, insert, delete on public.check_ins to authenticated;
create policy "Read own check-ins" on public.check_ins for select to authenticated using ((select auth.uid()) = user_id);
create policy "Create own check-ins" on public.check_ins for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Delete own check-ins" on public.check_ins for delete to authenticated using ((select auth.uid()) = user_id);
