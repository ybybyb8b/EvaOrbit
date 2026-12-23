import sharp from "sharp";
import {ValidationError} from "./validation.ts";
import {configuredR2Store,ownedR2Key,r2Digest} from "./r2-store.ts";

const sourceLimit = 2 * 1024 * 1024;
const thumbnailLimit = 128 * 1024;
const supportedTypes = new Set(["image/jpeg","image/png","image/webp"]);
const active = new Map<string,Promise<string>>();

export function publicJournalArtworkUrl(raw: unknown) {
  if(typeof raw!=="string"||raw.length>2048)throw new ValidationError("Invalid music cover URL");
  let url:URL;
  try{url=new URL(raw);}catch{throw new ValidationError("Invalid music cover URL");}
  const apple=/^is[1-9](?:-ssl)?\.mzstatic\.com$/.test(url.hostname)&&url.pathname.startsWith("/image/");
  const spotify=["i.scdn.co","image-cdn-ak.spotifycdn.com"].includes(url.hostname)&&url.pathname.startsWith("/image/");
  if(url.protocol!=="https:"||url.port||url.username||url.password||url.hash||!(apple||spotify))
    throw new ValidationError("Music cover host is not supported");
  return url.href;
}

async function thumbnail(url:string,fetcher:typeof fetch) {
  const response=await fetcher(url,{redirect:"error",signal:AbortSignal.timeout(5000),headers:{Accept:"image/jpeg,image/png,image/webp"}});
  const mime=response.headers.get("content-type")?.split(";")[0].trim()??"";
  if(!response.ok||!response.body||!supportedTypes.has(mime)||Number(response.headers.get("content-length"))>sourceLimit){
    await response.body?.cancel().catch(()=>{});
    throw new Error("Music cover unavailable");
  }
  const chunks:Uint8Array[]=[];let length=0;
  const reader=response.body.getReader();
  try{
    for(;;){const item=await reader.read();if(item.done)break;length+=item.value.byteLength;
      if(length>sourceLimit)throw new Error("Music cover too large");
      chunks.push(item.value);
    }
  }finally{await reader.cancel().catch(()=>{});}
  const image=sharp(Buffer.concat(chunks),{failOn:"error",limitInputPixels:4_000_000});
  const metadata=await image.metadata();
  if(!metadata.format||!["jpeg","png","webp"].includes(metadata.format))throw new Error("Music cover type unsupported");
  const bytes=await image.rotate().resize({width:144,height:144,fit:"inside",withoutEnlargement:true}).jpeg({quality:82}).toBuffer();
  if(bytes.length>thumbnailLimit)throw new Error("Music cover output too large");
  return bytes;
}

type ArtworkStorage=Pick<NonNullable<ReturnType<typeof configuredR2Store>>,"read"|"putVerified">;
const imageData=(bytes:Buffer)=>"data:image/jpeg;base64,"+bytes.toString("base64");

export async function journalArtwork(account:string|null,raw:unknown,options:{store?:ArtworkStorage|null;fetcher?:typeof fetch}={}) {
  const url=publicJournalArtworkUrl(raw);
  const store=options.store===undefined?configuredR2Store():options.store;
  const key=account&&store?ownedR2Key(account,"journal-artwork/"+r2Digest(Buffer.from(url))+".jpg"):null;
  if(!key||!store)return imageData(await thumbnail(url,options.fetcher??fetch));
  const previous=active.get(key);if(previous)return previous;
  const operation=(async()=>{
    const stored=await store.read(key,thumbnailLimit);
    if(stored?.mime==="image/jpeg")return imageData(stored.bytes);
    const fresh=await thumbnail(url,options.fetcher??fetch);
    // The private object is a disposable derivative; no stored Journal field
    // or backup depends on this cache being writable.
    await store.putVerified(key,fresh,"image/jpeg").catch(()=>{});
    return imageData(fresh);
  })();
  active.set(key,operation);
  try{return await operation;}finally{if(active.get(key)===operation)active.delete(key);}
}
