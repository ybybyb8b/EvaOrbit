import routes from "./business-routes.json" with {type:"json"};

export function allowsBusinessRequest(path: string, method: string): boolean {
  if (path.length > 4096 || !path.startsWith("/api/") || /[%\\#\u0000-\u0020]/.test(path.split("?")[0]) || path.includes("#")) return false;
  const pathname = path.split("?")[0];
  if (pathname.includes("//") || pathname.split("/").some(part => part === "." || part === "..")) return false;
  return routes.some(route => new RegExp(route.pattern).test(pathname) && route.methods.includes(method));
}

/** Signing a preview or staging upload parts does not change a saved memory. */
export function auxiliaryBusinessRequest(path:string,method:string) {
  if(method!=="POST")return false;
  const url=new URL(path,"https://evaorbit.invalid");
  if(/^\/api\/important-dates\/[1-9]\d*\/memories$/.test(url.pathname))return url.searchParams.has("photo");
  return journalAuxiliaryRequest(path,method);
}

/** Preview, upload staging, and music artwork are not Journal document edits. */
export function journalAuxiliaryRequest(path:string,method:string) {
  if(method!=="POST")return false;
  const url=new URL(path,"https://evaorbit.invalid");
  return url.pathname==="/api/journal"&&(url.searchParams.has("photo")||url.searchParams.has("music"));
}
