-- Keep a gift's preparation and delivery separate from an actual meetup.
alter table public.relation_events
  add column if not exists gift_tracked boolean not null default false,
  add column if not exists gift_purchased_on date,
  add column if not exists gift_sent_on date,
  add column if not exists gift_day_id bigint references public.important_dates(id) on delete set null,
  add column if not exists gift_occasion_on date,
  add column if not exists gift_meeting_id bigint references public.relation_events(id) on delete set null;
create index if not exists relation_gifts_pending on public.relation_events(user_id,occurred_at desc,id) where gift_tracked and gift_sent_on is null;
create index if not exists relation_gifts_by_meeting on public.relation_events(gift_meeting_id) where gift_meeting_id is not null;

-- Preserve the financial/party validation and legacy payload behavior in the original RPC.
do $$ begin
  if to_regprocedure('public.save_relation_event_core(bigint,jsonb)') is null then
    alter function public.save_relation_event(bigint,jsonb) rename to save_relation_event_core;
  end if;
end $$;
revoke all on function public.save_relation_event_core(bigint,jsonb) from public, authenticated;

create or replace function public.save_relation_event(p_event_id bigint,p_payload jsonb) returns bigint
language plpgsql security definer set search_path=public,pg_temp as $$
declare
  actor uuid:=auth.uid();
  old_event relation_events%rowtype; gift relation_events%rowtype;
  saved_id bigint; gift_id bigint; wanted bigint[]; previous_ids bigint[];
  previous_day date; meetup_day date; bought date; sent date; occasion date; day_id bigint;
  tracking boolean; event_when timestamptz:=(p_payload->>'occurredAt')::timestamptz;
  is_meeting boolean:=p_payload->>'eventType'='interaction' and coalesce((p_payload->>'isInPerson')::boolean,false);
begin
  if actor is null then raise exception 'Authentication required'; end if;
  -- Serialize edits within one owner to avoid two meetings delivering the same gift.
  perform pg_advisory_xact_lock(hashtextextended(actor::text,60017));
  if p_event_id is not null then
    select * into old_event from relation_events where id=p_event_id and user_id=actor for update;
    if not found then return null; end if;
  end if;
  if p_payload ? 'giftTracked' and jsonb_typeof(p_payload->'giftTracked') <> 'boolean' then
    raise exception 'Invalid gift progress' using errcode='23514';
  end if;
  tracking:=coalesce(old_event.gift_tracked,false) or coalesce((p_payload->>'giftTracked')::boolean,false);
  if tracking then
    if p_payload->>'eventType' is distinct from 'gift' or p_payload->>'giftDirection' is distinct from 'out' or coalesce((p_payload->>'isInPerson')::boolean,false) then
      raise exception '请单独记录见面；只有送出的礼物可记录进度' using errcode='23514';
    end if;
    bought:=case when p_payload ? 'giftPurchasedOn' then (p_payload->>'giftPurchasedOn')::date else old_event.gift_purchased_on end;
    sent:=case when p_payload ? 'giftSentOn' then (p_payload->>'giftSentOn')::date else old_event.gift_sent_on end;
    day_id:=case when p_payload ? 'giftDayId' then (p_payload->>'giftDayId')::bigint else old_event.gift_day_id end;
    occasion:=case when p_payload ? 'giftOccasionOn' then (p_payload->>'giftOccasionOn')::date else old_event.gift_occasion_on end;
    if day_id is not null and not exists(select 1 from important_dates where id=day_id and user_id=actor) then
      raise exception '关联的 Days 日期不存在' using errcode='23514';
    end if;
    if day_id is null and occasion is not null and (p_payload ? 'giftOccasionOn') then
      raise exception '请先选关联的 Days 日期' using errcode='23514';
    end if;
    if bought>sent then raise exception '送出日期不能早于购买日期' using errcode='23514'; end if;
    if old_event.gift_meeting_id is not null and sent is distinct from old_event.gift_sent_on then
      raise exception '请在关联的见面记录里修改送出日期或先解除关联' using errcode='23514';
    end if;
  elsif p_payload->>'giftPurchasedOn' is not null or p_payload->>'giftSentOn' is not null or p_payload->>'giftDayId' is not null or p_payload->>'giftOccasionOn' is not null then
    raise exception '请先启用礼物进度' using errcode='23514';
  end if;

  select coalesce(array_agg(id order by id),'{}'),min(gift_sent_on) into previous_ids,previous_day
    from relation_events where gift_meeting_id=p_event_id and user_id=actor;
  if p_payload ? 'sentGiftIds' then
    if not is_meeting or jsonb_typeof(p_payload->'sentGiftIds') is distinct from 'array' or jsonb_array_length(p_payload->'sentGiftIds')>100 then
      raise exception '只有见面可以关联已送礼物' using errcode='23514';
    end if;
    select coalesce(array_agg(value::bigint),'{}') into wanted from jsonb_array_elements_text(p_payload->'sentGiftIds');
    if exists(select 1 from unnest(wanted) n where n is null or n<=0) or cardinality(wanted)<>(select count(distinct n) from unnest(wanted) n) then
      raise exception '礼物 ID 无效或重复' using errcode='23514';
    end if;
  else wanted:=previous_ids;
  end if;
  if cardinality(wanted)>0 and not is_meeting then
    raise exception '请先解除关联的礼物' using errcode='23514';
  end if;
  if p_payload ? 'meetingOn' then
    meetup_day:=(p_payload->>'meetingOn')::date;
    if not is_meeting or meetup_day is null or abs(extract(epoch from (event_when-((meetup_day+time '12:00') at time zone 'UTC'))))>93600 then
      raise exception '见面日期与记录时间不符' using errcode='23514';
    end if;
  elsif event_when=old_event.occurred_at and previous_day is not null then meetup_day:=previous_day;
  else meetup_day:=(event_when at time zone 'Asia/Shanghai')::date;
  end if;

  saved_id:=public.save_relation_event_core(p_event_id,p_payload);
  if saved_id is null then return null; end if;
  if tracking then
    if old_event.gift_meeting_id is not null and exists(
      select 1 from relation_event_parties p where p.event_id=saved_id and p.party_type='person' and not exists(
        select 1 from relation_event_parties m where m.event_id=old_event.gift_meeting_id and m.person_id=p.person_id)) then
      raise exception '收礼人不在已关联的见面记录里' using errcode='23514';
    end if;
    update relation_events set gift_tracked=true,gift_purchased_on=bought,gift_sent_on=sent,gift_day_id=day_id,gift_occasion_on=occasion where id=saved_id and user_id=actor;
  end if;
  update relation_events set gift_meeting_id=null,updated_at=now()
    where gift_meeting_id=saved_id and user_id=actor and not(id=any(wanted));
  foreach gift_id in array wanted loop
    select * into gift from relation_events where id=gift_id and user_id=actor for update;
    if not found or not gift.gift_tracked or (gift.gift_meeting_id is not null and gift.gift_meeting_id<>saved_id) or
      (gift.gift_meeting_id is null and gift.gift_sent_on is not null) or exists(
        select 1 from relation_event_parties p where p.event_id=gift_id and p.party_type='person' and not exists(
          select 1 from relation_event_parties m where m.event_id=saved_id and m.person_id=p.person_id)) then
      raise exception '此礼物已送出，或收礼人不在本次见面中' using errcode='23514';
    end if;
    if gift.gift_purchased_on>meetup_day then raise exception '见面日期不能早于礼物购买日期' using errcode='23514'; end if;
    update relation_events set gift_meeting_id=saved_id,gift_sent_on=meetup_day,updated_at=now()
      where id=gift_id and user_id=actor and (gift_meeting_id is distinct from saved_id or gift_sent_on is distinct from meetup_day);
  end loop;
  return saved_id;
end $$;
revoke all on function public.save_relation_event(bigint,jsonb) from public;
grant execute on function public.save_relation_event(bigint,jsonb) to authenticated;
