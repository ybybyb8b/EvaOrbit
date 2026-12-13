begin;
-- Keep the RPC invoker-scoped and grant only the columns its fixed UPDATE uses.
grant select (updated_at, recurrence, archived, reminder_time),
      update (updated_at) on public.important_dates to service_role;
commit;
