begin;

-- Private, server-derived provenance. Existing and restored rows intentionally
-- have no creator receipt; never infer provenance from names or edited notes.
create table evaorbit_agent_private.food_dish_creators (
  dish_id bigint primary key,
  user_id uuid not null,
  client_id uuid not null,
  foreign key (dish_id,user_id) references public.food_dishes(id,user_id) on delete cascade
);
revoke all on evaorbit_agent_private.food_dish_creators from public, anon, authenticated;

create function evaorbit_agent_private.record_food_dish_creator() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
  if public.evaorbit_is_external_oauth() then
    actor := evaorbit_agent_private.connection_client();
    if new.user_id is distinct from auth.uid() then
      raise insufficient_privilege using message = 'Menu creator account mismatch';
    end if;
    insert into evaorbit_agent_private.food_dish_creators(dish_id,user_id,client_id)
      values (new.id,new.user_id,actor);
  end if;
  return new;
end $$;
revoke all on function evaorbit_agent_private.record_food_dish_creator() from public, anon, authenticated;
create trigger agent_record_food_dish_creator after insert on public.food_dishes
for each row execute function evaorbit_agent_private.record_food_dish_creator();

create function evaorbit_agent_private.require_food_dish_delete_grant(p_user uuid,p_client uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user is null or p_user is distinct from auth.uid()
    or p_client is distinct from evaorbit_agent_private.connection_client() then
    raise insufficient_privilege using message = 'Menu deletion is not allowed';
  end if;
  perform 1 from public.agent_connections c
    where c.user_id=p_user and c.client_id=p_client and c.state='active'
      and (c.expires_at is null or c.expires_at>now())
      and jsonb_typeof(c.policy->'permissions')='array'
      and (c.policy->'permissions') ? 'food_dish:delete'
    for share;
  if not found then raise insufficient_privilege using message = 'Menu deletion is not allowed'; end if;
  perform 1 from auth.oauth_consents c
    where c.user_id=p_user and c.client_id=p_client and c.revoked_at is null
    for share;
  if not found then raise insufficient_privilege using message = 'Menu deletion is not allowed'; end if;
end $$;
revoke all on function evaorbit_agent_private.require_food_dish_delete_grant(uuid,uuid) from public, anon, authenticated;

-- Guard even an external delete that did not use the dedicated RPC.
-- The lock serializes reference creation and deletion, including array-only
-- Food links that do not have an ordinary foreign key on each element.
create function evaorbit_agent_private.guard_food_dish_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
declare actor uuid;
begin
  if not public.evaorbit_is_external_oauth() then return old; end if;
  actor := evaorbit_agent_private.connection_client();
  perform evaorbit_agent_private.require_food_dish_delete_grant(old.user_id,actor);
  if old.archived_at is not null or not exists (
    select 1 from evaorbit_agent_private.food_dish_creators r
    where r.dish_id=old.id and r.user_id=old.user_id and r.client_id=actor
  ) then raise insufficient_privilege using message = 'Menu deletion is not allowed'; end if;
  lock table public.food_logs, public.drink_logs in share row exclusive mode;
  if exists (select 1 from public.food_logs f where f.user_id=old.user_id
    and (f.food_dish_id=old.id or f.food_dish_ids @> array[old.id]))
    or exists (select 1 from public.drink_logs d where d.user_id=old.user_id and d.drink_menu_id=old.id)
  then raise check_violation using message = 'Menu item has linked food or drink records'; end if;
  return old;
end $$;
revoke all on function evaorbit_agent_private.guard_food_dish_delete() from public, anon, authenticated;
create trigger agent_guard_food_dish_delete before delete on public.food_dishes
for each row execute function evaorbit_agent_private.guard_food_dish_delete();

-- This RPC must exist before any external delete can be attempted by the app.
-- Never downgrade to owner removal or archival if migration/authorization fails.
create function public.evaorbit_agent_delete_own_food_dish(p_dish_id bigint) returns bigint
language plpgsql security definer set search_path = '' as $$
declare actor uuid := evaorbit_agent_private.connection_client(); removed_id bigint;
begin
  perform evaorbit_agent_private.require_food_dish_delete_grant(auth.uid(),actor);
  lock table public.food_logs, public.drink_logs in share row exclusive mode;
  delete from public.food_dishes where id=p_dish_id and user_id=auth.uid() returning id into removed_id;
  return removed_id;
end $$;
revoke all on function public.evaorbit_agent_delete_own_food_dish(bigint) from public, anon;
grant execute on function public.evaorbit_agent_delete_own_food_dish(bigint) to authenticated;
commit;
