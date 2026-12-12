type Warning = {accountId:string; resource:string; details:string};
const latest = new Map<string,symbol>();
const listeners = new Set<()=>void>();
let warnings: Warning[] = [];

export const getOfflineCopyWarnings = () => warnings;
export function subscribeOfflineCopyWarnings(listener:()=>void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function resolveCopy(key:string, token:symbol) {
  if(latest.get(key)!==token)return;
  latest.delete(key);
  const remaining=warnings.filter(w=>copyKey(w.accountId,w.resource)!==key);
  if(remaining.length===warnings.length)return;
  warnings=remaining;
  listeners.forEach(listener=>listener());
}

function copyKey(accountId:string,resource:string) { return JSON.stringify([accountId,resource]); }

export function beginOfflineCopyUpdate(accountId:string,resource:string) {
  const key=copyKey(accountId,resource), token=Symbol();
  latest.set(key,token);
  return {
    success:()=>resolveCopy(key,token),
    failure(details:string) {
      if(latest.get(key)!==token)return;
      warnings=[...warnings.filter(w=>copyKey(w.accountId,w.resource)!==key),{accountId,resource,details}];
      listeners.forEach(listener=>listener());
    },
  };
}

// A manual download can also repair the copy. Only acknowledge writes known
// when that download started; a later write still requires its own refresh.
export function observeCopyDownload<T>(accountId:string,resource:string,read:Promise<T>) {
  const key=copyKey(accountId,resource), token=latest.get(key);
  if(!token)return read;
  return read.then(value=>{
    if(value!=null && (!(value instanceof Response)||value.ok))resolveCopy(key,token);
    return value;
  });
}
