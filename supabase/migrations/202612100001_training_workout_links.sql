begin;

-- Session links reference existing Workout rows. Updating a session never writes
-- to its sources. The completion RPC already serializes plan writes per account.
create or replace function public.check_training_workout_links()
returns trigger language plpgsql security invoker set search_path=public as $$
declare
  links jsonb := coalesce(new.session_details->'workoutLogIds', '[]'::jsonb);
  source public.training_logs;
  available integer := 0;
begin
  -- Privileged backup restores can include historical links to deleted sources.
  if auth.uid() is null then return new; end if;

  if tg_op = 'UPDATE' then
    if coalesce(old.session_details->'workoutLogIds', '[]'::jsonb) is distinct from links then
      raise exception 'TRAINING_WORKOUT_LINKS_IMMUTABLE';
    end if;
    if old.plan_completion_key is not distinct from new.plan_completion_key then return new; end if;
  end if;

  if jsonb_typeof(links) <> 'array' or jsonb_array_length(links) > 30 then
    raise exception 'TRAINING_WORKOUT_NOT_AVAILABLE';
  end if;
  if new.workout_sample_id is not null and links <> '[]'::jsonb then
    raise exception 'TRAINING_WORKOUT_NOT_AVAILABLE';
  end if;

  -- Preserve compatibility with old clients that complete a plan on the source row.
  if new.workout_sample_id is not null and new.plan_completion_key is not null and exists (
    select 1 from public.training_logs completed where completed.user_id = new.user_id
    and completed.plan_completion_key is not null
    and completed.session_details->'workoutLogIds' @> jsonb_build_array(new.id)
  ) then raise exception 'TRAINING_WORKOUT_ALREADY_COMPLETED'; end if;

  if links = '[]'::jsonb then return new; end if;

  for source in
    select workout.* from public.training_logs workout
    where workout.user_id = new.user_id and workout.workout_sample_id is not null and not workout.workout_deleted
    and links @> jsonb_build_array(workout.id)
    order by workout.id for share
  loop
    available := available + 1;
    if new.plan_completion_key is not null and (source.plan_completion_key is not null or exists (
      select 1 from public.training_logs completed where completed.user_id = new.user_id
      and completed.plan_completion_key is not null
      and completed.session_details->'workoutLogIds' @> jsonb_build_array(source.id)
    )) then raise exception 'TRAINING_WORKOUT_ALREADY_COMPLETED'; end if;
  end loop;
  if available <> jsonb_array_length(links) then raise exception 'TRAINING_WORKOUT_NOT_AVAILABLE'; end if;
  return new;
end;
$$;

create trigger training_workout_links before insert or update of session_details, plan_completion_key on public.training_logs
for each row execute function public.check_training_workout_links();

commit;
