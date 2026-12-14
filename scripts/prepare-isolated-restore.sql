-- Run manually ONLY in a new isolated Supabase project, after application migrations.
-- Replace the UUID and origin below. Do not apply this file to the production project.
create table public.eo_backup_restore_target (
  singleton boolean primary key default true check(singleton),
  target_id uuid not null, storage_origin text not null,
  integrations_disabled boolean not null default true check(integrations_disabled)
);
create table public.eo_backup_restore_pending(table_name text primary key,payload jsonb not null);
alter table public.eo_backup_restore_target enable row level security;
alter table public.eo_backup_restore_pending enable row level security;
revoke all on public.eo_backup_restore_target,public.eo_backup_restore_pending from public,anon,authenticated;
grant select on public.eo_backup_restore_target to service_role;
-- Explicit operator configuration (never generated from production credentials):
-- insert into public.eo_backup_restore_target values(true,'NEW_RANDOM_UUID','https://NEW_PROJECT.supabase.co',true);
