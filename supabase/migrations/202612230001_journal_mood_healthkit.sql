begin;

-- Only manually authored, explicitly selected mood fields are queued. Journal text,
-- energy, and Apple-originated data never enter this write-back path.
create table public.journal_mood_healthkit_queue (
  user_id uuid not null references auth.users(id) on delete cascade,
  mirror_id uuid not null,
  journal_id bigint not null,
  desired jsonb,
  revision integer not null default 1 check (revision > 0),
  pending boolean not null default true,
  available_at timestamptz not null default now(),
  lease_token uuid,
  lease_revision integer,
  lease_expires_at timestamptz,
  primary key (user_id, mirror_id)
);
alter table public.journal_mood_healthkit_queue enable row level security;
revoke all on public.journal_mood_healthkit_queue from public, anon, authenticated;
create index journal_mood_healthkit_pending_idx
  on public.journal_mood_healthkit_queue (user_id, available_at, mirror_id) where pending;
create index journal_mood_healthkit_document_idx
  on public.journal_mood_healthkit_queue (user_id, journal_id);

create function public.enqueue_journal_mood_healthkit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
  document_id bigint;
  mood jsonb;
  ids uuid[] := '{}';
  mirror uuid;
  payload jsonb;
begin
  if tg_op = 'DELETE' then
    owner_id := old.user_id;
    document_id := old.id;
  else
    owner_id := new.user_id;
    document_id := new.id;
    if jsonb_typeof(new.journal_payload->'blocks') = 'array' then
      for mood in select value from jsonb_array_elements(new.journal_payload->'blocks') loop
        if mood->>'kind' is distinct from 'mood' or mood->>'source' is distinct from 'manual'
          or mood->>'healthKitMirrorId' is null then continue; end if;
        mirror := (mood->>'healthKitMirrorId')::uuid;
        if mirror = any(ids) then raise exception 'Duplicate Journal mood mirror'; end if;
        ids := array_append(ids, mirror);
        payload := jsonb_build_object(
          'date', to_char(new.date, 'YYYY-MM-DD'),
          'time', case when mood->>'moodKind' = 'momentaryEmotion' then coalesce(mood->>'time', new.journal_time) else null end,
          'kind', mood->>'moodKind',
          'score', mood->'score',
          'labels', coalesce(mood->'labelCodes', '[]'::jsonb),
          'associations', coalesce(mood->'associationCodes', '[]'::jsonb)
        );
        if payload->>'kind' is null or payload->>'kind' not in ('momentaryEmotion','dailyMood')
          or jsonb_typeof(payload->'score') is distinct from 'number'
          or (payload->>'score')::numeric not between -1 and 1
          or (payload->>'kind' = 'momentaryEmotion' and
            (payload->>'time' is null or payload->>'time' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'))
          or jsonb_typeof(payload->'labels') is distinct from 'array'
          or jsonb_typeof(payload->'associations') is distinct from 'array'
        then raise exception 'Invalid Journal mood mirror'; end if;
        insert into public.journal_mood_healthkit_queue (user_id, mirror_id, journal_id, desired)
          values (owner_id, mirror, document_id, payload)
          on conflict (user_id, mirror_id) do update set
            desired = excluded.desired,
            revision = journal_mood_healthkit_queue.revision + 1,
            pending = true,
            available_at = now()
          where journal_mood_healthkit_queue.journal_id = excluded.journal_id
            and journal_mood_healthkit_queue.desired is distinct from excluded.desired;
        if exists (
          select 1 from public.journal_mood_healthkit_queue
          where user_id = owner_id and mirror_id = mirror and journal_id <> document_id
        ) then raise exception 'Journal mood mirror belongs to another document'; end if;
      end loop;
    end if;
  end if;
  update public.journal_mood_healthkit_queue
     set desired = null, revision = revision + 1, pending = true, available_at = now()
   where user_id = owner_id and journal_id = document_id and not (mirror_id = any(ids))
     and desired is not null;
  return null;
end;
$$;
revoke all on function public.enqueue_journal_mood_healthkit() from public, anon, authenticated;
create trigger daily_journal_mood_healthkit_queue
after insert or update of journal_payload, journal_time, date or delete on public.daily_journal_entries
for each row execute function public.enqueue_journal_mood_healthkit();

-- A claim prevents reordering concurrent devices/retries while a HealthKit operation
-- is in flight. Journal edits may enqueue a newer version without dropping the lease.
create function public.claim_journal_mood_healthkit(p_user_id uuid) returns jsonb
language sql security invoker set search_path = '' as $$
  with candidate as (
    select mirror_id from public.journal_mood_healthkit_queue
     where user_id = p_user_id and pending and available_at <= now()
       and (lease_expires_at is null or lease_expires_at <= now())
     order by available_at, mirror_id limit 12 for update skip locked
  ), leased as (
    update public.journal_mood_healthkit_queue q
       set lease_token = gen_random_uuid(), lease_revision = revision, lease_expires_at = now() + interval '3 minutes'
      from candidate c where q.user_id = p_user_id and q.mirror_id = c.mirror_id
    returning q.mirror_id, q.revision, q.desired, q.lease_token, q.lease_expires_at
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object(
      'id', mirror_id, 'revision', revision, 'desired', desired, 'leaseToken', lease_token,
      'leaseExpiryMs', floor(extract(epoch from lease_expires_at)*1000))) from leased), '[]'::jsonb),
    'waiting', greatest(0, (select count(*) from public.journal_mood_healthkit_queue
      where user_id = p_user_id and pending) - (select count(*) from leased))
  );
$$;

create function public.ack_journal_mood_healthkit(p_user_id uuid,p_mirror_id uuid,p_lease_token uuid,p_success boolean)
returns boolean language sql security invoker set search_path = '' as $$
  with acknowledged as (
    update public.journal_mood_healthkit_queue
    set pending = not (p_success and revision = lease_revision),
        available_at = case when not p_success and revision = lease_revision then now() + interval '45 seconds' else now() end,
        lease_token = null, lease_revision = null, lease_expires_at = null
    where user_id = p_user_id and mirror_id = p_mirror_id and lease_token = p_lease_token
    returning pending
  )
  select exists(select 1 from acknowledged where not pending);
$$;
revoke all on function public.claim_journal_mood_healthkit(uuid), public.ack_journal_mood_healthkit(uuid,uuid,uuid,boolean) from public, anon, authenticated;
grant select,update on public.journal_mood_healthkit_queue to service_role;
grant execute on function public.claim_journal_mood_healthkit(uuid), public.ack_journal_mood_healthkit(uuid,uuid,uuid,boolean) to service_role;
commit;
