begin;

-- HealthKit supplies opaque UUIDs. Widen only the sample ID check in the existing
-- RPCs, keeping their merge, tombstone, access and EO sync-identifier rules.
do $migration$
declare
  routine regprocedure;
  definition text;
  previous_check constant text := $old$(change->>'sampleId')!~*'^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'$old$;
  sample_check constant text := $new$coalesce(change->>'sampleId','')!~*'^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'$new$;
begin
  foreach routine in array array[
    'public.ingest_healthkit_body_mass_changes(uuid,jsonb)'::regprocedure,
    'public.ingest_healthkit_menstrual_flow_changes(uuid,jsonb)'::regprocedure
  ] loop
    definition := pg_get_functiondef(routine);
    if strpos(definition, previous_check) > 0 then
      execute replace(definition, previous_check, sample_check);
    elsif strpos(definition, sample_check) = 0 then
      raise exception 'Unexpected HealthKit sample ID check in %', routine;
    end if;
  end loop;
end
$migration$;

commit;
