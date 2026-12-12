import assert from "node:assert/strict";
import test from "node:test";
import { clearClientJsonCache, invalidateCachedJson, loadCachedJson } from "./client-json-cache.ts";

test("deduplicates in-flight JSON requests and invalidates cached data", async () => {
  clearClientJsonCache();
  const originalFetch = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = (async () => {
    requests += 1;
    return new Response(JSON.stringify({ requests }), { status: 200, headers: { "Content-Type": "application/json" } });
  }) as typeof fetch;
  try {
    const [first, second] = await Promise.all([
      loadCachedJson<{ requests: number }>("/resource"),
      loadCachedJson<{ requests: number }>("/resource"),
    ]);
    assert.deepEqual(first, { requests: 1 });
    assert.deepEqual(second, { requests: 1 });
    assert.equal(requests, 1);

    invalidateCachedJson("/resource");
    assert.deepEqual(await loadCachedJson("/resource"), { requests: 2 });
    assert.equal(requests, 2);
  } finally {
    globalThis.fetch = originalFetch;
    clearClientJsonCache();
  }
});

test("keeps replacement data when an invalidated request fails", async (t) => {
  t.after(clearClientJsonCache);
  const previousRequest = Promise.withResolvers<Response>();
  const fetchMock = t.mock.method(globalThis, "fetch", () => Promise.resolve(Response.json({ value: "replacement" })));
  fetchMock.mock.mockImplementationOnce(() => previousRequest.promise);

  const previous = loadCachedJson("/resource");
  invalidateCachedJson("/resource");
  const replacement = await loadCachedJson("/resource");
  assert.deepEqual(replacement, { value: "replacement" });

  previousRequest.resolve(new Response(null, { status: 500 }));
  await assert.rejects(previous, /Could not load/);
  assert.deepEqual(await loadCachedJson("/resource"), replacement);
  assert.equal(fetchMock.mock.callCount(), 2);
});

test("can retry a failed initial request", async (t) => {
  t.after(clearClientJsonCache);
  const fetchMock = t.mock.method(globalThis, "fetch", () => Promise.resolve(Response.json({ value: "retried" })));
  fetchMock.mock.mockImplementationOnce(() => Promise.resolve(new Response(null, { status: 500 })));

  await assert.rejects(loadCachedJson("/resource"), /Could not load/);
  assert.deepEqual(await loadCachedJson("/resource"), { value: "retried" });
  assert.equal(fetchMock.mock.callCount(), 2);
});
