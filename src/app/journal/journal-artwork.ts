"use client";

import {useEffect,useRef,useState} from "react";
import {useBusinessRequest} from "@/components/business-request-context";
import type {BusinessRequest} from "@/lib/business-request";

type ArtEntry={image:string|null;retryAt:number};
type ArtCache={done:Map<string,ArtEntry>;pending:Map<string,Promise<string|null>>};
const caches=new WeakMap<BusinessRequest,ArtCache>();
const jobs:Array<()=>void>=[];
let running=0;
function runNext(){
  while(running<3&&jobs.length){running++;jobs.shift()?.();}
}

function cacheFor(request:BusinessRequest) {
  let cache=caches.get(request);
  if(!cache){cache={done:new Map(),pending:new Map()};caches.set(request,cache);}
  return cache;
}
function loadCover(request:BusinessRequest,source:string):Promise<string|null> {
  const cache=cacheFor(request),value=cache.done.get(source);
  if(value?.image||value&&Date.now()<value.retryAt)return Promise.resolve(value.image);
  const pending=cache.pending.get(source);if(pending)return pending;
  if(!navigator.onLine||jobs.length>=24)return Promise.resolve(null);
  const task=new Promise<string|null>(resolve=>{
    jobs.push(()=>{
      void request("/api/journal?music=1",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"artwork",url:source})})
        .then(response=>response.ok?response.json():null)
        .then(result=>{
          const image:unknown=result?.image;
          return typeof image==="string"&&image.length<=180_000&&/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(image)?image:null;
        }).catch(()=>null).then(image=>{
          cache.done.set(source,{image,retryAt:image?Infinity:Date.now()+60_000});
          if(cache.done.size>64)cache.done.delete(cache.done.keys().next().value!);
          resolve(image);
        }).finally(()=>{
          cache.pending.delete(source);running--;runNext();
        });
    });
  });
  cache.pending.set(source,task);runNext();
  return task;
}

export function useJournalArtwork(source: string | undefined) {
  const request=useBusinessRequest();
  const anchor=useRef<HTMLButtonElement>(null);
  const [state,setState]=useState<{request:BusinessRequest;source:string;image:string|null}|null>(null);
  useEffect(()=>{
    if(!source)return;
    const sourceUrl=source,element=anchor.current;
    let active=true,visible=false;
    const load=()=>{if(visible)void loadCover(request,sourceUrl).then(image=>{if(active)setState({request,source:sourceUrl,image});});};
    const observer=element&&typeof IntersectionObserver!=="undefined"?new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting)){visible=true;observer?.disconnect();load();}
    },{rootMargin:"160px"}):null;
    if(observer&&element)observer.observe(element);else {visible=true;load();}
    window.addEventListener("online",load);
    return()=>{active=false;observer?.disconnect();window.removeEventListener("online",load);};
  },[source,request]);
  const artwork=state?.request===request&&state.source===source?state.image:null;
  return {anchor,artwork,onImageError:()=>{if(source)setState({request,source,image:null});}};
}
