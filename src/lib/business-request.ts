// Shared forms keep using the Web implementation; the installed local shell
// supplies one account-bound transport. Never replace global/window.fetch.
export type BusinessRequest = (path: string, init?: RequestInit) => Promise<Response>;

export async function readLocalBusiness(
  request: BusinessRequest,
  snapshot: BusinessRequest,
  online: boolean,
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const readCached = async () => {
    init?.signal?.throwIfAborted();
    const response = await snapshot(path, init).catch(() => null);
    init?.signal?.throwIfAborted();
    if (response && response.status < 500) return response;
    const cacheRequest = { ...init, cacheOnly: true };
    return request(path, cacheRequest).catch(error => {
      init?.signal?.throwIfAborted();
      if (response) return response;
      throw error;
    });
  };
  if (!online) return readCached();
  let response: Response;
  try {
    response = await request(path, init);
  } catch (error) {
    init?.signal?.throwIfAborted();
    return readCached().catch(() => { init?.signal?.throwIfAborted(); throw error; });
  }
  if (response.status < 500 && response.status !== 408 && response.status !== 429) return response;
  const cached = await readCached().catch(() => null);
  init?.signal?.throwIfAborted();
  return cached?.ok ? cached : response;
}
let active: { request: BusinessRequest } | undefined;
export function installBusinessRequest(request: BusinessRequest) {
  const session = { request };
  active = session;
  return () => { if (active === session) active = undefined; };
}
export const businessFetch: BusinessRequest = (path, init) => {
  if(active&&(init?.method??"GET").toUpperCase()!=="GET")return Promise.reject(new Error("Reopen this form before saving. An account-bound request is required."));
  return active ? active.request(path, init) : fetch(path, init);
};
