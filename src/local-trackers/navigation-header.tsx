import {createContext,useCallback,useContext,useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {PageNavigationProvider,PageNavigationSlot} from "@/components/page-navigation-heading";
import {NavigationBackControl} from "@/components/navigation-back-control";
import {DownloadStatusButton} from "./download-status";
type Action={back:()=>void};
const Context=createContext<{action:Action|null;register:(action:Action)=>()=>void;fallback?:()=>void}|null>(null);
export function LocalNavigationProvider({children,fallback}:{children:ReactNode;fallback?:()=>void}){
 const [action,setAction]=useState<Action|null>(null);
 const register=useCallback((next:Action)=>{setAction(next);return()=>setAction(current=>current===next?null:current);},[]);
 useEffect(()=>{
  const canBack=()=>Boolean(action?.back??fallback)&&!document.querySelector('[role="dialog"][aria-modal="true"]');
  const start=(event:Event)=>{if(canBack())event.preventDefault();};
  const back=(event:Event)=>{
   // Keep form drafts and the open navigation drawer in their current layer.
   if(!canBack())return;
   (action?.back??fallback)?.();
   event.preventDefault();
  };
  window.addEventListener("evaorbit:native-back-start",start);
  window.addEventListener("evaorbit:native-back",back);
  return()=>{window.removeEventListener("evaorbit:native-back-start",start);window.removeEventListener("evaorbit:native-back",back);};
 },[action,fallback]);
 return <Context.Provider value={{action,register,fallback}}><PageNavigationProvider>{children}</PageNavigationProvider></Context.Provider>;
}
// A page declares its destination; only the shell renders a back button.
export function LocalBackAction({onBack}:{onBack:(()=>void)|undefined}){
 const register=useContext(Context)?.register,latest=useRef(onBack),active=Boolean(onBack);
 useLayoutEffect(()=>{latest.current=onBack;});
 useEffect(()=>active?register?.({back:()=>latest.current?.()}):undefined,[register,active]);return null;
}
export function LocalDesktopBack(){const value=useContext(Context),onBack=value?.action?.back??value?.fallback;return <header className="desktop-page-navigation">{onBack&&<NavigationBackControl onClick={onBack}/>}{onBack&&<><PageNavigationSlot kind="title" desktop/><PageNavigationSlot kind="actions" desktop/></>}<DownloadStatusButton/></header>;}
export function LocalBackButton(){const value=useContext(Context),onBack=value?.action?.back??value?.fallback;return onBack?<NavigationBackControl onClick={onBack}/>:null;}
export function LocalNavigationHeader({spaces}:{spaces:ReactNode}){
 const value=useContext(Context),onBack=value?.action?.back??value?.fallback,header=useRef<HTMLElement>(null);
 useEffect(()=>{const update=()=>header.current?.style.setProperty("--header-opacity",String(Math.min(1,Math.max(0,window.scrollY/80))));update();window.addEventListener("scroll",update,{passive:true});return()=>window.removeEventListener("scroll",update);},[]);
 return <><header ref={header} className="mobile-global-header">{onBack?<><NavigationBackControl onClick={onBack}/><PageNavigationSlot kind="title"/><PageNavigationSlot kind="actions"/></>:<div className="home-header-leading" data-home-weather-slot/>}<div className="local-header-actions"><DownloadStatusButton/>{spaces}</div></header></>;
}
