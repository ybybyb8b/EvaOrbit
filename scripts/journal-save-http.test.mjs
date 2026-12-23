import assert from "node:assert/strict";
import {mkdir,mkdtemp,rm} from "node:fs/promises";
import path from "node:path";
import test from "node:test";
import {createRequire} from "node:module";
import {journalAuxiliaryRequest} from "../src/lib/business-request-policy.ts";

const require=createRequire(import.meta.url);
const {build}=createRequire(require.resolve("vite/package.json"))("esbuild");
const asset="r2-day:"+"a".repeat(64)+".jpg";
const owner="00000000-0000-4000-8000-000000000001";
const draft={date:"2026-12-23",time:"11:38",title:"",blocks:[{kind:"text",markdown:"Synthetic journal"}]};
const photoDraft={...draft,blocks:[...draft.blocks,{kind:"photo",photo:{image:asset,asset,taken:null}}]};
const source="https://i.scdn.co/image/synthetic";
const soundtrack={kind:"music",url:"https://open.spotify.com/track/test",title:"Synthetic song",artist:"Demo",artwork:source};
const fixtureModules={
  "@/lib/repositories": `export async function getRepository(){return globalThis.journalFixture.repo}`,
  "@/lib/config":'export const usesSupabase=()=>true;export const isAllowedAccountEmail=()=>true;',
  "@/lib/r2-store":'export const configuredR2Store=()=>true;',
  "@/lib/supabase/server":'export async function createSupabaseServerClient(){return {auth:{getClaims:globalThis.journalFixture.getClaims}}}',
  "@/lib/journal-music":'export async function lookupJournalMusic(){throw Error("Unexpected metadata re-fetch")}',
  "@/lib/journal-artwork":'export async function journalArtwork(...args){return globalThis.journalFixture.artwork(...args)}',
  "@/lib/day-r2-assets": `export {parseDayAsset} from ${JSON.stringify(path.resolve("src/lib/day-r2-ref.ts"))};
    export const validateDayAsset=(...args)=>globalThis.journalFixture.validate(...args);
    export const readDayPreview=(...args)=>globalThis.journalFixture.preview(...args);
    export const readRestoredDayPreview=()=>{throw Error("Unexpected restored photo")};
    export const readRestoredDayOriginal=readRestoredDayPreview;
    export const signDayOriginal=(account,id)=>{globalThis.journalFixture.calls.push(["sign",account,id]);return "https://example.test/authorized-photo"};
    export const startDayUpload=readRestoredDayPreview;
    export const uploadDayPart=readRestoredDayPreview;
    export const finishDayUpload=readRestoredDayPreview;`,
};

test("Journal commits separately from photo previews and cached music artwork",async()=>{
 await mkdir("tmp",{recursive:true});
 const directory=await mkdtemp(path.resolve("tmp/journal-http-fixture-"));
 const artifact=path.join(directory,"route.cjs");
 try{
   await build({entryPoints:["src/app/api/journal/route.ts"],outfile:artifact,bundle:true,platform:"node",format:"cjs",packages:"external",alias:{"@":path.resolve("src")},plugins:[{
    name:"synthetic-journal-boundaries",
    setup(build){
     build.onResolve({filter:/^@\/lib\//},args=>Object.hasOwn(fixtureModules,args.path)?{path:args.path,namespace:"fixture"}:null);
     build.onLoad({filter:/.*/,namespace:"fixture"},args=>({contents:fixtureModules[args.path],resolveDir:process.cwd()}));
    },
   }]});
   const {NextRequest}=require("next/server"),{GET,POST,PATCH}=require(artifact);
   const request=(method,query="",body)=>new NextRequest("http://127.0.0.1/api/journal"+query,{method,headers:{"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
   const calls=[];let last=null,rejectClaim=false,failedValidation=false,failThumbnail=true,failArtwork=true;
   globalThis.journalFixture={
    calls,
    repo:{
      async saveJournalDocument(id,draft){calls.push(["save",id]);last={id:id??1,createdAt:"2026-12-23T00:00:00Z",updatedAt:"2026-12-23T00:00:00Z",...draft};return last;},
      async listJournalDocuments(){return last?[last]:[];},
    },
    async getClaims(){calls.push(["claim"]);assert(!rejectClaim,"text and music saves must not depend on photo consent lookups");return{data:{claims:{sub:owner,email:"synthetic@example.test"}}};},
    async validate(account,value,taken){calls.push(["validate",account,value]);if(failedValidation)throw Error("synthetic missing original");return{image:value,taken};},
    async preview(account,photo){calls.push(["thumbnail",account,photo.image]);if(failThumbnail)throw Error("synthetic R2 GET unavailable");return{...photo,asset:photo.image,image:"data:image/jpeg;base64,AAAA"};},
    async artwork(account,value){calls.push(["artwork",account,value]);if(failArtwork)throw Error("synthetic public CDN unavailable");return "data:image/jpeg;base64,BBBB";},
   };
   rejectClaim=true;
   const oversized=await POST(request("POST","",{...draft,blocks:[{kind:"text",markdown:"x".repeat(4_000_001)}]}));
   assert.equal(oversized.status,413);
   assert.deepEqual(calls.splice(0),[]);
   const text=await POST(request("POST","",draft));
   assert.equal(text.status,201);
   assert.deepEqual(calls.splice(0),[["save",null]]);
   const music=await PATCH(request("PATCH","?id=1",{...draft,blocks:[soundtrack]}));
   assert.equal(music.status,200);
   assert.deepEqual((await music.json()).blocks,[soundtrack]);
   assert.deepEqual(calls.splice(0),[["save",1]]);
   const readMusic=await GET(request("GET","?id=1"));
   assert.equal(readMusic.status,200);
   assert.deepEqual(calls.splice(0),[]);
   rejectClaim=false;
   const missingArtwork=await POST(request("POST","?music=1",{action:"artwork",url:source}));
   assert.deepEqual(await missingArtwork.json(),{image:null});
   failArtwork=false;
   const artwork=await POST(request("POST","?music=1",{action:"artwork",url:source}));
   assert.deepEqual(await artwork.json(),{image:"data:image/jpeg;base64,BBBB"});
   assert.deepEqual(calls.splice(0),[["claim"],["artwork",owner,source],["claim"],["artwork",owner,source]]);
   const created=await POST(request("POST","",photoDraft));
   assert.equal(created.status,201);
   assert.deepEqual(calls.splice(0),[["claim"],["validate",owner,asset],["save",null]]);
   assert.equal((await created.json()).blocks[1].photo.asset,asset);
   const read=await GET(request("GET","?id=1"));
   assert.equal(read.status,200);
   assert.equal((await read.json()).blocks[1].photo.asset,asset);
   const list=await GET(request("GET"));
   assert.equal(list.status,200);
   assert.equal((await list.json()).items[0].blocks[1].photo.asset,asset);
   const view=await POST(request("POST","?photo=1",{action:"view",id:1,index:1}));
   assert.equal((await view.json()).url,"https://example.test/authorized-photo");
   calls.length=0;
   failedValidation=true;
   const assetChanged={...photoDraft,blocks:[draft.blocks[0],{kind:"photo",photo:{image:"r2-day:"+"b".repeat(64)+".jpg",taken:null}}]};
   const missing=await PATCH(request("PATCH","?id=1",assetChanged));
   assert.equal(missing.status,503);
   assert(!calls.some(operation=>operation[0]==="save"));
   calls.length=0;
   const textEdit=await PATCH(request("PATCH","?id=1",{...photoDraft,title:"Text edit only"}));
   assert.equal(textEdit.status,200);
   assert.equal((await textEdit.json()).title,"Text edit only");
   assert.deepEqual(calls.splice(0),[["save",1]]);
   failedValidation=false;
   failThumbnail=false;
   const edit=await PATCH(request("PATCH","?id=1",photoDraft));
   assert.equal(edit.status,200);
   assert.equal((await edit.json()).blocks[1].photo.image,asset);
   assert.deepEqual(calls.slice(-1),[["save",1]]);
   const loaded=await GET(request("GET","?id=1"));
   assert.equal((await loaded.json()).blocks[1].photo.image,"data:image/jpeg;base64,AAAA");
 }finally{delete globalThis.journalFixture;await rm(directory,{recursive:true,force:true});}
});

test("Journal helper POSTs do not invalidate cached documents; mutations still do",()=>{
 for(const path of ["/api/journal?photo=1","/api/journal?music=1","/api/journal?kind=ignored&%70hoto=1"])assert(journalAuxiliaryRequest(path,"POST"));
 for(const [path,method] of [["/api/journal","POST"],["/api/journal?id=1","PATCH"],["/api/journal?id=1","DELETE"],["/api/journal?notes=photo","POST"],["/api/journal?music=1","GET"]])assert(!journalAuxiliaryRequest(path,method));
});
