import {registerLocalRefresh} from "./refresh";
import {useLocalInitialPath} from "./routes";
import {createContext,useContext,useCallback,useEffect,useState,type ComponentProps} from "react";
import {HealthViewContent,type HealthViewName} from "@/app/health/health-view-content";
import {HealthRecordsView} from "@/app/health/health-records-view";
import {HealthRecordDetailContent} from "@/app/health/health-record-detail-content";
import {HealthDataProvider,type HealthRead} from "@/components/health-data-context";
import {OnlineForms as FormPreview,useOnlineReader,useVisitedDetail,onlineBusinessChanged} from "./online-business";
import {LocalDownloadStatus} from "./download-status";
import {ErrorNotice} from "@/components/error-notice";
import {PageLoading} from "@/components/page-loading";
import {buildHealthDashboard} from "@/lib/health-dashboard";
import {readHealthSnapshot,type HealthReadonlySnapshot} from "@/lib/health-readonly";
import {LocalBackAction} from "./navigation-header";
import type {LocalAccount,TrackerPlatform} from "./platform";
import type {HealthRecord,TrainingLog} from "@/lib/types";
import {isSplitTrainingLibraryPath,parseTrainingLibrarySection} from "@/lib/training-library-navigation";
import {trainingWorkoutSession} from "@/lib/training-workout";

const Navigate=createContext<(path:string)=>void>(()=>{});
function LocalHealthLink({href,children,...props}:ComponentProps<"a">&{href:string}){const navigate=useContext(Navigate);const enabled=/^\/health(?:\?|\/records|$)/.test(href);return <a {...props} href={href} aria-disabled={!enabled||undefined} onClick={event=>{event.preventDefault();if(enabled)navigate(href);}}>{children}</a>;}
const views:HealthViewName[]=["overview","sleep","weight","training","training-library","energy","cycle"];
export function HealthWorkspace({account,platform}:{account:LocalAccount;platform:TrackerPlatform}){
  const [snapshot,setSnapshot]=useState<HealthReadonlySnapshot|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true),[path,setPath]=useState(useLocalInitialPath("/health")),[attempt,setAttempt]=useState(0);
  useEffect(()=>{
    let alive=true,running=false;
    async function refresh(){if(running)return;running=true;if(alive)setBusy(true);try{const value=await platform.healthSnapshot(account,true);if(alive&&value){setSnapshot(value);setError("");}}catch(e){if(alive)setError(e instanceof Error?e.message:"Could not refresh Health; cache preserved");}finally{running=false;if(alive)setBusy(false);}}
    void platform.healthSnapshot(account).then(value=>{if(alive)setSnapshot(value);}).catch(e=>{if(alive)setError(String(e));}).finally(()=>{if(alive)void refresh();});
    const stopPullRefresh=registerLocalRefresh(refresh);
  const active=(event:Event)=>{const detail=(event as CustomEvent).detail;if(event.type===onlineBusinessChanged&&detail?.accountId!==account.accountId)return;if(event.type===onlineBusinessChanged&&detail?.snapshotUpdated&&detail?.resource==="health"){void platform.healthSnapshot(account).then(value=>{if(alive&&value){setSnapshot(value);setError("");}}).catch(()=>{});return;}if(alive&&navigator.onLine)void refresh();};
    window.addEventListener(onlineBusinessChanged,active);window.addEventListener("online",active);window.addEventListener("evaorbit:native-active",active);
    return()=>{stopPullRefresh();alive=false;window.removeEventListener(onlineBusinessChanged,active);window.removeEventListener("online",active);window.removeEventListener("evaorbit:native-active",active);};
  },[account,platform,attempt]);
  const read=useOnlineReader(useCallback<HealthRead>(async(url,init)=>{if(!snapshot)throw new Error("Health is not downloaded");return readHealthSnapshot(snapshot,url,init);},[snapshot]));
  const trainingId=Number(new URL(path,"https://offline.invalid").searchParams.get("training"));
  const downloadedTraining=[...snapshot?.training??[],...snapshot?.recentTraining??[],...snapshot?.pendingTraining??[]];
  const cachedTraining=trainingWorkoutSession(downloadedTraining,trainingId)??downloadedTraining.find(row=>row.id===trainingId);
  const training=useVisitedDetail<TrainingLog>(snapshot&&Number.isSafeInteger(trainingId)&&trainingId>0&&(!cachedTraining||cachedTraining.workout&&navigator.onLine)?`/api/health/training/${trainingId}?view=session`:null,snapshot?.capturedAt);
  const focusedTraining=training.data??(training.busy?undefined:cachedTraining);
  const trainingError=cachedTraining?undefined:training.error;
  const url=new URL(path,"https://offline.invalid"),requested=url.searchParams.get("view") as HealthViewName,view=views.includes(requested)?requested:url.hash==="#weight-title"?"weight":url.hash==="#period-medication-title"?"cycle":url.searchParams.has("training")?"training":"overview";
  const recordsPage=url.pathname==="/health/records"||(url.pathname==="/health"&&url.searchParams.get("view")==="records");
  function navigate(next:string){if(!isSplitTrainingLibraryPath(next)&&!/^\/health(?:\?view=(?:overview|sleep|weight|training(?:-library)?|energy|cycle|records)|\?training=[1-9][0-9]*|\/records(?:\/[1-9][0-9]*)?)?$/.test(next)){setError("This page is not available in the offline preview");return;}setPath(next);window.scrollTo(0,0);}
  const navigation={push:navigate,refresh:()=>setAttempt(n=>n+1)},id=/^\/health\/records\/([1-9][0-9]*)$/.exec(url.pathname),cachedRecord=[...snapshot?.records??[],...snapshot?.olderActive??[]].find(row=>row.id===Number(id?.[1]));
  const visitedRecord=useVisitedDetail<HealthRecord>(id&&!cachedRecord&&(snapshot?.records.length===100||!snapshot&&!busy)?`/api/health/records/${id[1]}`:null,snapshot?.capturedAt);
  const record=cachedRecord??visitedRecord.data;
  return <>
    {path!=="/health"&&<LocalBackAction onBack={()=>navigate(id?"/health/records":view==="training-library"?"/health?view=training":"/health")}/>}
    <div className="page local-health-status"><LocalDownloadStatus module="Health" capturedAt={snapshot?.capturedAt} busy={busy} error={error} complete={snapshot?Boolean(snapshot.trainingLibrary):undefined} refresh={()=>setAttempt(n=>n+1)}/>{(error||trainingError)&&<ErrorNotice>{error||trainingError}</ErrorNotice>}</div>
    <Navigate.Provider value={navigate}><HealthDataProvider read={read} Link={LocalHealthLink} trainingLibrary={snapshot?.trainingLibrary}><FormPreview>
      {id?record?<HealthRecordDetailContent key={record.id} initial={record} navigation={navigation}/>:visitedRecord.busy||busy&&!snapshot?<PageLoading/>:<div className="page"><p>{visitedRecord.error??"This record is not in the downloaded snapshot."}</p></div>:!snapshot?busy?<PageLoading title="健康" englishTitle="Health"/>:<div className="page"><p>Health has not been downloaded. Connect and refresh to make it available offline.</p></div>:recordsPage?<HealthRecordsView initial={snapshot.records}/>:<HealthViewContent key={`${view}:${focusedTraining?.id??""}`} initialFocusedTraining={focusedTraining??undefined} navigation={navigation} view={view} librarySection={view==="training-library"?parseTrainingLibrarySection(url.searchParams.get("section")):undefined} initialSleepHistory={snapshot.sleepHistory} initialSleep={snapshot.sleep} initial={buildHealthDashboard([...snapshot.records,...snapshot.olderActive??[]])} initialEnergy={snapshot.energy} initialEnergyHistory={snapshot.energyHistory} initialTraining={snapshot.training} initialRecentTraining={snapshot.recentTraining} initialTrainingSuggestions={snapshot.suggestions} initialTrainingPlan={snapshot.plan} initialWeights={snapshot.weights} initialWeightSettings={snapshot.weightSettings} initialPeriods={snapshot.periods} initialMenstrualFlows={snapshot.flows} initialMedicationPresets={snapshot.presets} initialMedicationDoses={snapshot.doses} initialMedicationReminders={snapshot.reminders} today={snapshot.today}/ >}
    </FormPreview></HealthDataProvider></Navigate.Provider>
  </>;
}
