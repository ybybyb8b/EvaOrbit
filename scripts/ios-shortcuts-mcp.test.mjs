import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { pathToFileURL } from "node:url";

test("Shortcuts use existing scoped MCP creates for inbox, echo and task", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "evaorbit-shortcuts-"));
  const loader = pathToFileURL(path.join(process.cwd(), "scripts/typescript-test-loader.mjs")).href;
  const program = String.raw`
    import assert from "node:assert/strict";
    import {mcpHandler} from "./scripts/mcp-business-fixture.mjs";
    import {withFixtureRepository as withMcpRequestRepository} from "./scripts/mcp-business-fixture.mjs";
    import {shortcutMcpBody,shortcutMcpResult} from "./src/lib/ios-shortcuts-contract.ts";
    import {allowsAgentCall,buildAgentPermissions,parseAgentPolicy} from "./src/lib/mcp/agent-policy.ts";
    import {resourceRegistry} from "./src/lib/mcp/resource-registry.server.ts";
    import {readFileSync} from "node:fs";
    const permissions=buildAgentPermissions(resourceRegistry.resources());
    const examples=[...readFileSync("docs/IOS_SHORTCUTS_CAPTURE.md","utf8").matchAll(/^\{"request_id":.+$/gm)].map(m=>JSON.parse(m[0]));
    const envelopes=[...readFileSync("docs/IOS_SHORTCUTS_CAPTURE.md","utf8").matchAll(/^\{"jsonrpc":.+$/gm)].map(m=>JSON.parse(m[0]));
    assert.equal(examples.length,3);
    assert.deepEqual(examples.map(shortcutMcpBody),envelopes);
    try{
      for(const example of examples){
        const req=shortcutMcpBody(example);
        const {resource}=req.params.arguments;
        const policy=parseAgentPolicy({permissions:[resource+":create"]},permissions);
        assert(allowsAgentCall(policy,permissions,{resource,operation:"create"}));
        for(const operation of ["get","search","update","delete"])assert(!allowsAgentCall(policy,permissions,{resource,operation}));
        assert(!allowsAgentCall(policy,permissions,{resource:resource==="task"?"echo":"task",operation:"create"}));
        const response=await withMcpRequestRepository({userId:"local",accessToken:"isolated-test"},()=>mcpHandler.fetch(new Request("https://evaorbit.invalid/api/mcp",{
          method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json, text/event-stream","MCP-Protocol-Version":"2025-11-25"},body:JSON.stringify(req)
        })));
        const raw=await response.text();
        const reply=JSON.parse(response.headers.get("content-type")?.includes("text/event-stream")?raw.split("\n").find(line=>line.startsWith("data:"))?.slice(5):raw);
        assert.equal(shortcutMcpResult(response.status,reply,req),"created",resource);
        assert.equal(shortcutMcpResult(200,{...reply,id:"other"},req),"unconfirmed");
        assert.equal(shortcutMcpResult(401,reply,req),"authorization_required");
        assert.equal(shortcutMcpResult(200,{...reply,result:{isError:true}},req),"unconfirmed");
        assert.equal(shortcutMcpResult(200,{...reply,result:{structuredContent:{resource,request_id:req.id,replayed:true}}},req),"duplicate");
      }
    } finally {await mcpHandler.close();}
  `;
  try {
    const result = spawnSync(process.execPath, ["--conditions=react-server", "--experimental-loader", loader, "--input-type=module", "--eval", program], { cwd: process.cwd(), encoding: "utf8", timeout: 30000, env: { ...process.env, NODE_ENV: "development", EVAORBIT_DATA_BACKEND: "sqlite", EVAORBIT_SQLITE_PATH: path.join(directory, "food.db"), VERCEL: "" } });
    assert.equal(result.status, 0, result.stderr || result.stdout);
  } finally { fs.rmSync(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 }); }
});
