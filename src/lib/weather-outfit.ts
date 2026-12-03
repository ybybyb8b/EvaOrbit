import type { WeatherToday } from "./weather";

export type WarmthPreference = "cold" | "balanced" | "hot";
type Copy = readonly [string, string];
type Outfit = { summary: Copy; top: string; outer: string; bottom: string; shoes: string; accessories: string };
const outfits: Outfit[] = [
  { summary:["Warm layers, covered extremities","分层保暖，照顾手脚与颈部"], top:"保暖打底衫＋羊毛衫，贴身层保持干爽。", outer:"中长款羽绒服或厚夹棉外套，选能挡风的面料。", bottom:"保暖秋裤打底，外穿加绒长裤。", shoes:"保暖短靴或加绒运动鞋，搭配羊毛厚袜。", accessories:"羊毛围巾、保暖手套和护耳针织帽。" },
  { summary:["A warm coat over a layered base","保暖内搭，搭配厚外套"], top:"长袖保暖内衣，叠穿羊毛衫或抓绒套头衫。", outer:"薄夹棉外套、轻薄羽绒服或带里衬的羊毛外套。", bottom:"厚棉长裤或灯芯绒长裤；长时间户外可加保暖秋裤。", shoes:"运动鞋或短靴，搭配厚棉袜。", accessories:"薄羊毛围巾；手容易冷时带上针织手套。" },
  { summary:["Long sleeves with a medium-weight jacket","长袖内搭，搭配中等厚度外套"], top:"棉质长袖衫或薄羊毛衫，方便叠穿。", outer:"薄夹棉外套、带里衬风衣或羊毛针织开衫。", bottom:"棉质长裤、牛仔裤，或长裙搭配打底袜。", shoes:"运动鞋或乐福鞋，搭配棉袜。", accessories:"颈部怕冷时可选配薄围巾。" },
  { summary:["Light long sleeves, an easy-to-remove outer layer","轻薄长袖，外套方便穿脱"], top:"薄棉长袖衫、衬衫或薄针织衫，避免厚重内搭。", outer:"薄针织开衫或无夹棉牛仔夹克，觉得热时随手脱下。", bottom:"薄棉长裤、无加绒牛仔裤或中长裙。", shoes:"透气运动鞋或乐福鞋，搭配薄棉袜。", accessories:"一般不需要额外保暖配件。" },
  { summary:["Breathable light layers","轻薄透气，减少叠穿"], top:"宽松棉质短袖或薄棉麻衬衫，以透气为主。", outer:"通常无需外套；空调环境可备薄衬衫或薄针织开衫。", bottom:"薄棉麻长裤、半身裙或短裤，按出行场景选择。", shoes:"网面运动鞋搭薄棉袜，或适合行程的凉鞋。", accessories:"随身配件以轻便为主，避免闷热。" },
  { summary:["Loose, airy fabrics and minimal layers","宽松通风，尽量减少层数"], top:"轻薄棉麻短袖或无袖上衣，版型宽松通风。", outer:"避免厚外套；需要遮阳时，选宽松薄防晒衬衫。", bottom:"宽松短裤、半身裙或透气薄麻长裤。", shoes:"网面运动鞋或凉鞋，避免厚重加绒鞋。", accessories:"晴天户外可配轻便遮阳帽。" },
];

/** Pure local rules: never fetch weather, infer future rain, or call a model. */
export function weatherOutfit(data: WeatherToday, preference: WarmthPreference, english: boolean, range?: {min:number;max:number}) {
  const copy=(value:Copy)=>value[english?0:1];
  const actual=data.realtime.apparent_temperature??data.realtime.temperature;
  const adjusted=actual+(preference==="cold"?-4:preference==="hot"?4:0);
  const band=[0,8,16,22,28].findIndex(limit=>adjusted<limit);
  const outfit=outfits[band===-1?5:band];
  const snow=data.realtime.skycon.includes("SNOW");
  const rain=data.realtime.skycon.includes("RAIN")||(data.realtime.precipitation?.local?.intensity??0)>0;
  const wind=(data.realtime.wind?.speed??0)>=20||data.realtime.skycon==="WIND";
  const take: string[]=[],notes:string[]=[];
  if(rain||snow)take.push(snow?"防水防风外套，注意保暖手套与厚袜保持干爽。":"当前有降水，带折叠伞或轻便雨衣。");
  if(range&&(range.max-range.min>=6||range.min<actual-4))take.push("当天温差或低温较明显，备一件针织开衫，低温选羊毛款、暖和时选薄棉款，方便穿脱。");
  if(!take.length)take.push(adjusted<16?"室内外切换时，随手带好当天所选的外套。":"行程包含较冷的空调环境时，可备一件薄针织开衫。");
  if(wind)notes.push(copy(["Wind is noticeable: prefer a wind-blocking outer layer and secure loose accessories.","当前风较大：外层优先挡风，固定好帽子和围巾。"]));
  notes.push(copy([adjusted<16?"For prolonged sitting or outdoor time, add a removable layer.":"For brisk walking, choose breathable fabrics and remove a layer if warm.",adjusted<16?"久坐或长时间户外，可增加一层方便穿脱的衣物。":"步行活动较多时，以透气为主，觉得热就及时减层。"]));
  return {
    summary:copy(outfit.summary),
    basis:copy([`${data.realtime.apparent_temperature==null?"Temperature":"Feels like"} ${Math.round(actual)}°C${range?` · today ${Math.round(range.min)}–${Math.round(range.max)}°C`:""}`,`${data.realtime.apparent_temperature==null?"气温":"体感"} ${Math.round(actual)}°C${range?` · 当天 ${Math.round(range.min)}～${Math.round(range.max)}°C`:""}`]),
    items:[
      {key:"top",label:copy(["Top","上衣"]),text:outfit.top},
      {key:"outer",label:copy(["Outer layer","外套"]),text:outfit.outer},
      {key:"bottom",label:copy(["Bottom","下装"]),text:outfit.bottom},
      {key:"shoes",label:copy(["Shoes & socks","鞋袜"]),text:rain||snow?(snow?"防水防滑短靴，搭配羊毛保暖袜，避免光滑鞋底。":"防水低帮运动鞋，选防滑鞋底，袜子保持干爽。"):outfit.shoes},
      {key:"accessories",label:copy(["Accessories","配件"]),text:outfit.accessories},
      {key:"carry",label:copy(["Take along","随身"]),text:take.join(" ")},
    ],notes,
  };
}
