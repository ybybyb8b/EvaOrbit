import {createServer} from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';
const root=path.resolve('tmp/weather-preview');
await fs.mkdir(root,{recursive:true});
await fs.writeFile(path.join(root,'index.html'),`<!doctype html><html lang="zh-CN" data-design-theme="vintage" data-theme="default" data-mode="light"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"/><title>Home weather preview</title></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>`);
await fs.writeFile(path.join(root,'main.tsx'),`
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {HomePageView} from '@/components/home-page-view';
import {SpacesNavigation} from '@/components/app-navigation';
import {LocalNavigationProvider,LocalNavigationHeader} from '@/local-trackers/navigation-header';
import {DownloadStatusProvider,LocalDownloadStatus} from '@/local-trackers/download-status';
import {LocaleController} from '@/components/locale-controller';
import {BusinessRequestContext} from '@/components/business-request-context';
import '@/app/globals.css';
import '@/app/fonts.css';
import '@/app/vintage-theme.css';
import '@/local-trackers/style.css';
let counts={today:0,forecast:0,location:0},notify=()=>{},denied=false,fail=false;
const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
window.EvaOrbitNative={version:1,call:async(method)=>{
 if(method==='host.getInfo')return {ok:true,result:{methods:['location.current']}};
 if(method==='location.current'){counts.location++;notify();return denied?{ok:false,error:{code:'location_failed',message:'请在系统设置中允许定位，然后重试'}}:{ok:true,result:{latitude:31.2304,longitude:121.4737}};}
 return {ok:true,result:{}};
}};
const daily={status:'ok',temperature:[{date:day+'T00:00+08:00',min:17,max:22}],skycon:[{date:day+'T00:00+08:00',value:'CLEAR_DAY'}],astro:[{date:day+'T00:00+08:00',sunrise:{time:'06:28'},sunset:{time:'16:51'}}]};
const request=async(url)=>{const kind=url.includes('/forecast?')?'forecast':'today';counts[kind]++;notify();await new Promise(r=>setTimeout(r,350));if(fail)return Response.json({error:'天气暂不可用，请稍后重试'},{status:502});return Response.json(kind==='today'?{position:{latitude:31.2304,longitude:121.4737},capturedAt:new Date().toISOString(),timezone:'Asia/Shanghai',realtime:{status:'ok',temperature:20,skycon:'CLEAR_DAY',apparent_temperature:19,humidity:.56,wind:{speed:8.6,direction:135},air_quality:{aqi:{chn:32},pm25:18},precipitation:{local:{intensity:0}}},daily,dailyUnavailable:false}:{capturedAt:new Date().toISOString(),daily:{...daily,temperature:[0,1,2].map((v)=>({date:day.slice(0,8)+String(Number(day.slice(8))+v).padStart(2,'0')+'T00:00+08:00',min:17+v,max:22+v}))},hourly:{status:'ok',temperature:Array.from({length:24},(_,i)=>({datetime:new Date(Date.now()+i*3600000).toISOString(),value:20+i%3})),skycon:[]}});};
const capturedAt=new Date().toISOString();
const Link=({href,...props})=><a href={href} {...props}/>;
function Preview(){const [shown,setShown]=useState(true),[scope,setScope]=useState('weather-preview-v1'),[,update]=useState(0);notify=()=>update(v=>v+1);return <LocaleController localOnly defaults={{uiLanguage:'zh',englishFont:'ibm'}}><BusinessRequestContext.Provider value={request}><DownloadStatusProvider><LocalNavigationProvider><div className="local-shell local-signed-in app-shell"><main className="main-content"><div className="local-home"><LocalDownloadStatus module="Home" capturedAt={capturedAt} busy={false} refresh={()=>{}}/>{shown&&<HomePageView language='zh' cacheScope={scope}><div style={{padding:'24px 0',color:'var(--text-secondary)'}}>今日的生活，慢慢展开。</div></HomePageView>}</div><aside style={{margin:'48px 16px',fontSize:12,color:'var(--text-secondary)'}}><p>合成天气预览 · 不调用彩云接口</p><output>实况 {counts.today} · 预报 {counts.forecast} · 定位 {counts.location}</output><div><button onClick={()=>setShown(v=>!v)}>切换首页挂载</button><button onClick={()=>{denied=!denied;}}>切换定位拒绝</button><button onClick={()=>{fail=!fail;}}>切换接口失败</button><button onClick={()=>setScope('weather-preview-'+Date.now())}>切换测试账户</button></div></aside></main><SpacesNavigation pathname="/" LinkComponent={Link} renderTrigger={trigger=><LocalNavigationHeader spaces={trigger}/>}/></div></LocalNavigationProvider></DownloadStatusProvider></BusinessRequestContext.Provider></LocaleController>;}
createRoot(document.getElementById('root')).render(<React.StrictMode><Preview/></React.StrictMode>);
`);
const server=await createServer({configFile:false,root,publicDir:path.resolve('public'),resolve:{alias:{'@':path.resolve('src')}},esbuild:{jsx:'automatic'},define:{'process.env.EVAORBIT_TIME_ZONE':JSON.stringify('Asia/Shanghai')},server:{host:'127.0.0.1',port:4189,strictPort:true,fs:{allow:[process.cwd()]}},plugins:[{name:'strip-client',transform(code,id){if(/\.[jt]sx?$/.test(id))return code.replace(/^['"]use client['"];?/m,'');}}]});
await server.listen();console.log('Weather synthetic preview http://127.0.0.1:4189 pid='+process.pid);
async function close(){await server.close();process.exit(0);}process.on('SIGINT',close);process.on('SIGTERM',close);
