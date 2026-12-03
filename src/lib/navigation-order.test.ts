import assert from "node:assert/strict";
import test from "node:test";
import { NAVIGATION_PATHS, normalizeNavigationOrder, reorderVisibleNavigation } from "./navigation-order.ts";

test("default order matches the old flattened navigation, including movable Inbox", () => {
  assert.deepEqual(normalizeNavigationOrder(null), [...NAVIGATION_PATHS]);
  assert.deepEqual(normalizeNavigationOrder(["/media", "/inbox", "/media", null, "https://invalid", "/future"]), ["/media", "/inbox", "/future", ...NAVIGATION_PATHS.filter(id => id !== "/media" && id !== "/inbox")]);
});
test("a restricted client reorders its entries without dropping hidden or future modules", () => {
  const original = normalizeNavigationOrder(["/future", "/", "/inbox", "/tasks", "/media"]);
  const result = reorderVisibleNavigation(original, ["/media", "/inbox", "/tasks"]);
  assert.deepEqual(result.slice(0,5), ["/future", "/", "/media", "/inbox", "/tasks"]);
  assert.equal(result.length, original.length);
  assert.deepEqual(normalizeNavigationOrder(result), result);
});
