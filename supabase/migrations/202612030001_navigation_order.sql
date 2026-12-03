-- Uses the existing account-owned preference row and its RLS policies.
alter table public.ui_preferences add column if not exists navigation_order jsonb not null default '[]'::jsonb;
alter table public.ui_preferences add constraint ui_preferences_navigation_order_array check (jsonb_typeof(navigation_order) = 'array');
