import test from "node:test";
import assert from "node:assert/strict";
import {lookupJournalMusic,musicPageHead,spotifyTitle} from "./journal-music.ts";
const apple="https://music.apple.com/cn/album/example/100?i=101";
const spotify="https://open.spotify.com/track/1FlnctM6i0HRoWoYp69JD3";
test("Apple song share ID wins over album and mismatched lookup results",async()=>{
 const card=await lookupJournalMusic(apple,async url=>url.includes("itunes.apple.com")?JSON.stringify({results:[{trackId:100,trackName:"Wrong"},{trackId:101,trackName:"Song",artistName:"Artist",artworkUrl100:"https://is1-ssl.mzstatic.com/image/a.jpg"}]}):"");
 assert.equal(card.title,"Song");assert.equal(card.artist,"Artist");assert.ok(card.artwork);
});
test("Spotify artist from official embed title, cover from oEmbed",async()=>{
 const card=await lookupJournalMusic(spotify,async url=>url.includes("/oembed?")?JSON.stringify({title:"A - Song",thumbnail_url:"https://i.scdn.co/image/a"}):"<head><title>A - Song - Artist | Spotify</title></head>");
 assert.equal(card.title,"A - Song");assert.equal(card.artist,"Artist");assert.ok(card.artwork);
});
test("fallback ignores generic Apple web player and rejects missing metadata",async()=>{
 await assert.rejects(lookupJournalMusic(apple,async url=>url.includes("itunes.apple.com")?'{"results":[]}':'<head><title>Apple Music - Web Player</title><meta property="og:title" content="Apple Music 网页播放器"></head>'),/unavailable/);
 await assert.rejects(lookupJournalMusic(spotify,async()=>""),/unavailable/);
});
test("public metadata entities and musicians survive without opening embedded credentials",()=>{
 const h=musicPageHead('<head><title>A &amp; B</title><meta name="music:musician_description" content="Artist &amp; Artist"><meta property="og:image" content="https://i.scdn.co/image/a"></head><body>not read</body>');
 assert.equal(h.title,"A & B");assert.equal(h.artist,"Artist & Artist");assert.equal(spotifyTitle("A - Song","A - Song - Artist | Spotify").artist,"Artist");
});
test("Spotify shared link with tracking parameters uses canonical lookup, preserves original link and accepts FA CDN",async()=>{
 const link="https://open.spotify.com/track/49pMUNKm1YhRRHn7uPVuHw?si=example&utm_source=copy-link";
 const image="https://image-cdn-fa.spotifycdn.com/image/ab67616d00001e02b371250629349773a7b123d6";
 const card=await lookupJournalMusic(link,async url=>{
  if(url.includes("/oembed?")){assert.equal(new URL(url).searchParams.get("url"),"https://open.spotify.com/track/49pMUNKm1YhRRHn7uPVuHw");return JSON.stringify({title:"Merry Christmas Mr. Lawrence - FYI - Remastered 2026",thumbnail_url:image});}
  return '<head><title>Merry Christmas Mr. Lawrence - FYI - Remastered 2026 - Utada | Spotify</title></head>';
 });
 assert.equal(card.url,link);assert.equal(card.artwork,image);assert.equal(card.artist,"Utada");
});
test("Spotify skips unsupported metadata cover and falls back to official embed or page",async()=>{
 const fallback="https://i.scdn.co/image/official";
 const card=await lookupJournalMusic(spotify,async url=>url.includes("/oembed?")?JSON.stringify({title:"Song",thumbnail_url:"https://image-cdn-fa.spotifycdn.com.evil.invalid/image/a"}):'<head><title>Song - Artist | Spotify</title><meta property="og:image" content="'+fallback+'"></head>');
 assert.equal(card.artwork,fallback);
 const unavailable=await lookupJournalMusic(spotify,async url=>url.includes("/oembed?")?JSON.stringify({title:"Song",thumbnail_url:"https://image-cdn-fa.spotifycdn.com/sign-in"}):'<head><title>Song - Artist | Spotify</title></head>');
 assert.equal(unavailable.artwork,undefined);
});
