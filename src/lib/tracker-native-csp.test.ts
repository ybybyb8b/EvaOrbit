import assert from "node:assert/strict";
import test from "node:test";
import {trackerNativeCsp} from "./tracker-native-csp.ts";

test("only the configured valid R2 origin may load native originals; no other CSP scope changes",()=>{
 const origin="https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com";
 const base=trackerNativeCsp(),configured=trackerNativeCsp(origin+"/");
 assert.equal(configured.replace(" "+origin,""),base);
 assert.match(configured.split(";").find(line=>line.includes("img-src"))??"",new RegExp(origin.replaceAll(".","\\.")+"$"));
 assert.match(configured,/connect-src 'none'/);
 for(const invalid of [origin+"/bucket",origin+":443",origin+"/?host=abc",origin+"#x",origin+".invalid",origin.replace("https","http"),origin+'"; connect-src *',"https://*.r2.cloudflarestorage.com"]){
  assert.equal(trackerNativeCsp(invalid),base);
 }
});
