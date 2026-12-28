import {useLocale} from "@/components/locale-controller";
import { useWorkspaceScroll } from "./use-workspace-scroll";
import {registerLocalRefresh} from "./refresh";
import {useLocalInitialPath} from "./routes";
import {LocalBackAction} from "./navigation-header";
import {LimitEditor} from "@/app/food-drink/limit-editor";
import type {DrinkLimit,FoodLog,DrinkLog} from "@/lib/types";
import {useBusinessRequest} from "@/components/business-request-context";
import {useCallback,useEffect,useState} from "react";
import {FoodDrinkHomeView,FoodDrinkRecordChoices,type FoodDrinkRecord} from "@/components/food-drink-home-view";
import {FormSheet} from "@/components/form-sheet";
import {Icon} from "@/components/icons";
import {FoodRecordsView} from "@/components/food-records-view";
import {FoodSourceLinks} from "@/app/food/food-source-links";
import {DrinkRecordsView} from "@/components/drink-records-view";
import {LocalDownloadStatus} from "./download-status";
import {ErrorNotice} from "@/components/error-notice";
import {PageLoading} from "@/components/page-loading";
import {FoodLocalData} from "./food-local-data";
import {FoodPlacesView} from "@/app/food/places/places-view";
import {FoodLibraryView} from "@/app/food/library/food-library-view";
import {FoodPlaceDetailContent} from "@/app/food/places/[id]/food-place-detail-view";
import type {FoodLinkProps} from "@/components/food-data-context";
import {FoodRecordEditor} from "@/app/food/food-record-editor";
import {DrinkRecordEditor} from "@/app/drinks/drink-ui";
import {PageLogAction} from "@/components/bottom-log-core";
import {OnlineForms as FormPreview,useCanWriteOnline,useOnlineBusiness,onlineBusinessChanged} from "./online-business";
import {dateInEvaOrbit} from "@/lib/time";
import {drinkRecordName} from "@/lib/drink-display";
import {readLocalBusiness} from "@/lib/business-request";
import type {DrinkType} from "@/lib/types";
import type {FoodReadonlySnapshot} from "@/lib/food-readonly";
import type {LocalAccount,TrackerPlatform} from "./platform";

export function FoodPreviewEditor({editor,onClose,onSaved=onClose,date=dateInEvaOrbit()}:{editor:FoodDrinkRecord;onClose:()=>void;onSaved?:()=>void|Promise<void>;date?:string}){
  return <FormPreview>{editor.kind==="food"?<FoodRecordEditor date={date} record={editor.record} onClose={onClose} onSaved={onSaved} onDeleted={onSaved}/>:<DrinkRecordEditor initialDate={date} record={editor.record} onClose={onClose} onSaved={onSaved} onDeleted={onSaved}/>}</FormPreview>;
}

export function FoodWorkspace({account,platform}:{account:LocalAccount;platform:TrackerPlatform}){
  const {english}=useLocale();
  const initial=new URL(useLocalInitialPath("/food-drink"),"https://offline.invalid");
  const initialPlace=/^\/food\/places\/([1-9][0-9]*)$/.exec(initial.pathname);
  const onlineBusiness=useOnlineBusiness(),canWrite=useCanWriteOnline();
  const request=useBusinessRequest();
  const [history,setHistory]=useState<{key:string;foods?:FoodLog[];drinks?:DrinkLog[]}|null>(null);
  const [limitEditor,setLimitEditor]=useState<DrinkLimit|"new"|null>(null);
  const [resourceError,setResourceError]=useState("");
  const [snapshot,setSnapshot]=useState<FoodReadonlySnapshot|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState("");
  const [section,setSection]=useState<"home"|"food"|"drink"|"places"|"library"|"place">(initialPlace?"place":initial.pathname==="/food/places"?"places":initial.pathname==="/food/library"?"library":initial.pathname==="/food"?"food":initial.pathname.startsWith("/drinks")?"drink":"home"),[editor,setEditor]=useState<FoodDrinkRecord|{kind:"choose"}|null>(null);
  const [placeId,setPlaceId]=useState(Number(initialPlace?.[1])||0);
  const [date,setDate]=useState(initial.searchParams.get("date")??dateInEvaOrbit()),[query,setQuery]=useState(""),[meal,setMeal]=useState(initial.searchParams.get("mealType")??""),[drinkType,setDrinkType]=useState<DrinkType|"">("");
  useWorkspaceScroll(section === "place" ? "place/"+placeId : section);
  const load=useCallback(async(signal:AbortSignal,refresh=true)=>{
    setLoading(true);
    try{
      const cached=await platform.foodSnapshot(account);
      if(signal.aborted)return;
      if(cached)setSnapshot(cached);
      if(cached&&(!refresh||!navigator.onLine)){setError("");return;}
      if(!navigator.onLine){
        setError(english?"No downloaded Food & Drink data. Connect to load it.":"本机没有已下载的饮食数据，请联网加载。");
        return;
      }
      const fresh=await platform.foodSnapshot(account,true);
      if(signal.aborted)return;
      if(fresh){setSnapshot(fresh);setError("");}
      else if(!cached)setError("Food & Drink has not been downloaded. Connect after the read-only API is available.");
    }catch(reason){if(!signal.aborted)setError(reason instanceof Error?reason.message:"Could not refresh Food & Drink. Cached data is preserved.");}
    finally{if(!signal.aborted)setLoading(false);}
  },[account,platform,english]);
  useEffect(()=>{
    const controller=new AbortController();let running=false;
    const refresh=(event?:Event)=>{const detail=(event as CustomEvent|undefined)?.detail;if(event?.type===onlineBusinessChanged&&detail?.accountId!==account.accountId)return;if(!running){running=true;return load(controller.signal,!(detail?.snapshotUpdated&&detail?.resource==="food")).finally(()=>{running=false;});}};
    const stopPullRefresh=registerLocalRefresh(()=>refresh());
    refresh();window.addEventListener(onlineBusinessChanged,refresh);window.addEventListener("online",refresh);window.addEventListener("evaorbit:native-active",refresh);
    return()=>{stopPullRefresh();controller.abort();window.removeEventListener(onlineBusinessChanged,refresh);window.removeEventListener("online",refresh);window.removeEventListener("evaorbit:native-active",refresh);};
  },[load,account.accountId]);
  const q=query.trim().toLocaleLowerCase();
  const inWindow=Boolean(snapshot&&date>=snapshot.window.from&&date<=snapshot.window.to);
  const hasDay=Boolean(inWindow&&snapshot?.window.foodComplete);
  const foodHistory=section==="food",drinkHistory=section==="drink";
  const baseParams=new URLSearchParams(foodHistory?{date}:{});
  const historyBase=`/api/${foodHistory?"food":"drinks"}/logs?${baseParams}`;
  if(foodHistory&&meal)baseParams.set("mealType",meal);
  if(drinkHistory&&drinkType)baseParams.set("drinkType",drinkType);
  if(query.trim())baseParams.set("q",query.trim());
  const historyKey=`/api/${foodHistory?"food":"drinks"}/logs?${baseParams}`;
  const filterFood=useCallback((row:FoodLog)=>(!meal||row.mealType===meal)&&(!q||[row.title,row.description,row.foodPlaceName,...(row.foodDishes??[]).map(dish=>dish.name)].some(value=>value?.toLocaleLowerCase().includes(q))),[meal,q]);
  const filterDrink=useCallback((row:DrinkLog)=>(!drinkType||row.drinkType===drinkType)&&(!q||[drinkRecordName(row),row.name,row.customName,row.notes,row.foodPlaceName,row.foodPlaceCity,row.foodPlaceLocation,row.foodPlaceBranch].some(value=>value?.toLocaleLowerCase().includes(q))),[drinkType,q]);
  useEffect(()=>{
    if(!onlineBusiness||!foodHistory&&!drinkHistory)return;
    const controller=new AbortController(),{signal}=controller;
    const fallback=async()=>{
      const cache={signal,cacheOnly:true};
      const exact=await request(historyKey,cache).catch(()=>null);
      signal.throwIfAborted();
      if(exact?.ok)return exact;
      if(foodHistory&&hasDay)return Response.json(snapshot!.foods.filter(row=>dateInEvaOrbit(new Date(row.occurredAt))===date&&filterFood(row)));
      if(historyKey!==historyBase){
        const base=await request(historyBase,cache);
        if(base.ok)return foodHistory?Response.json((await base.json() as FoodLog[]).filter(filterFood)):Response.json((await base.json() as DrinkLog[]).filter(filterDrink));
      }
      throw new Error("This history has not been downloaded.");
    };
    const publish=(rows:FoodLog[]|DrinkLog[])=>{
      if(!signal.aborted&&Array.isArray(rows))setHistory({key:historyKey,...(foodHistory?{foods:rows as FoodLog[]}:{drinks:rows as DrinkLog[]})});
    };
    async function loadHistory(){
      try{
        const response=await readLocalBusiness(request,fallback,navigator.onLine,historyKey,{signal},publish);
        if(response.ok)publish(await response.json());
        else if(response.status<500&&response.status!==408&&response.status!==429&&!signal.aborted)
          setHistory(current=>current?.key===historyKey?null:current);
      }catch{ /* Keep the current downloaded history on connection failure. */ }
    }
    void loadHistory();
    return()=>controller.abort();
  },[onlineBusiness,canWrite,request,foodHistory,drinkHistory,date,hasDay,historyBase,historyKey,snapshot,filterFood,filterDrink]);
  const visited=history?.key===historyKey?history:undefined;
  const foods=visited?.foods??snapshot?.foods.filter(row=>dateInEvaOrbit(new Date(row.occurredAt))===date&&filterFood(row))??[];
  const drinks=visited?.drinks??snapshot?.drinks.filter(filterDrink)??[];
  const foodEmpty=visited?.foods||hasDay?"No matching records.":inWindow?"No matching records in the partial download.":"This date has not been downloaded. Connect to load it.";
  const drinkEmpty=visited?.drinks?"No matching records.":snapshot?"No matching records in the recent download.":"No downloaded records.";
  function LocalLink({href,children,...props}:FoodLinkProps){return <a {...props} href={href} onClick={event=>{event.preventDefault();const place=/^\/food\/places\/([1-9][0-9]*)$/.exec(href);if(place){setPlaceId(Number(place[1]));setSection("place");}else if(href==="/food/places")setSection("places");else if(href==="/food/library")setSection("library");else if(href==="/food-drink")setSection("home");else if(href==="/food")setSection("food");else if(href==="/drinks/history")setSection("drink");else return;setQuery("");}}>{children}</a>;}
  return <FoodLocalData account={account} platform={platform} Link={LocalLink} onIssue={setResourceError}><FormPreview>
    <LocalBackAction onBack={section!=="home"?()=>{setSection(section==="place"?"places":"home");setQuery("");}:undefined}/><div className="page local-food-status"><LocalDownloadStatus module="Food & Drink" capturedAt={snapshot?.capturedAt} busy={loading} error={error}  refresh={()=>window.dispatchEvent(new Event("online"))}/>{error&&<ErrorNotice>{error}</ErrorNotice>}{resourceError&&<ErrorNotice>{resourceError}</ErrorNotice>}</div>
    {section==="places"?<FoodPlacesView/>:section==="library"?<FoodLibraryView/>:section==="place"?<FoodPlaceDetailContent key={placeId} id={placeId} onRemoved={()=>setSection("places")}/>:section==="home"?<FoodDrinkHomeView initialLimitId={Number(initial.searchParams.get("limit")) || undefined} data={snapshot?.home??null} loading={loading} error={snapshot?"":error} onRetry={()=>void load(new AbortController().signal)} onRecord={setEditor} onLimit={setLimitEditor} LinkComponent={LocalLink} readOnly={!canWrite} action={<PageLogAction label="Add record" onClick={()=>setEditor({kind:"choose"})}><Icon name="plus"/>新增记录</PageLogAction>}/>:<>
      {loading&&!snapshot&&!visited?<PageLoading/>:section==="food"?<FoodRecordsView date={date} setDate={setDate} query={query} setQuery={setQuery} mealFilter={meal} setMealFilter={setMeal} logs={foods} action={<PageLogAction label="Record food" onClick={()=>setEditor({kind:"food"})}>Log</PageLogAction>} renderSources={log=><FoodSourceLinks record={log}/>} onOpen={record=>setEditor({kind:"food",record})} readOnly={!canWrite} emptyMessage={foodEmpty}/>:<DrinkRecordsView logs={drinks} logScope={<PageLogAction label="Record drink" onClick={()=>setEditor({kind:"drink"})}>Log</PageLogAction>} query={query} setQuery={setQuery} type={drinkType} setType={setDrinkType} onOpen={record=>setEditor({kind:"drink",record})} readOnly={!canWrite} LinkComponent={LocalLink} emptyMessage={drinkEmpty}/>}</>}
    {limitEditor&&<LimitEditor limit={limitEditor==="new"?undefined:limitEditor} onClose={()=>setLimitEditor(null)} onSaved={()=>load(new AbortController().signal)}/>}
    {editor?.kind==="choose"&&<FormSheet title="新增记录" onClose={()=>setEditor(null)}><FoodDrinkRecordChoices onChoose={setEditor}/></FormSheet>}
    {editor&&editor.kind!=="choose"&&<FoodPreviewEditor editor={editor} date={date} onClose={()=>setEditor(null)}/>}
  </FormPreview></FoodLocalData>;
}
