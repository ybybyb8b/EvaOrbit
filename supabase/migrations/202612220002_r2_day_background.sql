create or replace function public.normalize_important_date_background() returns trigger language plpgsql set search_path=public as $$
declare kind text:=new.background->>'kind';
begin
  if jsonb_typeof(new.background) is distinct from 'object' or kind is null or kind not in ('none','solid','gradient','photo') then raise exception 'Invalid date background' using errcode='23514';end if;
  if (new.background - case kind when 'none' then array['kind'] when 'solid' then array['kind','color'] when 'gradient' then array['kind','color','secondary'] else array['kind','x','y','shade','zoom','largeCrop'] end) <> '{}'::jsonb then raise exception 'Unknown background setting' using errcode='23514';end if;
  if kind in ('solid','gradient') and coalesce(new.background->>'color','')!~'^#[0-9a-fA-F]{6}$' then raise exception 'Invalid background color' using errcode='23514';end if;
  if kind='gradient' and coalesce(new.background->>'secondary','')!~'^#[0-9a-fA-F]{6}$' then raise exception 'Invalid gradient color' using errcode='23514';end if;
  if kind='photo' then
    if new.background_image is null or length(new.background_image)>180000 or (new.background_image!~'^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$' and new.background_image!~'^r2-day:[a-f0-9]{64}\.(jpg|png|webp)$') then raise exception 'Choose a valid background photo' using errcode='23514';end if;
    if jsonb_typeof(new.background->'x') is distinct from 'number' or jsonb_typeof(new.background->'y') is distinct from 'number' or jsonb_typeof(new.background->'shade') is distinct from 'number' then raise exception 'Invalid photo positioning' using errcode='23514';end if;
    if new.background ? 'zoom' and (jsonb_typeof(new.background->'zoom') is distinct from 'number' or (new.background->>'zoom')::numeric not between 1 and 3) then raise exception 'Invalid photo zoom' using errcode='23514';end if;
    if (new.background->>'x')::numeric not between 0 and 100 or (new.background->>'y')::numeric not between 0 and 100 or (new.background->>'shade')::numeric not between 0 and 1 then raise exception 'Invalid photo positioning' using errcode='23514';end if;
    if new.background ? 'largeCrop' then
      if jsonb_typeof(new.background->'largeCrop') is distinct from 'object' then raise exception 'Invalid large-card crop' using errcode='23514';end if;
      if (new.background->'largeCrop') - array['x','y','zoom'] <> '{}'::jsonb
        or jsonb_typeof(new.background->'largeCrop'->'x') is distinct from 'number'
        or jsonb_typeof(new.background->'largeCrop'->'y') is distinct from 'number'
        or jsonb_typeof(new.background->'largeCrop'->'zoom') is distinct from 'number' then raise exception 'Invalid large-card crop' using errcode='23514';end if;
      if (new.background->'largeCrop'->>'x')::numeric not between 0 and 100
        or (new.background->'largeCrop'->>'y')::numeric not between 0 and 100
        or (new.background->'largeCrop'->>'zoom')::numeric not between 1 and 3 then raise exception 'Invalid large-card crop' using errcode='23514';end if;
    end if;
    if new.background_image like 'data:%' and octet_length(decode(split_part(new.background_image,',',2),'base64'))>131072 then raise exception 'Background photo too large' using errcode='23514';end if;
    new.background_image_version:=md5(new.background_image);
  else new.background_image:=null;new.background_image_version:=null;end if;
  return new;
end $$;

create or replace function public.enforce_important_date_photo_budget() returns trigger language plpgsql set search_path=public as $$
begin
  if (TG_OP='INSERT' or new.background_image is distinct from old.background_image) and new.background_image like 'data:%' and octet_length(decode(split_part(new.background_image,',',2),'base64'))>=100000 then raise exception 'New background photo must be smaller than 100 KB' using errcode='23514';end if;
  return new;
end $$;
-- Compare the exact old payload in Postgres rather than placing large base64
-- images in a PostgREST URL. RLS and caller identity remain in force.
create or replace function public.migrate_day_memory_r2(p_id bigint,p_previous jsonb,p_next jsonb)
returns boolean language sql security invoker set search_path=public as $$
 with changed as (
  update public.day_memories set payload=p_next
  where id=p_id and user_id=auth.uid() and payload=p_previous
  returning id
 ) select exists(select 1 from changed)
$$;
create or replace function public.migrate_day_background_r2(p_id bigint,p_previous text,p_next text)
returns boolean language sql security invoker set search_path=public as $$
 with changed as (
  update public.important_dates set background_image=p_next
  where id=p_id and user_id=auth.uid() and background_image=p_previous
  returning id
 ) select exists(select 1 from changed)
$$;
revoke all on function public.migrate_day_memory_r2(bigint,jsonb,jsonb) from public,anon;
revoke all on function public.migrate_day_background_r2(bigint,text,text) from public,anon;
grant execute on function public.migrate_day_memory_r2(bigint,jsonb,jsonb) to authenticated;
grant execute on function public.migrate_day_background_r2(bigint,text,text) to authenticated;
