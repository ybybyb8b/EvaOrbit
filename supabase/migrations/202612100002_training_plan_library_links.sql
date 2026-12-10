begin;

-- Synchronize only the display fields of linked items. Plans keep a snapshot,
-- so deleting a library item never removes or rolls back a planned exercise.
create or replace function public.sync_training_plan_library_item()
returns trigger language plpgsql security invoker set search_path = public as $$
declare
  saved_days jsonb;
  next_days jsonb;
  d jsonb;
  i integer;
  planned_video_url text;
  video_title text;
begin
  if old.payload is not distinct from new.payload then return new; end if;
  if new.kind <> 'exercise' and new.payload #>> '{course,videoEntry}' is distinct from 'true' then return new; end if;
  select days into saved_days from public.training_plans where user_id=new.user_id for update;
  if not found then return new; end if;
  next_days := saved_days;
  for d,i in select value,(ordinality-1)::integer from jsonb_array_elements(saved_days) with ordinality loop
    if new.kind='exercise' and jsonb_typeof(d->'exercises')='array' then
      d := jsonb_set(d,'{exercises}',(
        select coalesce(jsonb_agg(
          case when exercise->'libraryId'=to_jsonb(new.id)
            then (exercise-'image') || jsonb_strip_nulls(jsonb_build_object('name',new.payload->>'name','image',new.payload #> '{exercise,image}'))
            else exercise end order by ordinality),'[]'::jsonb)
        from jsonb_array_elements(d->'exercises') with ordinality as entries(exercise,ordinality)
      ));
    elsif new.kind='course' and jsonb_typeof(d->'videoLibraryIds')='object' then
      video_title := coalesce(nullif(new.payload #>> '{course,videos,0,title}',''),new.payload->>'name');
      for planned_video_url in select key from jsonb_each(d->'videoLibraryIds') where value=to_jsonb(new.id) loop
        d := jsonb_set(d,'{videoTitles}',coalesce(d->'videoTitles','{}'::jsonb) || jsonb_build_object(planned_video_url,video_title));
      end loop;
    end if;
    next_days := jsonb_set(next_days,array[i::text],d);
  end loop;
  if next_days is distinct from saved_days then
    update public.training_plans set days=next_days,version=version+1,updated_at=now() where user_id=new.user_id;
  end if;
  return new;
end;
$$;

revoke execute on function public.sync_training_plan_library_item() from public, anon;
create trigger training_library_sync_plan
after update of payload on public.training_library
for each row execute function public.sync_training_plan_library_item();

commit;
