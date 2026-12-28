import {musicLink,parseJournalDraft,type JournalBlock} from "./journal.ts";
import {dateInEvaOrbit} from "./time.ts";
import {supportedJournalArtwork} from "./journal-artwork-url.ts";
import {HttpError} from "./errors.ts";
type MusicCard=Extract<JournalBlock,{kind:"music"}>;
type ReadPublic=(url:string,head?:boolean)=>Promise<string>;
function decode(value:string){return value.replace(/&(#x[0-9a-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi,(whole,code:string)=>{
 const known:Record<string,string>={amp:"&",quot:'"',apos:"'",lt:"<",gt:">",nbsp:" "};if(known[code.toLowerCase()])return known[code.toLowerCase()];
 const n=code.startsWith("#x")?parseInt(code.slice(2),16):code.startsWith("#")?Number(code.slice(1)):NaN;return Number.isInteger(n)&&n>0&&n<=0x10ffff?String.fromCodePoint(n):whole;
});}
export function musicPageHead(html:string){
 const head=html.split(/<\/head>/i)[0],meta=new Map<string,string>();for(const tag of head.matchAll(/<meta\s[^>]*>/gi)){const attrs=new Map([...tag[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map(m=>[m[1].toLowerCase(),decode(m[2]??m[3])]));
 const key=attrs.get("property")??attrs.get("name");if(key&&attrs.get("content"))meta.set(key,attrs.get("content")!);}
 return{title:decode(head.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]??"").trim(),ogTitle:meta.get("og:title")??"",description:meta.get("og:description")??"",artist:meta.get("music:musician_description")??"",artwork:meta.get("og:image")??""};
}
export function spotifyTitle(title:string,embedTitle:string){
 const value=embedTitle.replace(/\s*\|\s*Spotify\s*$/i,"").trim();
 if(title&&value.startsWith(title+" - "))return{title,artist:value.slice(title.length+3).trim()};
 if(title)return{title,artist:""};const at=value.lastIndexOf(" - ");return at>0?{title:value.slice(0,at).trim(),artist:value.slice(at+3).trim()}:{title:value,artist:""};
}
async function publicText(url:string,head=false){
 try{const response=await fetch(url,{signal:AbortSignal.timeout(7000),redirect:"error",headers:{Accept:head?"text/html":"application/json"}});if(!response.ok||!response.body)return "";
  const reader=response.body.getReader(),decoder=new TextDecoder();let value="",bytes=0;const limit=head?160_000:256_000;
  try{for(;;){const next=await reader.read();if(next.done){value+=decoder.decode();break;}bytes+=next.value.length;if(bytes>limit)return head?value:"";value+=decoder.decode(next.value,{stream:true});if(head&&/<\/head>/i.test(value)){value=value.split(/<\/head>/i)[0];break;}}}finally{await reader.cancel().catch(()=>{});}
  return value;
 }catch{return "";}
}
function json(text:string):Record<string,unknown>{try{const value=JSON.parse(text);return value&&typeof value==="object"?value:{}}catch{return {};}}
const string=(value:unknown)=>typeof value==="string"?value.trim():"";
export async function lookupJournalMusic(raw:unknown,read:ReadPublic=publicText):Promise<MusicCard>{
 const url=musicLink(raw),u=new URL(url);let title="",artist="",artwork="";
 if(u.hostname==="open.spotify.com"){
  const parts=u.pathname.split("/").filter(Boolean),type=parts.at(-2),id=parts.at(-1);
  const canonical="https://open.spotify.com/"+type+"/"+id;
  const [oembed,html]=await Promise.all([read("https://open.spotify.com/oembed?url="+encodeURIComponent(canonical)),read("https://open.spotify.com/embed/"+type+"/"+id,true)]);
  const data=json(oembed),meta=musicPageHead(html),name=spotifyTitle(string(data.title),meta.title);
  title=name.title;artist=string(data.author_name)||name.artist;artwork=supportedJournalArtwork(string(data.thumbnail_url),meta.artwork);
  if(!title||!artwork||!artist){const page=musicPageHead(await read(canonical,true));title=title||page.ogTitle;artist=artist||page.artist;artwork=artwork||supportedJournalArtwork(page.artwork);}
 }else{
  const trackId=u.searchParams.get("i")??u.pathname.split("/").at(-1)??"",type=u.pathname.split("/")[2],country=u.pathname.split("/")[1];
  if(/^\d+$/.test(trackId)){
   const data=json(await read("https://itunes.apple.com/lookup?id="+trackId+"&country="+country));
   const results=Array.isArray(data.results)?data.results:[],wantedTrack=type==="song"||u.searchParams.has("i");
   const item=results.find((v:Record<string,unknown>)=>String(wantedTrack?v.trackId:type==="artist"?v.artistId:v.collectionId)===trackId);
   if(item){title=string(wantedTrack?item.trackName:item.collectionName??item.artistName);artist=string(item.artistName);artwork=string(item.artworkUrl100);}
  }
  if(!title){const page=musicPageHead(await read(url,true));let value=(page.ogTitle||page.title).replace(/\s*(?:on Apple Music|[–-]\s*Apple Music)\s*$/i,"").trim();if(/^(?:[\u200e\u200f]?\s*)Apple[\s\u00a0]+Music(?:\s*[-–]?\s*(?:网页播放器|Web Player|網頁播放器))?$/i.test(value))value="";const div=value.lastIndexOf(" by ");if(div>0){title=value.slice(0,div).replace(/\s*[-–]\s*Song(?: with Lyrics)?$/i,"").trim();artist=value.slice(div+4).trim();}else title=value;artwork=page.artwork;}
 }
 if(!title)throw new HttpError("Music details unavailable. Enter the title manually.",404);
 const base={kind:"music",url,title:title.slice(0,300),artist:artist.slice(0,300)};
 const draft={date:dateInEvaOrbit(),title:"",blocks:[{...base,...(artwork?{artwork}:{})}]};
 try{return parseJournalDraft(draft).blocks[0] as MusicCard;}catch(error){if(!artwork)throw error;return parseJournalDraft({...draft,blocks:[base]}).blocks[0] as MusicCard;}
}
