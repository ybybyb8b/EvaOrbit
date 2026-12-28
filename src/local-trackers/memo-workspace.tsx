import { useWorkspaceScroll } from "./use-workspace-scroll";
import {registerLocalRefresh} from "./refresh";
import {useLocalInitialPath} from "./routes";
import {LocalBackAction} from "./navigation-header";
import {GraphWorkspace} from "./graph-workspace";
import {createContext,useContext,useCallback,useEffect,useState,type ComponentProps} from "react";
import {MemoView} from "@/app/memo/memo-view";
import {EchoView} from "@/app/memo/echo-view";
import {MemoDetailContent} from "@/app/memo/[id]/memo-detail-view";
import {MemoDataProvider,type MemoRead} from "@/components/memo-data-context";
import {OnlineForms as FormPreview,useOnlineReader,useVisitedDetail,onlineBusinessChanged} from "./online-business";
import {LocalDownloadStatus} from "./download-status";
import {ErrorNotice} from "@/components/error-notice";
import {PageLoading} from "@/components/page-loading";
import {readMemoSnapshot,type MemoReadonlySnapshot} from "@/lib/memo-readonly";
import type {Memo} from "@/lib/types";
import type {LocalAccount,TrackerPlatform} from "./platform";

const Navigate=createContext<(path:string)=>void>(()=>{});
function LocalMemoLink({href,children,...props}:ComponentProps<"a">&{href:string}){const navigate=useContext(Navigate);return <a {...props} href={href} onClick={event=>{event.preventDefault();navigate(href);}}>{children}</a>;}
export function MemoWorkspace({account,platform}:{account:LocalAccount;platform:TrackerPlatform}){
  const initialUrl = new URL(useLocalInitialPath("/memo"), "https://eo.invalid");
  const initialPath = initialUrl.pathname;
  const [snapshot,setSnapshot]=useState<MemoReadonlySnapshot|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true),[id,setId]=useState<number|null>(Number(initialPath.split("/")[2])||null);
  const [library, setLibrary] = useState(initialPath === "/memo/memos");
  const [graph, setGraph] = useState(initialPath === "/memo/graph");
  useEffect(()=>{
    let alive=true,running=false;
    async function refresh(){
      if(running||!alive)return;
      if(!navigator.onLine){setBusy(false);return;}
      running=true;setBusy(true);try{const value=await platform.memoSnapshot(account,true);if(alive&&value){setSnapshot(value);setError("");}}catch(e){if(alive)setError(e instanceof Error?e.message:"Could not refresh Memo; cache preserved");}finally{running=false;if(alive)setBusy(false);}}
    void platform.memoSnapshot(account).then(value=>{if(alive)setSnapshot(value);}).catch(e=>{if(alive)setError(String(e));}).finally(()=>{if(alive)void refresh();});
    const stopPullRefresh=registerLocalRefresh(refresh);
  const active=(event:Event)=>{const detail=(event as CustomEvent).detail;if(event.type===onlineBusinessChanged&&detail?.accountId!==account.accountId)return;if(event.type===onlineBusinessChanged&&detail?.snapshotUpdated&&detail?.resource==="memos"){void platform.memoSnapshot(account).then(value=>{if(alive&&value){setSnapshot(value);setError("");}}).catch(()=>{});return;}if(alive&&navigator.onLine)void refresh();};
    window.addEventListener(onlineBusinessChanged,active);window.addEventListener("online",active);window.addEventListener("evaorbit:native-active",active);window.addEventListener("eo:memo-refresh",active);
    return()=>{stopPullRefresh();alive=false;window.removeEventListener(onlineBusinessChanged,active);window.removeEventListener("online",active);window.removeEventListener("evaorbit:native-active",active);window.removeEventListener("eo:memo-refresh",active);};
  },[account,platform]);
  const read=useOnlineReader(useCallback<MemoRead>(async(path,init)=>{if(!snapshot)throw new Error("Memo is not downloaded");return readMemoSnapshot(snapshot,path,init);},[snapshot]));
  useWorkspaceScroll(graph ? "graph" : id ? "memo/"+id : library ? "library" : "echo");
  function navigate(path: string) {
    if (path === "/memo" || path === "/memo/memos" || path === "/memo/graph") {
      setLibrary(path === "/memo/memos");
      setGraph(path === "/memo/graph");
      setId(null);
    } else {
      const match = /^\/memo\/([1-9][0-9]*)$/.exec(path);
      if (!match) { setError("This page is not available in the offline preview"); return; }
      setId(Number(match[1]));
    }
  }
  const cachedItem=snapshot?.items.find(item=>item.id===id);
  const visited=useVisitedDetail<Memo>(id!==null&&!cachedItem&&!snapshot?.complete&&(snapshot||!busy)?`/api/memos/${id}`:null,snapshot?.capturedAt);
  const item=cachedItem??visited.data;
  const goBack = () => navigate(id !== null && library ? "/memo/memos" : "/memo");
  if (graph) return <><LocalBackAction onBack={goBack}/><GraphWorkspace account={account} platform={platform}
    factId={initialUrl.searchParams.get("fact") ?? undefined}/></>;
  return <><LocalBackAction onBack={id!==null||library?goBack:undefined}/><div className="page local-memo-status"><LocalDownloadStatus module="Memo" capturedAt={snapshot?.capturedAt} busy={busy} error={error} complete={snapshot?.complete} refresh={()=>window.dispatchEvent(new Event("eo:memo-refresh"))}/>{error&&<ErrorNotice>{error}</ErrorNotice>}</div>
    {!snapshot && busy ? <PageLoading title="Echo" englishTitle="Echo"/> : <Navigate.Provider value={navigate}><MemoDataProvider read={read} Link={LocalMemoLink} complete={snapshot?.complete ?? false}><FormPreview>
      {id === null && !library ? <EchoView memos={snapshot?.items} />
        : id === null ? snapshot?<MemoView initial={snapshot.items} />:<div className="page"><p>Memo has not been downloaded. Connect and refresh to make it available offline.</p></div>
        : item ? <MemoDetailContent key={item.id} initial={item} onDeleted={goBack} />
        : visited.busy?<PageLoading/>:<div className="page"><p>{visited.error??"This entry is not in the downloaded snapshot."}</p></div>}
    </FormPreview></MemoDataProvider></Navigate.Provider>}
  </>;
}
