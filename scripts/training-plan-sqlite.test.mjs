import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import test from "node:test";

test("SQLite training completion is atomic, idempotent, version-safe and preserves existing logs", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "evaorbit-training-plan-"));
  try {
    const program = String.raw`
      import assert from "node:assert/strict";
      import { randomUUID } from "node:crypto";
      import { DatabaseSync } from "node:sqlite";
      import { writeFileSync } from "node:fs";
      import { spawnSync } from "node:child_process";
      import { BACKUP_TABLES, BACKUP_VERSION, BACKUP_SCHEMA_VERSION, emptyBackupResources, sanitizeExportRow } from "./src/lib/data-backup.ts";
      import { getRepository } from "./src/lib/repositories/index.ts";
      import { parseTrainingPlanWrite, trainingTemplate, trainingDayDraft, retainedTrainingDay } from "./src/lib/training-plan.ts";
      const { createTrainingLog, getTrainingLog, deleteTrainingLog } = await import("./src/lib/services/training.ts");
      const { parseNewTrainingLog } = await import("./src/lib/validation.ts");
      const r = await getRepository();
      const template = trainingTemplate();
      template.days[0].exercises = [{ id: "row", name: "划船", phase: "warmup", sets: 3, target: "12 次" }];
      template.days[0].videoUrls = ["https://example.com/training"];
      const log = { occurredAt: "2026-10-15T04:00:00.000Z", occurredHasExplicitTime: false, ...trainingDayDraft({ ...template, version: 1, updatedAt: "" }) };
      log.sessionDetails.exercises[0].completedSets = 2;
      log.sessionDetails.videos[0].completed = true;
      // SQLite persists JSON, which omits undefined optional fields.
      const storedDetails = JSON.parse(JSON.stringify(log.sessionDetails));
      const ordinary = await r.createTrainingLog(log);
      assert.equal(await r.getTrainingPlan(), null, "ordinary and MCP writes never create a plan");
      let plan = await r.saveTrainingPlan(parseTrainingPlanWrite({ ...template, expectedVersion: 0 }));
      await r.setTrainingSuggestionExcluded({ kind: "exercise", value: "划船" }, true);
      await r.setTrainingSuggestionExcluded({ kind: "exercise", value: "划船" }, true);
      assert.deepEqual(await r.listTrainingSuggestionExclusions(), [{ kind: "exercise", value: "划船" }]);
      assert.deepEqual((await r.getTrainingLog(ordinary.id)).sessionDetails, storedDetails);
      assert.equal((await r.getTrainingPlan()).version, plan.version, "removing a candidate never advances or edits the plan");
      await assert.rejects(r.saveTrainingPlan({ ...trainingTemplate(), expectedVersion: 0 }), /更新/);
      const initial = structuredClone(plan);
      const temporary = await createTrainingLog(parseNewTrainingLog({ ...log, course: "Temporary core session", sessionDetails: null }));
      assert.equal((await getTrainingLog(temporary.id)).course, "Temporary core session", "standalone session persists through the same validation and service path as POST");
      assert.equal((await getTrainingLog(temporary.id)).sessionDetails ?? null, null);
      assert.ok(!(await getTrainingLog(temporary.id)).planCompleted);
      assert.deepEqual(await r.getTrainingPlan(), initial, "logging temporary training does not edit or advance an existing four-day plan");
      await deleteTrainingLog(temporary.id);
      assert.deepEqual(await r.getTrainingPlan(), initial, "deleting temporary training also leaves the plan alone");
      const firstRequest = { expectedVersion: plan.version, dayId: plan.currentDayId, requestKey: randomUUID(), log };
      const first = await r.completeTrainingPlan(firstRequest);
      assert.deepEqual(first.log.sessionDetails, storedDetails);
      assert.equal(first.plan.currentDayId, "day-2");
      assert.equal((await r.completeTrainingPlan(firstRequest)).log.id, first.log.id);
      assert.equal((await r.listTrainingLogs()).length, 2);
      await assert.rejects(r.completeTrainingPlan({ ...firstRequest, requestKey: randomUUID() }), /更新/);
      assert.equal((await r.getTrainingPlan()).version, first.plan.version);
      plan = first.plan;
      // Insert failure rolls back both the new log and the cursor.
      await assert.rejects(r.completeTrainingPlan({ ...firstRequest, expectedVersion: plan.version, dayId: plan.currentDayId, requestKey: randomUUID(), log: { ...log, trainingType: "invalid" } }));
      assert.deepEqual(await r.getTrainingPlan(), plan);
      assert.equal((await r.listTrainingLogs()).length, 2);
      // A failure after insertion must also undo the log.
      const db = new DatabaseSync(process.env.EVAORBIT_SQLITE_PATH);
      db.exec("CREATE TRIGGER fail_plan_advance BEFORE UPDATE ON training_plans BEGIN SELECT RAISE(ABORT,'test rollback'); END");
      await assert.rejects(r.completeTrainingPlan({ ...firstRequest, expectedVersion: plan.version, dayId: plan.currentDayId, requestKey: randomUUID() }), /test rollback/);
      assert.equal((await r.listTrainingLogs()).length, 2);
      db.exec("DROP TRIGGER fail_plan_advance");
      assert.deepEqual(await r.getTrainingPlan(), plan);
      for (const expected of ["day-3", "day-4", "day-1"]) {
        const result = await r.completeTrainingPlan({ expectedVersion: plan.version, dayId: plan.currentDayId, requestKey: randomUUID(), log });
        plan = result.plan;
        assert.equal(plan.currentDayId, expected);
      }
      // Old request remains idempotent after a full cycle.
      assert.equal((await r.completeTrainingPlan(firstRequest)).log.id, first.log.id);
      assert.deepEqual(await r.getTrainingPlan(), plan);
      plan = await r.saveTrainingPlan({ ...plan, days: [...plan.days].reverse(), expectedVersion: plan.version });
      assert.equal(plan.currentDayId, "day-1");
      const remaining = plan.days.filter(day => day.id !== plan.currentDayId);
      const nextDay = retainedTrainingDay(plan.days, remaining, plan.currentDayId);
      plan = await r.saveTrainingPlan({ ...plan, days: remaining, currentDayId: nextDay, expectedVersion: plan.version });
      assert.equal(plan.currentDayId, "day-4");
      assert.deepEqual(await r.getTrainingLog(first.log.id), first.log, "plan editing cannot rewrite historical snapshots");
      await r.updateTrainingLog(ordinary.id, { notes: "MCP update" });
      assert.deepEqual((await r.getTrainingLog(ordinary.id)).sessionDetails, storedDetails, "legacy PATCH must not clear session details");
      await r.deleteTrainingLog(first.log.id);
      assert.deepEqual(await r.getTrainingPlan(), plan, "log edits/deletion do not change cursor");
      plan = await r.saveTrainingPlan({ ...plan, days: [], currentDayId: null, expectedVersion: plan.version });
      await assert.rejects(r.completeTrainingPlan({ ...firstRequest, expectedVersion: plan.version, requestKey: randomUUID() }));
      assert.equal(plan.currentDayId, null);
      assert.throws(() => db.prepare("UPDATE training_plans SET current_day_id='missing'").run());
      assert.throws(() => db.prepare("UPDATE training_plans SET days=?,current_day_id='missing'").run(JSON.stringify(initial.days)));
      plan = await r.saveTrainingPlan({ ...initial, expectedVersion: plan.version });
      const sourceIds = [];
      for (const notes of ['Watch A', 'Watch B']) {
        const source = await r.createTrainingLog({ ...log, notes });
        db.prepare('UPDATE training_logs SET workout=? WHERE id=?').run(JSON.stringify({sampleId:randomUUID()}),source.id);
        sourceIds.push(source.id);
      }
      const sourceRows = await Promise.all(sourceIds.map(id => r.getTrainingLog(id)));
      const linkedLog = parseNewTrainingLog({ ...log, sessionDetails: { ...log.sessionDetails, plan:null, workoutLogIds:sourceIds } });
      const linkedTemporary = await createTrainingLog(linkedLog);
      assert.deepEqual(await r.getTrainingPlan(),plan,'a temporary group does not advance the plan');
      const linkedRequest = {expectedVersion:plan.version,dayId:plan.currentDayId,requestKey:randomUUID(),log:linkedLog};
      const linkedCompletion = await r.completeTrainingPlan(linkedRequest);
      plan = linkedCompletion.plan;
      assert.deepEqual(await Promise.all(sourceIds.map(id => r.getTrainingLog(id))),sourceRows);
      assert.deepEqual(linkedCompletion.log.sessionDetails.workoutLogIds,sourceIds);
      assert.equal((await r.completeTrainingPlan(linkedRequest)).log.id,linkedCompletion.log.id);
      await assert.rejects(r.completeTrainingPlan({...linkedRequest,expectedVersion:plan.version,dayId:plan.currentDayId,requestKey:randomUUID()}),/已用于/);
      const resources = emptyBackupResources();
      for (const table of BACKUP_TABLES) resources[table] = db.prepare('SELECT * FROM "' + table + '"').all().map(row => sanitizeExportRow(table,row));
      const backupPath = process.env.EVAORBIT_SQLITE_PATH + '.backup.json';
      writeFileSync(backupPath,JSON.stringify({ backup_version: BACKUP_VERSION, exported_at: new Date().toISOString(), schema: { supabase_migration: BACKUP_SCHEMA_VERSION }, resources }));
      const restored = spawnSync(process.execPath,['scripts/restore-backup.mjs',backupPath,'--replace'],{ encoding: 'utf8', env: process.env });
      assert.equal(restored.status,0,restored.stderr || restored.stdout);
      assert.deepEqual(await r.getTrainingPlan(),plan,'backup restore preserves the current plan, cursor and version');
      assert.deepEqual((await r.getTrainingLog(ordinary.id)).sessionDetails,storedDetails,'backup restore preserves actual sets and video completion');
      assert.deepEqual((await r.getTrainingLog(linkedTemporary.id)).sessionDetails.workoutLogIds,sourceIds,'backup restore preserves linked source identities');
      assert.deepEqual(await Promise.all(sourceIds.map(id => r.getTrainingLog(id))),sourceRows);
      assert.deepEqual(await r.listTrainingSuggestionExclusions(), [{ kind: "exercise", value: "划船" }]);
      await r.setTrainingSuggestionExcluded({ kind: "exercise", value: "划船" }, false);
      assert.deepEqual(await r.listTrainingSuggestionExclusions(), []);
      db.close();
      console.log("PASS completion, rollback, full loop, retry, stale device, reorder, current deletion, empty plan, independent logs");
    `;
    const loader = pathToFileURL(path.join(process.cwd(), "scripts/typescript-test-loader.mjs")).href;
    const result = spawnSync(process.execPath, ["--conditions=react-server", "--experimental-loader", loader, "--input-type=module", "--eval", program], { encoding: "utf8", timeout: 30000, env: { ...process.env, NODE_ENV: "development", EVAORBIT_DATA_BACKEND: "sqlite", EVAORBIT_SQLITE_PATH: path.join(directory, "training.db"), VERCEL: "" } });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  } finally { fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});
