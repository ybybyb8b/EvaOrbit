begin;

alter table public.drink_logs add constraint drink_logs_id_user_unique unique (id,user_id);
alter table public.food_logs add column meal_drink_id bigint,
  add constraint food_logs_meal_drink_fkey foreign key (meal_drink_id,user_id)
  references public.drink_logs(id,user_id) on delete set null (meal_drink_id);
create unique index food_logs_meal_drink_unique on public.food_logs(meal_drink_id) where meal_drink_id is not null;

-- Keep both writes in the same transaction, using the caller's existing RLS.
create function public.create_food_with_drink(p_food jsonb,p_drink jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare
  food public.food_logs;
  drink public.drink_logs;
  drink_id bigint;
  food_id bigint;
  owner_id uuid := auth.uid();
begin
  if owner_id is null then raise exception 'Authentication required' using errcode='42501'; end if;
  food := jsonb_populate_record(null::public.food_logs,p_food);
  drink := jsonb_populate_record(null::public.drink_logs,p_drink);
  insert into public.drink_logs (
    user_id,occurred_at,occurred_has_explicit_time,name,drink_type,consumed_volume_ml,nutrition_reference,
    drink_kcal_mode,sugar_level,temperature,rating,estimated_kcal,kcal_min,kcal_max,confidence,
    drink_menu_id,food_place_id,food_library_id,notes
  ) values (
    owner_id,food.occurred_at,food.occurred_has_explicit_time,drink.name,drink.drink_type,drink.consumed_volume_ml,drink.nutrition_reference,
    drink.drink_kcal_mode,drink.sugar_level,drink.temperature,drink.rating,drink.estimated_kcal,drink.kcal_min,drink.kcal_max,drink.confidence,
    drink.drink_menu_id,drink.food_place_id,drink.food_library_id,drink.notes
  ) returning id into drink_id;
  insert into public.food_logs (
    user_id,occurred_at,occurred_has_explicit_time,meal_type,title,description,scene,rating,estimated_kcal,kcal_min,kcal_max,confidence,
    image_url,attachment_id,food_library_id,food_library_items,food_kcal_mode,consumed_weight_g,food_place_id,food_dish_id,food_dish_ids,meal_drink_id
  ) values (
    owner_id,food.occurred_at,food.occurred_has_explicit_time,food.meal_type,food.title,food.description,food.scene,food.rating,
    food.estimated_kcal,food.kcal_min,food.kcal_max,food.confidence,food.image_url,food.attachment_id,food.food_library_id,
    food.food_library_items,food.food_kcal_mode,food.consumed_weight_g,food.food_place_id,food.food_dish_id,food.food_dish_ids,drink_id
  ) returning id into food_id;
  return food_id;
end;
$$;
revoke all on function public.create_food_with_drink(jsonb,jsonb) from public,anon;
grant execute on function public.create_food_with_drink(jsonb,jsonb) to authenticated;

commit;
