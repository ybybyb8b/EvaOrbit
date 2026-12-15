alter table public.important_dates add column if not exists dual_birthday boolean not null default false check(not dual_birthday or recurrence='yearly');

create or replace function public.save_important_date(p_id bigint,p_input jsonb) returns jsonb
language plpgsql security invoker set search_path=public as $$
declare saved public.important_dates; existing public.important_dates; category_name text:=btrim(coalesce(p_input->>'category',''));
begin
  if p_id is not null then
    select * into existing from public.important_dates where id=p_id and user_id=auth.uid();
    if not found then raise exception 'Important date not found' using errcode='P0002';end if;
  end if;
  if category_name<>'' and p_input ? 'category_color' then
    insert into public.important_date_categories(name,color) values(category_name,p_input->>'category_color')
      on conflict(user_id,name) do update set color=excluded.color,updated_at=now();
  end if;
  if p_id is null then
    insert into public.important_dates(title,date,recurrence,category,note,pinned,archived,reminder_time,reminder_days_before,calendar_type,lunar_date,lunar_leap_policy,background,background_image,count_mode,display_mode,dual_birthday)
      values(p_input->>'title',(p_input->>'date')::date,p_input->>'recurrence',category_name,p_input->>'note',
        (p_input->>'pinned')::boolean,(p_input->>'archived')::boolean,p_input->>'reminder_time',(p_input->>'reminder_days_before')::integer,coalesce(p_input->>'calendar_type','solar'),nullif(p_input->'lunar_date','null'::jsonb),coalesce(p_input->>'lunar_leap_policy','regular'),coalesce(p_input->'background','{"kind":"none"}'::jsonb),p_input->>'background_image',coalesce(p_input->>'count_mode','elapsed'),coalesce(p_input->>'display_mode','auto'),coalesce((p_input->>'dual_birthday')::boolean,false))
      returning * into saved;
  else
    update public.important_dates set title=p_input->>'title',date=(p_input->>'date')::date,recurrence=p_input->>'recurrence',
      category=category_name,note=p_input->>'note',pinned=(p_input->>'pinned')::boolean,archived=(p_input->>'archived')::boolean,
      reminder_time=p_input->>'reminder_time',reminder_days_before=(p_input->>'reminder_days_before')::integer,updated_at=now(),calendar_type=coalesce(p_input->>'calendar_type',existing.calendar_type),
      lunar_date=case when p_input ? 'calendar_type' then nullif(p_input->'lunar_date','null'::jsonb) else existing.lunar_date end,
      lunar_leap_policy=coalesce(p_input->>'lunar_leap_policy',existing.lunar_leap_policy),
      display_mode=coalesce(p_input->>'display_mode',existing.display_mode),
      dual_birthday=coalesce((p_input->>'dual_birthday')::boolean,case when p_input->>'recurrence'='yearly' then existing.dual_birthday else false end),
      count_mode=coalesce(p_input->>'count_mode',existing.count_mode),
      background=coalesce(p_input->'background',existing.background),
      background_image=case when p_input ? 'background_image' then p_input->>'background_image' else existing.background_image end
      where id=p_id and user_id=auth.uid() returning * into saved;
    if not found then raise exception 'Important date not found' using errcode='P0002'; end if;
  end if;
  return (to_jsonb(saved)-'background_image')||jsonb_build_object('category_color',(select color from public.important_date_categories where user_id=auth.uid() and name=category_name));
end $$;
