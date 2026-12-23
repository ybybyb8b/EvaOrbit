import {readLocalBusiness,type BusinessRequest} from "@/lib/business-request";

const snapshotUnavailable: BusinessRequest=async()=>{throw new Error("No downloaded journal for this view.");};

export function journalReadDenied(error:unknown) {
  const code=error&&typeof error==="object"&&"code" in error?String(error.code):"";
  const message=error instanceof Error?error.message:"";
  return ["session_expired","account_changed","account_mismatch","access_denied"].includes(code) ||
    /\[EO:(?:session_expired|account_changed|account_mismatch|access_denied)\]|session expired|account changed|account mismatch|authorization denied/i.test(message);
}

export function journalListUrl(sort:"asc"|"desc"="desc",search="",day="",offset?:number) {
  return "/api/journal?sort="+sort+"&search="+encodeURIComponent(search.trim().slice(0,300))+
    (offset?"&offset="+offset:"")+(day?"&from="+day+"&to="+day:"");
}

export function readJournalResource<T>(request:BusinessRequest,path:string,signal:AbortSignal,publish:(data:T)=>void) {
  return readLocalBusiness<T>(request,snapshotUnavailable,navigator.onLine,path,{signal,cache:"no-cache"},publish,error=>!journalReadDenied(error)&&!(error instanceof DOMException&&error.name==="AbortError"));
}
