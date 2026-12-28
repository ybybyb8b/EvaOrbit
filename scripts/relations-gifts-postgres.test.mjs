import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

test("Postgres preserves pre-migration items and enforces the subtotal of itemized gifts", async () => {
  const db = new PGlite();
  const account = "00000000-0000-4000-8000-000000000001";
  const migrate = name => db.exec(readFileSync(new URL(`../supabase/migrations/${name}.sql`, import.meta.url), "utf8"));
  const save = (id, body) => db.query("select save_relation_event($1, $2::jsonb) as id", [id, JSON.stringify(body)]);
  try {
    await db.exec(`create role authenticated; create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end; $$;`);
    await migrate("202608300001_relations");
    await db.exec(`select set_config('test.uid','${account}',false); set role authenticated;
      insert into relation_people(name) values('Friend'),('Another friend');`);
    const parties = [
      { key: "self", partyType: "self", personId: null, shareAmountMinor: null, paidAmountMinor: null },
      { key: "other", partyType: "person", personId: 1, shareAmountMinor: null, paidAmountMinor: null },
    ];
    const base = { eventType: "gift", title: "Occasion", occurredAt: "2026-11-20T04:00:00Z", occurredHasExplicitTime: false,
      currency: "CNY", totalAmountMinor: null, isInPerson: null, parties, items: [], flows: [] };
    const pricedFlow = { fromKey: "other", toKey: "self", flowType: "gift", amountMinor: 12000 };
    const oldGift = (await save(null,{ ...base, flows: [pricedFlow] })).rows[0].id;
    const oldExpense = (await save(null, { ...base,eventType:"expense",totalAmountMinor:500,
      parties: parties.map((party,index)=>({...party,shareAmountMinor:index?0:500,paidAmountMinor:index?0:500})),
      items:[{label:"Original",amountMinor:500,sortOrder:0}] })).rows[0].id;
    await db.exec("reset role");
    await migrate("202611200001_relation_gift_items");
    await migrate("202611200001_relation_gift_items");
    await db.exec("set role authenticated");
    assert.equal((await db.query("select gift_direction from relation_events where id=$1",[oldGift])).rows[0].gift_direction,null);
    assert.equal(Number((await db.query("select amount_minor from relation_event_items where event_id=$1",[oldExpense])).rows[0].amount_minor),500);
    const items = [{ label: "Book", amountMinor: 12000, sortOrder: 0 }, { label: "Tea", amountMinor: null, sortOrder: 1 }];
    const gift = { ...base, giftDirection: "in", items, flows: [pricedFlow] };
    const id = (await save(null,gift)).rows[0].id;
    assert.deepEqual((await db.query("select amount_minor from relation_event_items where event_id=$1 order by sort_order",[id])).rows.map(row=>row.amount_minor==null?null:Number(row.amount_minor)),[12000,null]);
    await assert.rejects(save(id,{...gift,giftDirection:"out"}), /Gift flow must match/);
    await assert.rejects(save(id,{...gift,flows:[]}), /Gift flow must match/);
    await assert.rejects(save(id,{...base,flows:[pricedFlow]}), /requires itemized gift input/);
    await save(id,{...gift,items:[items[1]],flows:[]});
    assert.equal((await db.query("select gift_direction from relation_events where id=$1",[id])).rows[0].gift_direction,"in");
    assert.equal((await db.query("select * from relation_event_flows where event_id=$1",[id])).rows.length,0);
    const twoPeople = [...parties,{...parties[1],key:"another",personId:2}];
    const sentFlow = {...pricedFlow,fromKey:"self",toKey:"other"};
    const sent = {...gift,giftDirection:"out",parties:twoPeople,flows:[sentFlow,{...sentFlow,toKey:"another"}]};
    const group = (await save(null,sent)).rows[0].id;
    assert.equal((await db.query("select count(*) as count from relation_event_items where event_id=$1",[group])).rows[0].count,2);
    assert.deepEqual((await db.query("select amount_minor from relation_event_flows where event_id=$1 order by id",[group])).rows.map(row=>Number(row.amount_minor)),[12000,12000]);
    await assert.rejects(save(group,{...sent,flows:[sentFlow,sentFlow]}), /Gift flow must match/);
    await assert.rejects(save(group,{...sent,giftDirection:"in"}), /needs one sender/);
  } finally {
    await db.close();
  }
});

test('Postgres delivery linking is atomic, scoped and preserves purchase and legacy dates', async () => {
  const db = new PGlite();
  const account = '00000000-0000-4000-8000-000000000001';
  const migrate = name => db.exec(readFileSync(new URL('../supabase/migrations/'+name+'.sql', import.meta.url), 'utf8'));
  const save = (id, body) => db.query('select save_relation_event($1, $2::jsonb) as id', [id,JSON.stringify(body)]).then(result=>result.rows[0].id);
  const record = id => db.query('select gift_purchased_on::text as bought,gift_sent_on::text as sent,gift_meeting_id as meeting from relation_events where id=$1',[id]).then(result=>result.rows[0]);
  try {
    await db.exec(`create role authenticated; create schema auth; grant usage on schema auth to authenticated;
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
      create function public.set_updated_at() returns trigger language plpgsql as $$ begin new.updated_at=now(); return new; end; $$;
      create table important_dates (id bigint primary key,user_id uuid not null);`);
    await migrate('202608300001_relations');
    await migrate('202611200001_relation_gift_items');
    await migrate('202612170002_relation_gift_progress');
    await migrate('202612170002_relation_gift_progress');
    await migrate('202612260001_relation_courtesies');
    await migrate('202612260001_relation_courtesies');
    await db.exec(`select set_config('test.uid','${account}',false); set role authenticated; insert into relation_people(id,name) values(1,'Dani'),(2,'Ruby'),(3,'Other');`);
    const self={key:'self',partyType:'self',personId:null,shareAmountMinor:null,paidAmountMinor:null};
    const member=(id)=>({...self,key:'p'+id,partyType:'person',personId:id});
    const dto={title:'Book',occurredAt:'2026-12-15T04:00:00Z',occurredHasExplicitTime:false,currency:'CNY',totalAmountMinor:null,isInPerson:null,
      parties:[self,member(1)],items:[{label:'Book',amountMinor:null,sortOrder:0}],flows:[],eventType:'gift',giftDirection:'out'};
    const legacy=await save(null,dto);
    const gift=await save(null,{...dto,giftTracked:true,giftPurchasedOn:'2026-12-15'});
    const otherGift=await save(null,{...dto,parties:[self,member(3)],giftTracked:true,giftPurchasedOn:'2026-12-15'});
    await assert.rejects(save(gift,{...dto,giftTracked:true,giftDayId:555,giftOccasionOn:'2026-12-15'}),/Days/);
    const meet={...dto,title:'Lunch',eventType:'interaction',giftDirection:null,occurredAt:'2026-12-18T00:30:00Z',
      isInPerson:true,parties:[self,member(1),member(2)],items:[],meetingOn:'2026-12-17',sentGiftIds:[gift]};
    await assert.rejects(save(null,{...meet,sentGiftIds:[gift,otherGift]}),/收礼人/);
    assert.equal((await record(gift)).sent,null);
    assert.equal((await db.query("select * from relation_events where title='Lunch'")).rows.length,0);
    const exchangeRows=[{personId:1,direction:'in',category:'meal',label:'Dinner',amountMinor:12000},
      {personId:2,direction:'out',category:'drink',label:'Coffee',amountMinor:null}];
    const exchange={...meet,sentGiftIds:[],courtesies:exchangeRows};
    const {rows:[{id:exchangeId}]}=await db.query('select save_relation_courtesies(null,$1::jsonb) as id',[JSON.stringify(exchange)]);
    const readExchange=async()=> (await db.query('select courtesies from relation_events where id=$1',[exchangeId])).rows[0].courtesies;
    assert.deepEqual(await readExchange(),exchangeRows);
    await assert.rejects(save(exchangeId,{...meet,sentGiftIds:[]}),/Update the app/);
    await assert.rejects(save(exchangeId,{...exchange,courtesies:[{...exchangeRows[0],personId:3}]}),/Invalid courtesy/);
    assert.deepEqual(await readExchange(),exchangeRows);
    await save(exchangeId,{...exchange,courtesies:[]});assert.equal(await readExchange(),null);
    await db.query("delete from relation_events where id=$1",[exchangeId]);
    const meeting=await save(null,meet);
    assert.deepEqual(await record(gift),{bought:'2026-12-15',sent:'2026-12-17',meeting});
    assert.equal((await record(legacy)).sent,null);
    await assert.rejects(save(null,meet),/已送出/);
    await assert.rejects(save(meeting,{...meet,parties:[self,member(2)]}),/收礼人/);
    await save(meeting,{...meet,sentGiftIds:[]});
    assert.deepEqual(await record(gift),{bought:'2026-12-15',sent:'2026-12-17',meeting:null});
    await assert.rejects(db.query('select save_relation_event_core($1,$2::jsonb)',[null,JSON.stringify(meet)]),/permission denied/);
  } finally { await db.close(); }
});
