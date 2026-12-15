"use client";
import {useSearchParams} from "next/navigation";
import type {ImportantDate} from "@/lib/important-dates";
import {DaysView} from "./days-view";

export function WebDays({initial}:{initial:ImportantDate[]}){
  const search=useSearchParams();
  const memoryId=Number(search.get("memories"));
  function url(key?:string,id?:number){
    const next=new URL(location.href);
    next.searchParams.delete("preview");
    next.searchParams.delete("memories");
    if(key&&id)next.searchParams.set(key,String(id));
    return next;
  }
  return <DaysView initial={initial} navigation={{
    memoryId,previewId:Number(search.get("preview")),
    open(id){
      history.replaceState({evaOrbitCanGoBack:history.state?.evaOrbitCanGoBack},"",url("preview",id));
      history.pushState({fromDaysPreview:true},"",url("memories",id));
      window.scrollTo(0,0);
    },
    back(){
      if(history.state?.fromDaysPreview)history.back();
      else history.replaceState(null,"",url("preview",memoryId));
    },
    clear(){history.replaceState({evaOrbitCanGoBack:history.state?.evaOrbitCanGoBack},"",url());}
  }}/>;
}
