-- Keep the legacy manual birthday as a fallback, without cloning the Days card.
alter table public.relation_people add column if not exists birthday_day_id bigint;
create unique index if not exists important_dates_user_id_identity on public.important_dates(user_id,id);
do $relations_birthday$
begin
  if not exists (select 1 from pg_constraint where conname='relation_people_birthday_day_owner_fkey' and conrelid='public.relation_people'::regclass) then
    alter table public.relation_people
      add constraint relation_people_birthday_day_owner_fkey
      foreign key(user_id,birthday_day_id) references public.important_dates(user_id,id)
      on delete set null (birthday_day_id);
  end if;
end $relations_birthday$;
create index if not exists relation_people_birthday_day on public.relation_people(user_id,birthday_day_id) where birthday_day_id is not null;
