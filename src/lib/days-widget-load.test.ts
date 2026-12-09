import assert from "node:assert/strict";
import test from "node:test";
import { loadDaysWidget, DAYS_WIDGET_PATH } from "./days-widget-load.ts";

const never = () => new Promise<Response>(() => {});
test("Days widget serves a valid network list without reading the offline copy", async () => {
  const result = await loadDaysWidget(async (path, init) => {
    assert.equal(path,DAYS_WIDGET_PATH); assert.ok(init?.signal);
    return Response.json([]);
  },async () => { throw new Error("should not read the cache"); },30);
  assert.deepEqual(result,[]);
});
test("a hanging Native read falls back to cached Days and aborts the online signal", async () => {
  let signal: AbortSignal | null | undefined;
  const rows = [{id:17,title:"Preview"}];
  const result = await loadDaysWidget((_, init) => { signal = init?.signal; return never(); }, async () => Response.json(rows),10);
  assert.deepEqual(result,rows); assert.equal(signal?.aborted,true);
});
test("Days reports a retryable failure even when both sources stay pending", async () => {
  await assert.rejects(loadDaysWidget(never,() => never(),10), /too long/);
  await assert.rejects(loadDaysWidget(async () => Response.json({unexpected:true})), /Could not read/);
  await assert.rejects(loadDaysWidget(async () => new Response(null,{status:401}),async () => Response.json([])), /Could not load Days/);
});
