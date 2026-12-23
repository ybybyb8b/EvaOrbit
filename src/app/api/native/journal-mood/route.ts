import {createClient} from "@supabase/supabase-js";
import {NextResponse} from "next/server";
import {apiError} from "@/lib/api";
import {isNativeIntegrationAccountAllowed,supabaseConfig} from "@/lib/config";
import {HttpError} from "@/lib/errors";
import {currentNativeAccount} from "@/lib/native-account";
import {UUID_PATTERN} from "@/lib/journal-mood";
import {ValidationError} from "@/lib/validation";

export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};

export async function POST(request:Request){
 try{
  const account=await currentNativeAccount();
  if(!account)throw new HttpError("Unauthorized",401);
  if(!isNativeIntegrationAccountAllowed(account.email)||request.headers.get("X-EvaOrbit-Account")!==account.id)
   throw new HttpError("Native integration is not enabled for this account",403);
  if(!request.headers.get("Content-Type")?.startsWith("application/json"))throw new ValidationError("Expected JSON");
  const input=await request.json().catch(()=>null);
  if(!input||typeof input!=="object"||Array.isArray(input))throw new ValidationError("Invalid mood sync operation");
  const secret=process.env.SUPABASE_SECRET_KEY?.trim();
  if(!secret)throw new HttpError("Journal mood sync is unavailable",503);
  const client=createClient(supabaseConfig().url,secret,{auth:{autoRefreshToken:false,persistSession:false}});
  if(input.action==="claim"&&Object.keys(input).length===1){
   const {data,error}=await client.rpc("claim_journal_mood_healthkit",{p_user_id:account.id});
   if(error)throw new HttpError("Could not load pending Journal moods",503);
   return NextResponse.json(data??{items:[],waiting:0},{headers});
  }
  if(input.action==="ack"&&Object.keys(input).length===4&&typeof input.id==="string"&&UUID_PATTERN.test(input.id)&&typeof input.leaseToken==="string"&&UUID_PATTERN.test(input.leaseToken)&&typeof input.success==="boolean"){
   const {data,error}=await client.rpc("ack_journal_mood_healthkit",{p_user_id:account.id,p_mirror_id:input.id,p_lease_token:input.leaseToken,p_success:input.success});
   if(error)throw new HttpError("Could not acknowledge Journal mood sync",503);
   return NextResponse.json({acknowledged:data===true},{headers});
  }
  throw new ValidationError("Invalid mood sync operation");
 }catch(error){const response=apiError(error);response.headers.set("Cache-Control",headers["Cache-Control"]);return response;}
}
