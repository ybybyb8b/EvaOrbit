// Shared forms keep using the Web implementation; the installed local shell
// supplies one account-bound transport. Never replace global/window.fetch.
export type BusinessRequest = (path: string, init?: RequestInit) => Promise<Response>;

export async function readLocalBusiness<T = unknown>(
  request: BusinessRequest,
  snapshot: BusinessRequest,
  online: boolean,
  path: string,
  init?: RequestInit,
  onCached?: (data: T) => void,
  fallbackOnError: (error: unknown) => boolean = () => true,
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
  let authoritative = false;
  // Start both reads: the cache can render while networking, but never overwrite a fresh reply.
  const preview = onCached && (init?.method ?? "GET").toUpperCase() === "GET"
    ? readCached().then(async response => {
        if (!authoritative && response.ok) {
          const data: T = await response.clone().json();
          if (!authoritative && !init?.signal?.aborted) onCached(data);
        }
        return response;
      }).catch(() => null)
    : undefined;
  const recover = async () => preview ? (await preview) ?? readCached() : readCached();
  let response: Response;
  try {
    response = await request(path, init);
  } catch (error) {
    init?.signal?.throwIfAborted();
    if (!fallbackOnError(error)) throw error;
    return recover().catch(() => { init?.signal?.throwIfAborted(); throw error; });
  }
  if (response.status < 500 && response.status !== 408 && response.status !== 429) {
    authoritative = true;
    return response;
  }
  const cached = await recover().catch(() => null);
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
