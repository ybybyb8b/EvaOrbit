import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { parseHealthKitUpload, parseInstallationId } from "../src/lib/healthkit.ts";

const sampleId = "946E6CF1-96F2-EE47-3D45-B0FAB32DB24D";
const instant = "2026-12-10T00:00:00.000Z";
const deletion = { operation: "delete", sampleId };
const weight = { operation: "upsert", sampleId, occurredAt: instant, weightKg: 65 };
const flow = { operation: "upsert", sampleId, startAt: instant, endAt: instant, flow: "light", cycleStart: true };
const read = { ...deletion, metric: "sleep", streamId: randomUUID(), revision: 1 };

test("mixed uploads accept Apple sample IDs independently of EO device and stream UUIDs", () => {
  const result = parseHealthKitUpload({
    bodyMassChanges: [weight, deletion],
    menstrualFlowChanges: [flow, deletion],
    readChanges: [read, { ...read, metric: "workout" }],
  });
  for (const changes of [result.bodyMassChanges, result.menstrualFlowChanges, result.readChanges]) {
    assert.deepEqual(changes.map(change => change.sampleId), [sampleId.toLowerCase(), sampleId.toLowerCase()]);
  }
  assert.throws(() => parseInstallationId(sampleId), /Installation ID is invalid/);
  assert.throws(() => parseHealthKitUpload({ readChanges: [{ ...read, streamId: sampleId }] }), /stream ID is invalid/);
  assert.throws(() => parseHealthKitUpload({ bodyMassChanges: [{ ...deletion, sampleId: "not-a-uuid" }] }), /sample ID is invalid/);
});

test("UUID migration preserves RPC privileges and accepts repeat uploads and deletions", async () => {
  const db = new PGlite();
  const migration = name => readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8");
  try {
    await db.exec(`create role anon;create role authenticated;create role service_role;
      create schema auth;create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$select null::uuid$$;
      create function public.set_updated_at() returns trigger language plpgsql as $$begin new.updated_at=now();return new;end$$;
      create table public.notification_deliveries(user_id uuid,scheduled_at timestamptz,source_type text,target_type text);`);
    for (const name of [
      "202609010001_healthkit_energy",
      "202609090002_weight",
      "202609130001_period_medication",
      "202609130003_healthkit_menstrual_flow",
      "202609140001_healthkit_menstrual_period_ranges",
      "202609140002_healthkit_menstrual_period_reconcile_privilege",
      "202610050003_healthkit_weight_merge",
    ]) await db.exec(migration(name));
    const owner = randomUUID();
    await db.query("insert into auth.users values($1)", [owner]);
    const routines = [
      ["ingest_healthkit_body_mass_changes", "weight_records", weight],
      ["ingest_healthkit_menstrual_flow_changes", "menstrual_flow_records", flow],
    ];
    const ingest = (name, change) => db.query(`select public.${name}($1::uuid,$2::jsonb)`, [owner, JSON.stringify([change])]);
    for (const [name, , change] of routines) await assert.rejects(ingest(name, change), /Invalid .* change/);
    for (let repeat = 0; repeat < 2; repeat++) await db.exec(migration("202612100001_healthkit_sample_uuid"));
    for (const [name, table, change] of routines) {
      const { rows: [access] } = await db.query(`select has_function_privilege('authenticated',$1,'execute') as client,
        has_function_privilege('service_role',$1,'execute') as service`, [`public.${name}(uuid,jsonb)`]);
      assert.deepEqual(access, { client: false, service: true });
      await assert.rejects(ingest(name, { operation: "delete" }), /Invalid .* change/);
      await ingest(name, change);
      await ingest(name, change);
      const visible = table === "menstrual_flow_records" ? "and deleted_at is null" : "";
      const count = async () => (await db.query(`select count(*)::int as n from public.${table} where healthkit_sample_id=$1 ${visible}`, [sampleId])).rows[0].n;
      assert.equal(await count(), 1);
      await ingest(name, deletion);
      await ingest(name, deletion);
      assert.equal(await count(), 0);
    }
  } finally {
    await db.close();
  }
});
