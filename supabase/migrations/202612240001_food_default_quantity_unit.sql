ALTER TABLE public.food_library ADD COLUMN IF NOT EXISTS default_quantity_unit text CHECK (default_quantity_unit IN ('g','ml','serving'));
