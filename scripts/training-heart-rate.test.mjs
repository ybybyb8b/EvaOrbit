
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const source = file => readFileSync(new URL("../ios/EvaOrbitHost/Sources/"+file,import.meta.url),"utf8");

test("workout heart rate is available only through the gated local bridge", () => {
  const bridge=source("NativeBridge.swift");
  const online=bridge.slice(bridge.indexOf("static let supportedMethods"),bridge.indexOf("static let bootstrapScript"));
  assert.doesNotMatch(online,/workoutHeartRate/);
  const read=bridge.slice(bridge.indexOf("if target == Self.workoutHeartRateMethod"),bridge.indexOf('case "native.api"'));
  assert.match(read,/Set\(arguments.keys\) == \["trainingId"\]/);
  assert.match(read,/beginNativeOperation\(accountId: account\)/);
  assert.match(read,/defer \{ controller.endNativeOperation\(\) \}/);
  assert.match(read,/businessRequest\(accountId: account, path: "\/api\/health\/training\/\\\(trainingId\)", method: "GET"/);
  assert.match(read,/source\["sampleId"\]/);
  assert.equal((read.match(/requireAIAccount\(account, generation: generation\)/g)||[]).length,2);
});

test("the single-workout reader does not add a sync or write path", () => {
  const reader=source("WorkoutHeartRateReader.swift");
  assert.match(reader,/requestAuthorization\(toShare: \[\], read: \[heartRate\]\)/);
  assert.match(reader,/predicateForObjects\(from: workout\)/);
  assert.match(reader,/HKQuantitySeriesSampleQuery/);
  assert.match(reader,/#if compiler\(>=6\.4\)/);
  assert.match(reader,/#available\(iOS 27\.0, \*\)/);
  assert.doesNotMatch(reader,/HKObserverQuery|HKAnchoredObjectQuery|URLSession|UserDefaults|\.save\(/);
});
