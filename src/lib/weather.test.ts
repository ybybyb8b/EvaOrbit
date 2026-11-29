import assert from "node:assert/strict";
import { test } from "node:test";
import { caiyunPosition, weatherDay, weatherLabel, weatherPositionSchema, dailyWeatherSchema } from "./weather.ts";
import { allowsBusinessRequest } from "./business-request-policy.ts";

test("weather converts GPS coordinates for mainland and preserves other regions",()=>{
  const beijing=caiyunPosition({latitude:39.9,longitude:116.4});
  assert.ok(Math.abs(beijing.latitude-39.9014035)<.000001);
  assert.ok(Math.abs(beijing.longitude-116.4062428)<.000001);
  for(const position of [{latitude:22.3,longitude:114.17},{latitude:25.03,longitude:121.56},{latitude:22.19,longitude:113.54},{latitude:51.5,longitude:-.12}])assert.deepEqual(caiyunPosition(position),position);
});
test("weather request boundary rejects invalid coordinates and excess access",()=>{
  for(const latitude of [NaN,Infinity,91,-91])assert.equal(weatherPositionSchema.safeParse({latitude,longitude:116}).success,false);
  assert.equal(dailyWeatherSchema.safeParse({status:"ok",temperature:[]}).success,false);
  for(const kind of ["today","forecast"]){assert.equal(allowsBusinessRequest(`/api/weather/${kind}?latitude=39&longitude=116`,"GET"),true);assert.equal(allowsBusinessRequest(`/api/weather/${kind}`,"POST"),false);}
  assert.equal(allowsBusinessRequest("/api/weather/other","GET"),false);
});
test("weather date follows device local day and labels have a safe fallback",()=>{
  assert.equal(weatherDay(new Date(2026,10,29,0,1)),"2026-11-29");
  assert.equal(weatherLabel("CLEAR_DAY",false),"晴");
  assert.equal(weatherLabel("unknown",true),"Weather");
});
