import {ValidationError} from "./validation.ts";

// Exact image delivery hosts only; do not allow arbitrary Spotify subdomains.
export const isSpotifyJournalArtworkHost=(host:string)=>["i.scdn.co","image-cdn-ak.spotifycdn.com","image-cdn-fa.spotifycdn.com"].includes(host);

export function publicJournalArtworkUrl(raw: unknown) {
  if(typeof raw!=="string"||raw.length>2048)throw new ValidationError("Invalid music cover URL");
  let url:URL;
  try{url=new URL(raw);}catch{throw new ValidationError("Invalid music cover URL");}
  const apple=/^is[1-9](?:-ssl)?\.mzstatic\.com$/.test(url.hostname)&&url.pathname.startsWith("/image/");
  const spotify=isSpotifyJournalArtworkHost(url.hostname)&&url.pathname.startsWith("/image/");
  if(url.protocol!=="https:"||url.port||url.username||url.password||url.hash||!(apple||spotify))
    throw new ValidationError("Music cover host is not supported");
  return url.href;
}


export function supportedJournalArtwork(...candidates:string[]):string {
  for(const candidate of candidates){try{return publicJournalArtworkUrl(candidate);}catch{/* Try the next official source. */}}
  return "";
}
