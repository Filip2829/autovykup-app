begin;
set local lock_timeout = '5s';

revoke all privileges on table public.cars from anon, public;
alter table public.cars enable row level security;

-- Preserve the existing shared register for signed-in staff accounts.
create policy "Authenticated users can manage the vehicle register"
  on public.cars
  for all
  to authenticated
  using ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select auth.jwt() ->> 'is_anonymous') is distinct from 'true');

commit;
