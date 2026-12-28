import { dateOnly, parseNewInbox, parseNewMemo, parseNewTask, ValidationError } from "./validation.ts";

// Contract only. No Next route, credential issuer, service-role client or default writer.
type Capture =
  | { resource: "memo"; input: ReturnType<typeof parseNewMemo> }
  | { resource: "inbox"; input: ReturnType<typeof parseNewInbox> }
  | { resource: "task"; input: ReturnType<typeof parseNewTask> };

type Grant = { accountId: string; audience: "ios-shortcuts"; action: "create"; resource: Capture["resource"] };
type Transaction = {
  previousDigest: string | null;
  createWithReceipt: (capture: Capture, digest: string) => Promise<void>;
};
type Outcome = "created" | "duplicate" | "conflict";
type Bindings = {
  // The verifier must check expiry, revocation, audience and the current account policy.
  verify: (credential: string) => Promise<Grant | null>;
  // Lock (accountId, requestId) until commit. Save receipt and resource atomically or roll both back.
  transaction: (accountId: string, requestId: string, run: (tx: Transaction) => Promise<Outcome>) => Promise<Outcome>;
};

const maxBytes = 16_384;
function result(status: number, code: string) {
  return Response.json({ ok: status < 300, code }, {
    status, headers: { "Cache-Control": "no-store", ...(status === 405 ? { Allow: "POST" } : {}) },
  });
}

function fields(value: unknown, allowed: string[]) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some(key => !allowed.includes(key))) throw new ValidationError();
  const row = value as Record<string, unknown>;
  for (const item of Object.values(row)) {
    if (typeof item !== "string" || !item.trim() || item.includes("\0")) throw new ValidationError();
  }
  return row as Record<string, string>;
}

function parseCapture(value: unknown): { requestId: string; capture: Capture } {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ValidationError();
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some(key => !["request_id","resource","data"].includes(key)) ||
      typeof body.request_id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.request_id)) throw new ValidationError();
  const requestId = body.request_id.toLowerCase();
  const resource = body.resource;
  switch (resource) {
    case "inbox": {
      const { content } = fields(body.data, ["content"]);
      return { requestId, capture: { resource, input: parseNewInbox({ content, source: "ios_shortcuts" }) } };
    }
    case "memo": {
      const { title, content } = fields(body.data, ["title","content"]);
      return { requestId, capture: { resource, input: parseNewMemo({ title, content }) } };
    }
    case "task": {
      const { title, notes, due_date, due_time } = fields(body.data, ["title","notes","due_date","due_time"]);
      const dueDate = due_date === undefined ? undefined : dateOnly(due_date);
      return { requestId, capture: { resource, input: parseNewTask({ title, notes, dueDate, dueTime: due_time }) } };
    }
    default: throw new ValidationError();
  }
}

// Build only a registered MCP creation, never forward an arbitrary tool or field.
export function shortcutMcpBody(value: unknown) {
  const {requestId,capture}=parseCapture(value);
  const resource=capture.resource==="memo"?"echo":capture.resource;
  const data=capture.resource==="task"
    ? {title:capture.input.title,...(capture.input.notes?{notes:capture.input.notes}:{}),
       ...(capture.input.dueDate?{due_date:capture.input.dueDate}:{}),...(capture.input.dueTime?{due_time:capture.input.dueTime}:{})}
    : capture.resource==="memo"?{title:capture.input.title,content:capture.input.content}:{content:capture.input.content};
  const body={jsonrpc:"2.0",id:requestId,method:"tools/call",params:{name:"eo_create",arguments:{resource,request_id:requestId,data}}};
  if(new TextEncoder().encode(JSON.stringify(body)).length>maxBytes)throw new ValidationError();
  return body;
}

// Keep the created item's text and RPC diagnostics out of notifications.
export function shortcutMcpResult(status:number, response:unknown, request:ReturnType<typeof shortcutMcpBody>) {
  if(status===401||status===403)return "authorization_required";
  if(status!==200||!response||typeof response!=="object")return "unconfirmed";
  const rpc=response as {jsonrpc?:string;id?:unknown;error?:unknown;result?:{isError?:boolean;structuredContent?:{
    resource?:string;request_id?:string;replayed?:boolean;item?:{id?:unknown};
  }}};
  const payload=rpc.result?.structuredContent;
  if(rpc.jsonrpc!=="2.0"||rpc.id!==request.id||rpc.error||rpc.result?.isError||
    !payload||payload.resource!==request.params.arguments.resource)return "unconfirmed";
  if(payload.replayed)return payload.request_id===request.id?"duplicate":"unconfirmed";
  return typeof payload.item?.id==="number"&&Number.isSafeInteger(payload.item.id)&&payload.item.id>0?"created":"unconfirmed";
}

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) throw new ValidationError();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let size = 0, text = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        void reader.cancel().catch(() => {});
        return null;
      }
      text += decoder.decode(value, { stream: true });
    }
    return parseCapture(JSON.parse(text + decoder.decode()));
  } finally { reader.releaseLock(); }
}

export async function evaluateShortcutRequest(request: Request, bindings?: Bindings): Promise<Response> {
  if (!bindings) return result(503, "not_configured");
  if (request.method !== "POST") return result(405, "method_not_allowed");
  const url = new URL(request.url);
  if (url.protocol !== "https:" || url.pathname !== "/api/shortcuts/capture" || url.search || request.headers.has("cookie")) return result(400, "invalid_request");
  const credential = /^Bearer ([a-zA-Z0-9._~-]{16,512})$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!credential) return result(401, "unauthorized");
  try {
    const grant = await bindings.verify(credential);
    if (!grant?.accountId || grant.audience !== "ios-shortcuts" || grant.action !== "create") return result(401, "unauthorized");
    if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type") ?? "") ||
        request.headers.has("content-encoding")) return result(415, "unsupported_media_type");
    if (Number(request.headers.get("content-length")) > maxBytes) return result(413, "too_large");
    let parsed;
    try { parsed = await readBody(request); }
    catch { return result(400, "invalid_input"); }
    if (!parsed) return result(413, "too_large");
    const { requestId, capture } = parsed;
    if (grant.resource !== capture.resource) return result(403, "forbidden");
    const bytes = new TextEncoder().encode(JSON.stringify(capture));
    const hash = await crypto.subtle.digest("SHA-256", bytes);
    const digest = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
    const outcome = await bindings.transaction(grant.accountId, requestId, async tx => {
      if (tx.previousDigest !== null) return tx.previousDigest === digest ? "duplicate" : "conflict";
      await tx.createWithReceipt(capture, digest);
      return "created";
    });
    if (outcome === "created") return result(201, "created");
    if (outcome === "duplicate") return result(200, "duplicate");
    return result(409, "request_id_conflict");
  } catch { return result(503, "unavailable"); }
}
