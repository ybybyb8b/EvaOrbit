import test from "node:test";
import assert from "node:assert/strict";
import {parseJournalDraft,journalFields,journalRow,journalMarkdown,buildJournalTimeline} from "./journal.ts";
import {collectDayAssetFiles} from "./day-r2-ref.ts";
const date="2026-12-20",asset="r2-day:"+"a".repeat(64)+".jpg";
test("titleless, mixed order and photo-only diary",()=>{
 const draft=parseJournalDraft({date,title:"",blocks:[{kind:"text",markdown:"**hello**"},{kind:"photo",photo:{image:asset,taken:null}},{kind:"music",url:"https://music.apple.com/us/album/test/123",title:"Song",artist:"Singer"},{kind:"text",markdown:"after"}]});
 assert.equal(draft.title,"");assert.deepEqual(draft.blocks.map(v=>v.kind),["text","photo","music","text"]);
 assert.equal(parseJournalDraft({date,blocks:[{kind:"photo",photo:{image:asset,taken:null}}]}).blocks.length,1);
 assert.equal(journalRow({...journalFields(draft),id:1,created_at:"a",updated_at:"b"}).blocks.length,4);
 assert.match(journalMarkdown(draft),/\*\*hello\*\*/);
 assert.equal(collectDayAssetFiles({daily_journal_entries:[journalFields(draft)]} as never).length,2);
 assert.throws(()=>parseJournalDraft({date,title:"",blocks:[{kind:"music",url:"https://fake.example",title:"No"}]}));
});
test("each covered day links to same journal, no invented time",()=>{
 const draft=parseJournalDraft({date,endDate:"2026-12-22",time:"19:43",title:"",blocks:[{kind:"text",markdown:"hello"}]});
 const events=buildJournalTimeline([{...draft,id:12,createdAt:"",updatedAt:""}],{from:"2026-12-19T16:00:00Z",to:"2026-12-22T16:00:00Z"});
 assert.deepEqual(events.map(v=>v.metadata.timelineDate),["2026-12-20","2026-12-21","2026-12-22"]);
 assert.deepEqual(events.map(v=>v.hasExplicitTime),[true,false,false]);assert.ok(events.every(v=>v.href==="/journal/12"));
});

import {MOOD_VALENCE,MOOD_ENERGY,moodPoint} from "./journal-mood.ts";
test("35 hidden mood grid points snap to independent axes",()=>{
 const points=new Set<string>();
 for(let col=0;col<7;col++)for(let row=0;row<5;row++){
  const p=moodPoint(col/6,(4-row)/4);assert.deepEqual(p,{column:col,row});points.add(JSON.stringify(p));
 }
 assert.equal(points.size,35);assert.equal(MOOD_VALENCE[3].score,0);assert.equal(MOOD_ENERGY[2].level,0);
 assert.deepEqual(moodPoint(-1,2),{column:0,row:0});assert.deepEqual(moodPoint(2,-1),{column:6,row:4});
});
test("mood data preserves Apple classification, labels, kind and independent energy",()=>{
 const manual={kind:"mood",label:"开心",associations:"朋友",score:2/3,valenceCode:"pleasant",energy:-1,moodKind:"momentaryEmotion",time:"16:50",labelCodes:["happy"],associationCodes:["friends"],source:"manual"};
 const apple={kind:"mood",label:"Calm",associations:"",score:0.27,valenceCode:"slightlyPleasant",moodKind:"dailyMood",labelCodes:["calm"],associationCodes:[],source:"apple_health"};
 const draft=parseJournalDraft({date,blocks:[manual,apple]});
 assert.deepEqual(journalRow({...journalFields(draft),id:1,created_at:"",updated_at:""}).blocks,draft.blocks);
 assert.equal((draft.blocks[0] as typeof manual).energy,-1);assert.equal((draft.blocks[1] as typeof apple).score,.27);
 assert.equal("energy" in draft.blocks[1],false);
 assert.throws(()=>parseJournalDraft({date,blocks:[{...manual,energy:3}]}));
 assert.throws(()=>parseJournalDraft({date,blocks:[{...manual,labelCodes:["imaginary"]}]}));
 assert.throws(()=>parseJournalDraft({date,blocks:[{...manual,moodKind:"dailyMood"}]}));
 assert.equal(parseJournalDraft({date,blocks:[{kind:"mood",label:"Old",associations:"",score:0}]}).blocks.length,1);
});

test("journal Stack summary keeps dates and can hide private text",async()=>{
 const {journalWidgetSummary}=await import("./journal.ts");
 const entry={id:7,date:"2026-12-22",endDate:null,time:null,title:"Today",blocks:[{kind:"text" as const,markdown:"**Nice** day [link](https://example.com)"}],createdAt:"",updatedAt:""};
 assert.equal(journalWidgetSummary(entry,true)?.excerpt,"Nice day link");
 assert.deepEqual(journalWidgetSummary(entry,false),{id:7,date:"2026-12-22",endDate:null,title:"",excerpt:"",kind:null});
 assert.equal(journalWidgetSummary(null,true),null);
});
test("Journal raw Markdown preserves authored newline sequences through storage and export",()=>{
 const markdown="\r\n第一行\r\n第二行 **粗体**\r\n\r\n\r\n下一段\n\n- item\n  next\n\n```txt\na\n\nb\n```\n\n";
 const draft=parseJournalDraft({date:"2026-12-23",blocks:[{kind:"text",markdown}]});
 const stored=journalFields(draft);
 assert.deepEqual(stored.journal_payload.blocks,[{kind:"text",markdown}]);
 assert.equal(stored.content,markdown);
 const restored=journalRow({...stored,id:1,created_at:"a",updated_at:"b",journal_payload:JSON.stringify(stored.journal_payload)});
 assert.deepEqual(restored.blocks,draft.blocks);
 assert(journalMarkdown(restored).endsWith(markdown));
});

test("Timeline projects a private, bounded plain-text summary without blocks or asset URLs",()=>{
 const make=(id:number,title:string,blocks:unknown[])=>({...parseJournalDraft({date:"2026-12-20",endDate:"2026-12-22",time:"20:10",title,blocks}),id,createdAt:"",updatedAt:""});
 const text=make(21,"",[{kind:"text",markdown:"# 回家 **以后** [散步](https://example.org/private)\n![photo](https://images.example.org/private)\n\n```\nPRIVATE-CODE\n```\n\nhttps://example.org/sensitive "}]);
 const photo=make(22,"",[{kind:"photo",photo:{image:asset,taken:null}},{kind:"photo",photo:{image:asset,taken:null}}]);
 const song=make(23,"",[{kind:"music",url:"https://open.spotify.com/track/test",title:"Synthetic song",artist:"Demo",artwork:"https://i.scdn.co/image/demo"}]);
 const titled=make(24,"有标题",[{kind:"text",markdown:"不投影这段正文"}]);
 const long=make(25,"",[{kind:"text",markdown:"散步".repeat(100)}]);
 const rows=buildJournalTimeline([text,photo,song,titled,long],{from:"2026-12-19T16:00:00Z",to:"2026-12-22T16:00:00Z"});
 assert.equal(rows[0].metadata.journalExcerpt,"回家 以后 散步");
 assert.equal(rows[1].metadata.journalExcerpt,rows[0].metadata.journalExcerpt);
 assert.deepEqual(rows.slice(0,3).map(event=>[event.metadata.timelineDate,event.hasExplicitTime,event.href]),[
  ["2026-12-20",true,"/journal/21"],["2026-12-21",false,"/journal/21"],["2026-12-22",false,"/journal/21"],
 ]);
 assert.equal(rows[3].metadata.journalPhotoCount,2);
 assert.equal(rows[6].metadata.journalMusicTitle,"Synthetic song");
 assert.equal(rows[9].title,"有标题");
 assert.equal(rows[9].metadata.journalExcerpt,undefined);
 assert.equal(Array.from(String(rows[12].metadata.journalExcerpt)).length,112);
 assert(!/PRIVATE-CODE|example\.org|r2-day:|scdn\.co|不投影这段正文/.test(JSON.stringify(rows)));
});
