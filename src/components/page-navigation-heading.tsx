"use client";
import {createContext,useCallback,useContext,useMemo,useState,useSyncExternalStore,useEffect,useId,useLayoutEffect,useRef,type ReactNode} from 'react';
import {createPortal} from 'react-dom';
import {useUiCopyScope} from './ui-copy-scope';
type Slot='mobileTitle'|'mobileActions'|'desktopTitle'|'desktopActions';
type Targets=Partial<Record<Slot,HTMLElement|null>>;
type Back={id:string;callback:()=>void};
const Context=createContext<{targets:Targets;register:(key:Slot,node:HTMLElement|null)=>void;back:(()=>void)|null;registerBack:(action:Back)=>()=>void}|null>(null);
const subscribe=(changed:()=>void)=>{const media=window.matchMedia('(max-width:720px)');media.addEventListener('change',changed);return()=>media.removeEventListener('change',changed);};
export function PageNavigationProvider({children}:{children:ReactNode}){
  const [targets,setTargets]=useState<Targets>({});
  const register=useCallback((key:Slot,node:HTMLElement|null)=>setTargets(current=>current[key]===node?current:{...current,[key]:node}),[]);
  const [back,setBack]=useState<Back|null>(null);
  const registerBack=useCallback((action:Back)=>{setBack(action);return()=>setBack(current=>current===action?null:current);},[]);
  const value=useMemo(()=>({targets,register,back:back?.callback??null,registerBack}),[targets,register,back,registerBack]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function PageNavigationSlot({kind,desktop=false}:{kind:'title'|'actions';desktop?:boolean}){
  const context=useContext(Context),register=context?.register;
  const key:Slot=`${desktop?'desktop':'mobile'}${kind==='title'?'Title':'Actions'}`;
  const ref=useCallback((node:HTMLDivElement|null)=>register?.(key,node),[register,key]);
  return <div ref={ref} className={`page-navigation-${kind}`} data-page-navigation-slot={key}/>;
}
function useTarget(kind:'Title'|'Actions'){
  const context=useContext(Context),mobile=useSyncExternalStore(subscribe,()=>window.matchMedia('(max-width:720px)').matches,()=>false);
  return context?.targets[`${mobile?'mobile':'desktop'}${kind}`]??null;
}
export function PageTitle({children,className}:{children:ReactNode;className?:string}){
  const target=useTarget('Title');
  const title=<h1 className={`compact-page-title${!target&&className?' '+className:''}`} title={typeof children==='string'?children:undefined}>{children}</h1>;
  return target?createPortal(title,target):title;
}
export function PageNavigationActions({children}:{children:ReactNode}){
  const target=useTarget('Actions'),copy=useUiCopyScope<HTMLDivElement>();return target?createPortal(<div ref={copy} className="page-navigation-actions-content">{children}</div>,target):children;
}
export function usePageTitleInNavigation(){return Boolean(useTarget('Title'));}

export function usePageNavigationBack(){return useContext(Context)?.back??null;}
export function PageNavigationBackAction({onBack}:{onBack:(()=>void)|null}){
  const register=useContext(Context)?.registerBack,id=useId(),latest=useRef(onBack),active=Boolean(onBack);
  useLayoutEffect(()=>{latest.current=onBack;});
  useEffect(()=>active?register?.({id,callback:()=>latest.current?.()}):undefined,[active,id,register]);return null;
}
