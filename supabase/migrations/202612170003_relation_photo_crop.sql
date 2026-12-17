alter table public.relation_people add column if not exists photo_crop jsonb;
alter table public.relation_people add constraint relation_people_photo_crop_valid check (
  photo_crop is null or case
    when jsonb_typeof(photo_crop) = 'object'
      and jsonb_typeof(photo_crop->'x') = 'number'
      and jsonb_typeof(photo_crop->'y') = 'number'
      and jsonb_typeof(photo_crop->'zoom') = 'number'
    then (photo_crop->>'x')::numeric between 0 and 100
      and (photo_crop->>'y')::numeric between 0 and 100
      and (photo_crop->>'zoom')::numeric between 1 and 3
    else false end
);
