-- Apply only after explicit approval under docs/CODEX_WORKFLOW.md.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

alter table public.vehicle_share_links
  drop constraint vehicle_share_links_audience_check,
  add constraint vehicle_share_links_audience_check
    check (audience in ('aaa', 'buyer', 'manager')),
  add column manager_note text not null default '',
  add column manager_note_revision integer not null default 0,
  add constraint vehicle_share_links_manager_note_check
    check (
      char_length(manager_note) <= 2000
      and manager_note_revision >= 0
      and (audience = 'manager' or (manager_note = '' and manager_note_revision = 0))
    );

commit;
