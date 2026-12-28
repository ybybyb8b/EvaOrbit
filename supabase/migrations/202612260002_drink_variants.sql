ALTER TABLE public.food_library ADD COLUMN IF NOT EXISTS drink_variants jsonb
  CHECK (drink_variants IS NULL OR jsonb_typeof(drink_variants)='array');
