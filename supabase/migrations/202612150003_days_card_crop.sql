create or replace function public.normalize_important_date_background() returns trigger language plpgsql set search_path=public as $$
declare kind text:=new.background->>'kind';
begin
  if jsonb_typeof(new.background) is distinct from 'object' or kind is null or kind not in ('none','solid','gradient','photo') then raise exception 'Invalid date background' using errcode='23514';end if;
  if (new.background - case kind when 'none' then array['kind'] when 'solid' then array['kind','color'] when 'gradient' then array['kind','color','secondary'] else array['kind','x','y','shade','zoom','largeCrop'] end) <> '{}'::jsonb then raise exception 'Unknown background setting' using errcode='23514';end if;
  if kind in ('solid','gradient') and coalesce(new.background->>'color','')!~'^#[0-9a-fA-F]{6}$' then raise exception 'Invalid background color' using errcode='23514';end if;
  if kind='gradient' and coalesce(new.background->>'secondary','')!~'^#[0-9a-fA-F]{6}$' then raise exception 'Invalid gradient color' using errcode='23514';end if;
  if kind='photo' then
    if new.background_image is null or length(new.background_image)>180000 or new.background_image!~'^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$' then raise exception 'Choose a valid background photo' using errcode='23514';end if;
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
    if octet_length(decode(split_part(new.background_image,',',2),'base64'))>131072 then raise exception 'Background photo too large' using errcode='23514';end if;
    new.background_image_version:=md5(new.background_image);
  else new.background_image:=null;new.background_image_version:=null;end if;
  return new;
end $$;
