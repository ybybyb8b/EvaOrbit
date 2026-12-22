import { useWorkspaceScroll } from "./use-workspace-scroll";
import {registerLocalRefresh} from "./refresh";
import {useLocalInitialPath} from "./routes";
import {createContext,useContext,useCallback,useEffect,useMemo,useState,type ComponentProps} from "react";
import {TasksContent} from "@/app/tasks/tasks-content";
import {ProjectsView} from "@/app/projects/projects-view";
import {ProjectDetailView} from "@/app/projects/[id]/project-detail-view";
import {ProjectItemDetailView} from "@/app/projects/[id]/items/[itemId]/project-item-detail-view";
import {WorkspaceDataProvider,type WorkspaceRead} from "@/components/workspace-data-context";
import {OnlineForms as FormPreview,useOnlineReader,useVisitedDetail,onlineBusinessChanged} from "./online-business";
import {LocalDownloadStatus} from "./download-status";
import {ErrorNotice} from "@/components/error-notice";
import {PageLoading} from "@/components/page-loading";
import {readWorkspaceSnapshot,type WorkspaceKind,type WorkspaceReadonlySnapshot} from "@/lib/workspace-readonly";
import {LocalBackAction} from "./navigation-header";
import type {LocalAccount,TrackerPlatform} from "./platform";
import type {Project,ProjectItem} from "@/lib/types";
const Navigate=createContext<(path:string)=>void>(()=>{});
function LocalLink({href,onClick,children,...props}:ComponentProps<"a">&{href:string}){const navigate=useContext(Navigate);return <a {...props} href={href} onClick={e=>{onClick?.(e);if(!e.defaultPrevented){e.preventDefault();navigate(href);}}}>{children}</a>;}
function Screen({snapshot,kind,path}:{snapshot:WorkspaceReadonlySnapshot|null;kind:WorkspaceKind;path:string}){
 const url=useMemo(()=>new URL(path,"https://offline.invalid"),[path]);
 const id=Number(url.pathname.split("/")[2]),itemId=Number(url.pathname.split("/")[4]);
 const data=snapshot?.kind==="projects"?snapshot.data:undefined;
 const cachedProject=data?.projects.find(project=>project.id===id);
 const cachedItems=useMemo(()=>data?.items.filter(item=>item.projectId===id)??[],[data,id]);
 const cachedItem=cachedItems.find(item=>item.id===itemId);
 const partial=kind==="projects"&&!data?.complete&&Number.isSafeInteger(id)&&id>0;
 const projectRead=useVisitedDetail<Project>(partial&&!cachedProject?`/api/projects/${id}`:null,snapshot?.capturedAt);
 const project=cachedProject??projectRead.data;
 const itemsRead=useVisitedDetail<ProjectItem[]>(partial&&project&&!itemId&&!cachedProject?`/api/project-items?projectId=${id}`:null,snapshot?.capturedAt);
 const itemRead=useVisitedDetail<ProjectItem>(partial&&project&&Number.isSafeInteger(itemId)&&itemId>0&&!cachedItem?`/api/project-items/${itemId}`:null,snapshot?.capturedAt);
 if(kind==="tasks")return <TasksContent params={url.searchParams}/>;
 if(url.pathname==="/projects"&&data)return <ProjectsView initial={data.projects}/>;
 if(projectRead.busy||itemRead.busy||itemsRead.busy&&!cachedProject)return <PageLoading/>;
 if(!project)return <div className="page"><p>{projectRead.error??"Project not downloaded."}</p></div>;
 if(itemId){
  const item=cachedItem??itemRead.data;
  return item?.projectId===project.id?<ProjectItemDetailView key={item.id} project={project} initial={item} modules={cachedItems.map(row=>row.module)}/>:<div className="page"><p>{itemRead.error??"Item not downloaded."}</p></div>;
 }
 return <>{itemsRead.error&&<div className="page"><ErrorNotice>{itemsRead.error}</ErrorNotice></div>}<ProjectDetailView key={project.id} initialProject={project} initialItems={itemsRead.data??cachedItems}/></>;
}
export function ReadOnlyWorkspace({kind,account,platform}:{kind:WorkspaceKind;account:LocalAccount;platform:TrackerPlatform}){
 const [snapshot,setSnapshot]=useState<WorkspaceReadonlySnapshot|null>(null),[error,setError]=useState(""),[busy,setBusy]=useState(true),[path,setPath]=useState(useLocalInitialPath("/"+kind)),[attempt,setAttempt]=useState(0);
 useEffect(()=>{let alive=true,running=false;
  async function refresh(){if(running)return;running=true;if(alive)setBusy(true);try{const next=await platform.workspaceSnapshot(account,kind,true);if(alive&&next){setSnapshot(next);setError("");}}catch(e){if(alive)setError(e instanceof Error?e.message:"Download failed; previous data preserved");}finally{running=false;if(alive)setBusy(false);}}
  void platform.workspaceSnapshot(account,kind).then(value=>{if(alive)setSnapshot(value);}).catch(e=>{if(alive)setError(String(e));}).finally(()=>{if(alive)void refresh();});
  const stopPullRefresh=registerLocalRefresh(refresh);
  const active=(event:Event)=>{const detail=(event as CustomEvent).detail;if(event.type===onlineBusinessChanged&&detail?.accountId!==account.accountId)return;if(event.type===onlineBusinessChanged&&detail?.snapshotUpdated&&detail?.resource===kind){void platform.workspaceSnapshot(account,kind).then(value=>{if(alive&&value){setSnapshot(value);setError("");}}).catch(()=>{});return;}if(alive&&navigator.onLine)void refresh();};window.addEventListener(onlineBusinessChanged,active);window.addEventListener("online",active);window.addEventListener("evaorbit:native-active",active);return()=>{stopPullRefresh();alive=false;window.removeEventListener(onlineBusinessChanged,active);window.removeEventListener("online",active);window.removeEventListener("evaorbit:native-active",active);};
 },[account,platform,kind,attempt]);
 const read=useOnlineReader(useCallback<WorkspaceRead>(async(url,init)=>{if(!snapshot)throw new Error("Workspace not downloaded");return readWorkspaceSnapshot(snapshot,url,init);},[snapshot]));
  useWorkspaceScroll(path);
 function navigate(next:string){const u=new URL(next,"https://offline.invalid"),valid=kind==="tasks"?u.pathname==="/tasks":/^\/projects(?:\/[1-9][0-9]*(?:\/items\/[1-9][0-9]*)?)?$/.test(u.pathname);if(!valid||u.origin!=="https://offline.invalid"){setError("This page is not downloaded");return;}setPath(u.pathname+u.search);}
 const pathname=path.split("?")[0];
 const back=pathname===`/${kind}`?undefined:()=>navigate(pathname.includes("/items/")?pathname.split("/items/")[0]:"/projects");
 const title=kind[0].toUpperCase()+kind.slice(1);
 return <><LocalBackAction onBack={back}/>{error&&<ErrorNotice>{error}</ErrorNotice>}
  {!snapshot&&busy?<PageLoading title={title} englishTitle={title}/>:!snapshot&&pathname===`/${kind}`?<div className="page"><p>{title} has not been downloaded. Connect and refresh to make it available offline.</p></div>:<Navigate.Provider value={navigate}><WorkspaceDataProvider read={read} Link={LocalLink}><FormPreview><Screen snapshot={snapshot} kind={kind} path={path}/></FormPreview></WorkspaceDataProvider></Navigate.Provider>}
  <div className="page local-workspace-status"><LocalDownloadStatus module={title} capturedAt={snapshot?.capturedAt} busy={busy} error={error} complete={snapshot?.data.complete} refresh={()=>setAttempt(n=>n+1)}/></div>
 </>;
}
