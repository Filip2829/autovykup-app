create table public.auto1_radar_reports (
  listing_id text primary key check (listing_id ~ '^[A-Z]{2}[0-9]{5}$'),
  title text not null check (char_length(title) between 1 and 150),
  vin text not null check (vin ~ '^[A-HJ-NPR-Z0-9]{17}$'),
  verified_on date not null,
  total_cost_czk numeric(12,2) not null check (total_cost_czk > 0),
  pdf_name text not null check (pdf_name ~ '^[A-Za-z0-9][A-Za-z0-9_.-]*[.]pdf$'),
  pdf_base64 text not null check (
    char_length(pdf_base64) between 32 and 1398104
    and char_length(pdf_base64) % 4 = 0
    and pdf_base64 ~ '^JVBERi0[A-Za-z0-9+/]*={0,2}$'
  ),
  decision text not null default 'undecided'
    check (decision in ('undecided', 'suitable', 'watchlist', 'rejected'))
);

alter table public.auto1_radar_reports enable row level security;
revoke all on public.auto1_radar_reports from public, anon, authenticated;
grant select, update(decision) on public.auto1_radar_reports to authenticated;
grant select, insert, update on public.auto1_radar_reports to service_role;

create policy "Team can read AUTO1 reports"
  on public.auto1_radar_reports for select to authenticated
  using ((select public.is_valuation_staff()) and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true');

create policy "Team can record AUTO1 decisions"
  on public.auto1_radar_reports for update to authenticated
  using ((select public.is_valuation_staff()) and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true')
  with check ((select public.is_valuation_staff()) and (select auth.jwt() ->> 'is_anonymous') is distinct from 'true');
