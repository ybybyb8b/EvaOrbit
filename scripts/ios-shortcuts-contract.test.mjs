import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { evaluateShortcutRequest } from "../src/lib/ios-shortcuts-contract.ts";

// Nothing listens on a port. Only synthetic grants and an isolated in-memory database.
const origin = "https://evaorbit.invalid/api/shortcuts/capture";
const credential = randomUUID();
const id = randomUUID();
const data = {
  inbox: {content:"Fixture capture"},
  memo: {title:"Fixture memo", content:"Line one\nLine two"},
  task: {title:"Fixture task", notes:"Fixture notes", due_date:"2028-02-29", due_time:"09:30"},
};
const body = (resource="inbox", input=data[resource]) => ({request_id:id,resource,data:input});
function request(value, headers={}, url=origin) {
  return new Request(url, {method:"POST", headers:{authorization:"Bearer "+credential,"content-type":"application/json",...headers},
    body:typeof value==="string"?value:JSON.stringify(value)});
}
async function check(req, bindings, status, code) {
  const response=await evaluateShortcutRequest(req,bindings);
  assert.equal(response.status,status);
  assert.equal(response.headers.get("cache-control"),"no-store");
  assert.deepEqual(await response.json(),{ok:status<300,code});
}

function fixture(t, resource="inbox") {
  const db=new DatabaseSync(":memory:");
  t.after(()=>db.close());
  db.exec("CREATE TABLE receipts(account TEXT, nonce TEXT, digest TEXT, PRIMARY KEY(account,nonce)); CREATE TABLE captures(account TEXT, payload TEXT)");
  const grant={accountId:"fixture-one",audience:"ios-shortcuts",action:"create",resource};
  let queue=Promise.resolve();
  const bindings={
    verify:async token=>token===credential?{...grant}:null,
    transaction(account,nonce,run) {
      const op=queue.then(async()=>{
        db.exec("BEGIN IMMEDIATE");
        try {
          const previousDigest=db.prepare("SELECT digest FROM receipts WHERE account=? AND nonce=?").get(account,nonce)?.digest??null;
          const status=await run({previousDigest,async createWithReceipt(capture,digest){
            db.prepare("INSERT INTO captures VALUES(?,?)").run(account,JSON.stringify(capture));
            if(bindings.fail)throw new Error("fixture-sensitive-"+credential);
            db.prepare("INSERT INTO receipts VALUES(?,?,?)").run(account,nonce,digest);
          }});
          db.exec("COMMIT");
          return status;
        }catch(error){db.exec("ROLLBACK");throw error;}
      });
      queue=op.catch(()=>{});
      return op;
    },
  };
  const rows=()=>db.prepare("SELECT * FROM captures").all().map(r=>JSON.parse(r.payload));
  return {grant,bindings,rows};
}

test("documented Shortcuts dictionaries pass the contract and replay without writes",async t=>{
  const md=readFileSync(new URL("../docs/IOS_SHORTCUTS_CAPTURE.md",import.meta.url),"utf8");
  const examples=[...md.matchAll(/```json\r?\n(\{"request_id":[^\n]+)\r?\n```/g)].map(match=>JSON.parse(match[1]));
  assert.deepEqual(examples.map(item=>item.resource),["inbox","memo","task"]);
  const {bindings,grant,rows}=fixture(t);
  for(const example of examples){
    grant.resource=example.resource;
    await check(request(example),bindings,201,"created");
    await check(request(example),bindings,200,"duplicate");
  }
  assert.equal(rows().length,3);
});

test("capture is disabled by default and rejects unrelated identities",async t=>{
  const {bindings,grant,rows}=fixture(t);
  await check(request(body()),undefined,503,"not_configured");
  for(const authorization of ["","Basic fixture","Bearer "+randomUUID()])await check(request(body(),{authorization}),bindings,401,"unauthorized");
  await check(request(body("memo")),bindings,403,"forbidden");
  grant.audience="mcp";
  await check(request(body()),bindings,401,"unauthorized");
  grant.audience="ios-shortcuts";grant.action="read";
  await check(request(body()),bindings,401,"unauthorized");
  assert.equal(rows().length,0);
});

test("strict transport, body limit, invalid dates and forbidden fields never reach a write",async t=>{
  const {bindings,rows}=fixture(t,"task");
  await check(new Request(origin),bindings,405,"method_not_allowed");
  await check(request(body(),{},origin+"?token=synthetic"),bindings,400,"invalid_request");
  await check(request(body(),{},origin.replace("https:","http:")),bindings,400,"invalid_request");
  await check(request(body(),{cookie:"test=fixture"}),bindings,400,"invalid_request");
  await check(request(body(),{"content-type":"text/plain"}),bindings,415,"unsupported_media_type");
  await check(request(body("inbox",{content:"测".repeat(6000)})),bindings,413,"too_large");
  for(const invalid of ["{","null",[],{...body(),user_id:"other"},{...body(),request_id:"bad"},body("tracker",{}),body("reminder",{}),
    body("inbox",{content:" ",source:"admin"}),body("memo",{title:"title"}),body("memo",{...data.memo,status:"archived"}),
    body("task",{title:"a".repeat(161)}),body("task",{title:"t",due_time:"09:30"}),body("task",{...data.task,due_date:"2026-02-29"}),
    body("task",{...data.task,due_time:"24:00"}),body("task",{...data.task,reminderMode:"at_due"}),body("task",{title:12})]){
    await check(request(invalid),bindings,400,"invalid_input");
  }
  assert.equal(rows().length,0);
});

test("approved captures use business parsers without allowing additional actions",async t=>{
  const {bindings,grant,rows}=fixture(t);
  for(const resource of ["inbox","memo","task"]){
    grant.resource=resource;
    await check(request({...body(resource),request_id:randomUUID()}),bindings,201,"created");
  }
  const [inbox,memo,task]=rows();
  assert.deepEqual(inbox.input,{content:data.inbox.content,source:"ios_shortcuts"});
  assert.equal(memo.input.content,data.memo.content);
  assert.equal(memo.input.status,"active");
  assert.equal(task.input.reminderMode,"none");
  assert.equal(task.input.dueTime,"09:30");
  assert.equal(task.input.dueDate,"2028-02-29");
});

test("concurrent replay is account-scoped, content changes conflict, errors roll back without echo",async t=>{
  const {bindings,grant,rows}=fixture(t);
  bindings.fail=true;
  await check(request(body()),bindings,503,"unavailable");
  assert.equal(rows().length,0);
  bindings.fail=false;
  const statuses=await Promise.all(Array.from({length:6},async()=> (await evaluateShortcutRequest(request(body()),bindings)).status));
  assert.deepEqual(statuses.sort(),[200,200,200,200,200,201]);
  await check(request(body()),bindings,200,"duplicate");
  await check(request(body("inbox",{content:"different"})),bindings,409,"request_id_conflict");
  grant.resource="task";
  await check(request(body("task")),bindings,409,"request_id_conflict");
  grant.accountId="fixture-two";
  await check(request(body("task")),bindings,201,"created");
  assert.equal(rows().length,2);
  bindings.verify=async()=>{throw new Error("synthetic sensitive exception");};
  await check(request(body()),bindings,503,"unavailable");
});
