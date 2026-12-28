begin;
alter table public.relation_events add column if not exists courtesies jsonb
  check (courtesies is null or (jsonb_typeof(courtesies)='array' and jsonb_array_length(courtesies)<=50));

-- Keep the gift/meeting transaction, including owner checks and locks, intact.
do $$ begin
  if to_regprocedure('public.save_relation_event_before_courtesies(bigint,jsonb)') is null then
    alter function public.save_relation_event(bigint,jsonb) rename to save_relation_event_before_courtesies;
  end if;
end $$;
revoke all on function public.save_relation_event_before_courtesies(bigint,jsonb) from public,authenticated;

create or replace function public.save_relation_event(p_event_id bigint,p_payload jsonb) returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid:=auth.uid();
  rows_json jsonb:=p_payload->'courtesies';
  item jsonb;
  saved_id bigint;
begin
  if actor is null then raise exception 'Authentication required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(actor::text,60017));
  if rows_json is null then
    if exists(select 1 from relation_events where user_id=actor and id=p_event_id and courtesies is not null) then
      raise exception 'Update the app to edit this exchange' using errcode='23514';
    end if;
  else
    if p_payload->>'eventType' is distinct from 'interaction' or jsonb_typeof(rows_json)<>'array' or jsonb_array_length(rows_json)>50 then
      raise exception 'Invalid courtesies' using errcode='23514';
    end if;
    for item in select value from jsonb_array_elements(rows_json) loop
      if jsonb_typeof(item)<>'object' or not (item ?& array['personId','direction','category','label','amountMinor'])
        or item-array['personId','direction','category','label','amountMinor'] <> '{}'::jsonb
        or jsonb_typeof(item->'personId')<>'number' or not coalesce(item->>'direction' in ('in','out'),false)
        or not coalesce(item->>'category' in ('meal','drink','gift','other'),false)
        or jsonb_typeof(item->'label')<>'string' or length(btrim(item->>'label'))=0 or length(item->>'label')>100
        or (item->'amountMinor'<>'null'::jsonb and (jsonb_typeof(item->'amountMinor')<>'number'
          or (item->>'amountMinor') !~ '^[0-9]+$' or (item->>'amountMinor')::numeric>9007199254740991))
        or not exists(select 1 from jsonb_array_elements(p_payload->'parties') p where p->>'partyType'='person' and p->'personId'=item->'personId')
      then raise exception 'Invalid courtesy item' using errcode='23514'; end if;
    end loop;
  end if;
  saved_id:=public.save_relation_event_before_courtesies(p_event_id,p_payload-'courtesies');
  if saved_id is not null and rows_json is not null then
    update relation_events set courtesies=nullif(rows_json,'[]'::jsonb) where id=saved_id and user_id=actor;
  end if;
  return saved_id;
end $$;
revoke all on function public.save_relation_event(bigint,jsonb) from public;
grant execute on function public.save_relation_event(bigint,jsonb) to authenticated;

-- New clients fail before saving on an unmigrated server instead of dropping the items.
create or replace function public.save_relation_courtesies(p_event_id bigint,p_payload jsonb) returns bigint
language sql security invoker set search_path=public,pg_temp as $$
  select public.save_relation_event(p_event_id,p_payload);
$$;
revoke all on function public.save_relation_courtesies(bigint,jsonb) from public;
grant execute on function public.save_relation_courtesies(bigint,jsonb) to authenticated;
commit;
