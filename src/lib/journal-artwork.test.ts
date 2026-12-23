import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import {journalArtwork,publicJournalArtworkUrl} from "./journal-artwork.ts";

const spotify="https://i.scdn.co/image/synthetic-demo";
const apple="https://is1-ssl.mzstatic.com/image/thumb/demo/100x100bb.jpg";
const a="00000000-0000-4000-8000-000000000001",b="00000000-0000-4000-8000-000000000002";

test("music artwork only accepts known public image origins; blocked input does not fetch",async()=>{
 assert.equal(publicJournalArtworkUrl(apple),apple);
 assert.equal(publicJournalArtworkUrl(spotify),spotify);
 let requests=0;
 const transport:typeof fetch=async()=>{requests++;throw Error("unexpected");};
 for(const invalid of ["http://i.scdn.co/image/x","https://i.scdn.co.example.test/image/a","https://unsafe.scdn.co/image/a","https://i.scdn.co:8080/image/a","https://i.scdn.co/sign-in","data:image/svg+xml,no","https://is1-ssl.mzstatic.com@127.0.0.1/image/x"]){
  await assert.rejects(journalArtwork(a,invalid,{store:null,fetcher:transport}),/Invalid|not supported/);
 }
 assert.equal(requests,0);
});

test("private deterministic thumbnails deduplicate, survive subsequent reads, and retain account isolation",async()=>{
 const rgba=await sharp({create:{width:640,height:480,channels:3,background:"#6ab"}}).png().toBuffer();
 const objects=new Map<string,Buffer<ArrayBuffer>>(); let network=0,writes=0;
 const store={
  async read(key:string){const bytes=objects.get(key);return bytes?{bytes,mime:"image/jpeg"}:null;},
  async putVerified(key:string,bytes:Uint8Array,mime:string){assert.equal(mime,"image/jpeg");objects.set(key,Buffer.from(bytes));writes++;},
 };
 const fetcher:typeof fetch=async(url,init)=>{network++;assert.equal(url,spotify);assert.equal(init?.redirect,"error");assert(init?.signal);return new Response(new Uint8Array(rgba),{headers:{"Content-Type":"image/png"}});};
 const [first,second]=await Promise.all([journalArtwork(a,spotify,{store,fetcher}),journalArtwork(a,spotify,{store,fetcher})]);
 assert.equal(first,second);
 assert.match(first,/^data:image\/jpeg;base64,/);
 assert.equal(network,1);assert.equal(writes,1);
 const reloaded=await journalArtwork(a,spotify,{store,fetcher:async()=>{throw Error("Provider unavailable now")}});
 assert.equal(reloaded,first);
 const metadata=await sharp(Buffer.from(first.split(",")[1],"base64")).metadata();
 assert.equal(metadata.width,144);assert.equal(metadata.height,108);assert.equal(metadata.format,"jpeg");
 await journalArtwork(b,spotify,{store,fetcher});
 assert.equal(network,2);assert.equal(writes,2);
 const [keyA,keyB]=objects.keys();assert.match(keyA,new RegExp("^"+a+"/journal-artwork/[0-9a-f]{64}\\.jpg$"));
 assert.equal(keyA.slice(36),keyB.slice(36));assert.notEqual(keyA,keyB);
});

test("artwork decoding and body lengths are bounded, independent of the Journal save operation",async()=>{
 const rejected:ResponseInit[]=[{headers:{"Content-Type":"image/svg+xml"}},{headers:{"Content-Type":"image/jpeg","Content-Length":"4000000"}}];
 for(const init of rejected){
  await assert.rejects(journalArtwork(a,spotify,{store:null,fetcher:async()=>new Response("placeholder",init)}));
 }
 const bytes=await sharp({create:{width:2200,height:2200,channels:3,background:"#000"}}).png().toBuffer();
 await assert.rejects(journalArtwork(a,spotify,{store:null,fetcher:async()=>new Response(new Uint8Array(bytes),{headers:{"Content-Type":"image/png"}})}),/limit/);
});
