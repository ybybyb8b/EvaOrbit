const shortVideoHosts = new Set(["b23.tv", "bili2233.cn"]);

/** Accept a link or Bilibili's copied share text, retaining the selected part. */
export function trainingVideoInput(text: string): { url: string; title?: string } {
  let url = (text.match(/https?:\/\/[^\s<>]+/i)?.[0] ?? text.trim()).replace(/[）)】。，,]+$/, "");
  if (isBilibiliVideoUrl(url)) {
    const clean = new URL(url);
    const part = clean.searchParams.get("p");
    clean.search = "";
    clean.hash = "";
    if (part && /^\d+$/.test(part)) clean.searchParams.set("p", part);
    url = clean.href;
  }
  const shared = isBilibiliVideoUrl(url) ? text.match(/^\s*【([^】]+)】/) : null;
  return { url, ...(shared ? { title: shared[1].replace(/\s*[-－—]\s*哔哩哔哩\s*$/, "").trim().slice(0, 300) } : {}) };
}

export function isBilibiliVideoUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      (["www.bilibili.com", "m.bilibili.com", "bilibili.com"].includes(url.hostname)
        ? /^\/video\/(?:BV[a-zA-Z0-9]{10}|av\d+)(?:\/|$)/i.test(url.pathname)
        : shortVideoHosts.has(url.hostname) && /^\/[a-zA-Z0-9]+\/?$/.test(url.pathname));
  } catch { return false; }
}

/** Only expose public Bilibili CDN artwork, scaled for compact library rows. */
export function trainingVideoCover(value: unknown): string | undefined {
  if (typeof value !== "string") return;
  try {
    const url = new URL(value.startsWith("//") ? "https:" + value : value);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port ||
        !/^i[012]\.hdslb\.com$/.test(url.hostname) ||
        !/^\/bfs\/archive\/[a-z0-9]+\.(?:jpe?g|png|webp)$/i.test(url.pathname)) return;
    return "https://" + url.hostname + url.pathname + "@320w_180h_1c.webp";
  } catch { return; }
}


// The bookmark runs only on a public Bilibili video page. The draft travels
// in a fragment, never in EvaOrbit server logs or a third-party request.
export function trainingVideoBookmark(origin: string) {
  const destination = new URL("/health?view=training-library", origin);
  return `javascript:(()=>{const u=new URL(location.href);if(u.protocol!=="https:"||!["www.bilibili.com","bilibili.com","m.bilibili.com"].includes(u.hostname)||!/^\\/video\\/(?:BV[a-z0-9]{10}|av[0-9]+)(?:\\/|$)/i.test(u.pathname)){alert("请先打开 B 站视频页 / Open a Bilibili video first.");return}const meta=k=>document.querySelector('meta[property="'+k+'"]')?.content||"";const d=new URL(${JSON.stringify(destination.href)});const p=u.searchParams.get("p");const video=new URL("https://www.bilibili.com"+u.pathname);if(p&&/^\\d+$/.test(p))video.searchParams.set("p",p);d.hash=new URLSearchParams({eoVideo:video.href,title:(meta("og:title")||document.title).replace(/_哔哩哔哩_bilibili$/i,"").trim().slice(0,300),cover:meta("og:image").slice(0,500)}).toString();location.assign(d.href)})()`;
}

export function readTrainingVideoBookmark(hash: string) {
  if (!hash.startsWith("#eoVideo=") || hash.length > 6000) return;
  const params = new URLSearchParams(hash.slice(1));
  const input = params.get("eoVideo") ?? "";
  if (input.length > 1000 || !isBilibiliVideoUrl(input)) return;
  const source = new URL(input);
  if (shortVideoHosts.has(source.hostname)) return;
  const url = trainingVideoInput(source.href).url;
  const title = params.get("title")?.trim().slice(0, 300) || "";
  const cover = trainingVideoCover(params.get("cover")?.replace(/@[^/?#]+(?=[?#]|$)/, ""));
  return { url, title, cover };
}
export async function resolveTrainingVideo(value: string, request: typeof fetch = fetch) {
  let url = new URL(value);
  // Every redirect is checked before requesting it; this endpoint is not a general URL proxy.
  for (let hops = 0; shortVideoHosts.has(url.hostname); hops++) {
    if (hops >= 4 || !isBilibiliVideoUrl(url.href)) throw new Error("Invalid video redirect");
    const response = await request(url.href, { redirect: "manual", signal: AbortSignal.timeout(5000) });
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) throw new Error("Could not resolve video");
    url = new URL(location, url);
  }
  if (!isBilibiliVideoUrl(url.href)) throw new Error("Unsupported video link");
  const id = url.pathname.split("/")[2];
  const query = new URLSearchParams(/^BV/i.test(id) ? { bvid: id } : { aid: id.slice(2) });
  const response = await request(`https://api.bilibili.com/x/web-interface/view?${query}`, {
    headers: { "User-Agent": "Mozilla/5.0", Referer: "https://www.bilibili.com/" },
    redirect: "error", signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Could not get video title");
  const result = await response.json();
  const data = result.data;
  if (result.code !== 0 || typeof data?.title !== "string" || !data.title.trim()) throw new Error("Video unavailable");
  const part = Number(url.searchParams.get("p") ?? 1);
  const page = Number.isSafeInteger(part) && part > 1 ? data.pages?.find((item: { page: number }) => item.page === part) : null;
  const cover = trainingVideoCover(data.pic);
  return { ...(cover ? { cover } : {}), url: `https://www.bilibili.com/video/${data.bvid}/${page ? `?p=${part}` : ""}`, title: `${data.title}${page?.part ? ` · P${part} ${page.part}` : ""}`.slice(0, 300) };
}


/** Import one bounded thumbnail from the provider CDN; never fetch a caller URL. */
export async function importTrainingVideoCover(cover: string, request: typeof fetch = fetch) {
  const base = cover.replace(/@320w_180h_1c\.webp$/, "");
  if (trainingVideoCover(base) !== cover) throw new Error("Unexpected cover URL");
  const response = await request(cover, { redirect: "error", signal: AbortSignal.timeout(5000) });
  const limit = 89_000;
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw new Error("Cover unavailable");
  }
  const reader = response.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > limit) throw new Error("Cover too large");
      bytes.set(value, size);
      size += value.length;
    }
  } finally { await reader.cancel().catch(() => undefined); }
  if (size < 12 || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF" ||
    String.fromCharCode(...bytes.subarray(8, 12)) !== "WEBP") throw new Error("Invalid cover");
  let binary = "";
  for (let index = 0; index < size; index += 8192) binary += String.fromCharCode(...bytes.subarray(index, Math.min(size, index + 8192)));
  return "data:image/webp;base64," + btoa(binary);
}
