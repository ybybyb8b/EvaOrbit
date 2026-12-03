// Synthetic data only: renders the actual shared Home components without an account.
import {createServer} from "vite";
import fs from "node:fs/promises";
import path from "node:path";
const root = path.resolve("tmp/heads-up-preview");
await fs.mkdir(root, {recursive:true});
await fs.writeFile(path.join(root,"index.html"), `<!doctype html><html lang="zh-CN" data-design-theme="vintage" data-theme="default" data-mode="light"><head><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Heads-up · synthetic Home preview</title></head><body><div id="root"></div><script type="module" src="/main.tsx"></script></body></html>`);
await fs.writeFile(path.join(root,"main.tsx"), `
import React,{useState} from 'react';
import {createRoot} from 'react-dom/client';
import {HomePageView} from '@/components/home-page-view';
import {HomeCalendarTimeline} from '@/components/home-calendar-timeline';
import {LocaleController} from '@/components/locale-controller';
import {buildHomeHeadsUp} from '@/lib/home-heads-up';
import {calculateLimitStatus} from '@/lib/nutrition';
import {dateInEvaOrbit} from '@/lib/time';
import '@/app/globals.css';
import '@/app/fonts.css';
import '@/app/vintage-theme.css';
const today=dateInEvaOrbit();
const dateIn=(days)=>new Date(Date.parse(today)+days*86400000).toISOString().slice(0,10);
const limit={id:1,name:'奶茶',targetType:'milk_tea',period:'monthly',limitValue:5,enabled:true};
const subscription={id:2,name:'Notion Plus',status:'active',mode:'manual',autoRenew:false,reminderEnabled:true,reminderDaysBefore:3,expiresOn:dateIn(2),nextRenewalOn:dateIn(2),latestPayment:{amountMinor:6800,currency:'CNY'},currency:'CNY'};
const summary={month:today.slice(0,7),days:{},periods:[]};
const base={date:today,events:[],tasks:[{id:1,title:'Household · 猫砂盆清洁',completed:false,dueDate:today,dueTime:null,priority:'medium'}],meals:[],journal:[],sleep:null,activities:[],activityRecords:[],calendarInterpretation:{categories:[],rules:[]}};
const Link=({href,...props})=><a {...props} href={href}/>;
function Preview(){
 const [count,setCount]=useState(4),[showSubscription,setShowSubscription]=useState(true),[english,setEnglish]=useState(false),[destination,setDestination]=useState('');
 const headsUp=buildHomeHeadsUp([calculateLimitStatus(limit,Array.from({length:count},()=>({drinkType:'milk_tea',name:'奶茶'})))],showSubscription?[subscription]:[],today);
 const day={...base,headsUp};
 const read=async(_scope,url)=>url.includes('timeline?')?{...summary,month:new URL(url,'https://preview.invalid').searchParams.get('month')}:{...day,date:new URL(url,'https://preview.invalid').searchParams.get('date')};
 const dataSource={read,save:async()=>{}};
 const PreviewLink=({href,...props})=><a {...props} href={href} onClick={e=>{e.preventDefault();setDestination(href);}}/>;
 return <LocaleController localOnly defaults={{uiLanguage:'zh-CN',englishFont:'ibm'}}><main className="main-content" style={{maxWidth:1000,margin:'0 auto'}}><HomePageView language={english?'en':'zh-CN'}><HomeCalendarTimeline initialDay={day} initialSummary={summary} dueItems={[]} cacheScope="heads-up-preview" language={english?'en':'zh-CN'} dataSource={dataSource} LinkComponent={PreviewLink}/></HomePageView><aside style={{margin:'48px 24px',padding:16,background:'var(--surface-soft)',borderRadius:16,fontSize:13}}><p>合成数据预览 · 非真实账户</p><div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{[0,3,4,5,6].map(n=><button key={n} onClick={()=>setCount(n)}>{n} 杯</button>)}<button onClick={()=>setShowSubscription(v=>!v)}>切换订阅提醒</button><button onClick={()=>setEnglish(v=>!v)}>切换语言</button><button onClick={()=>document.documentElement.dataset.mode=document.documentElement.dataset.mode==='dark'?'light':'dark'}>切换深色</button><button onClick={()=>document.documentElement.dataset.vintageColorway=document.documentElement.dataset.vintageColorway==='oat-plum'?'mauve-ivory':'oat-plum'}>切换配色</button></div><output>{destination}</output></aside></main></LocaleController>;
}
createRoot(document.getElementById('root')).render(<Preview/>);
`);
const server = await createServer({configFile:false,root,publicDir:path.resolve("public"),resolve:{alias:{"@":path.resolve("src")}},esbuild:{jsx:"automatic"},define:{"process.env.EVAORBIT_TIME_ZONE":JSON.stringify("Asia/Shanghai")},server:{host:"127.0.0.1",port:4191,strictPort:true,fs:{allow:[process.cwd()]}},plugins:[{name:"strip-client",transform(code,id){if(/\.[jt]sx?$/.test(id))return code.replace(/^["']use client["'];?/m,"");}}]});
await server.listen();
console.log(`Heads-up synthetic preview http://127.0.0.1:4191 pid=${process.pid}`);
async function close(){await server.close();process.exit(0);}
process.on("SIGINT",close);process.on("SIGTERM",close);
