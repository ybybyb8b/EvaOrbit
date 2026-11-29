import type { WeatherToday } from "./weather";

export type WarmthPreference = "cold" | "balanced" | "hot";
type Copy = readonly [string, string];
type Outfit = { summary: Copy; top: Copy; outer: Copy; bottom: Copy; shoes: Copy; accessories: Copy };
const outfits: Outfit[] = [
  { summary:["Warm layers, covered extremities","分层保暖，照顾手脚与颈部"], top:["Thermal base + wool sweater; keep the base layer dry.","保暖打底＋羊毛衫，贴身层保持干爽。"], outer:["Insulated down or padded coat with a wind-blocking shell.","厚羽绒或棉服，优先选择能挡风的外层。"], bottom:["Thermal leggings under lined trousers.","保暖裤打底，外穿加绒长裤。"], shoes:["Insulated closed shoes or boots with thick socks.","保暖包脚鞋或靴子，搭配厚袜。"], accessories:["Scarf, gloves and a hat covering the ears.","围巾、手套和护耳帽。"] },
  { summary:["A warm coat over a layered base","保暖内搭，搭配厚外套"], top:["Long-sleeve base with a medium-weight knit or fleece.","长袖打底，叠穿中厚针织或抓绒。"], outer:["Padded jacket, down jacket or a lined wool coat.","棉服、羽绒服或带里衬的厚呢外套。"], bottom:["Thick trousers; add a thermal layer for extended outdoor time.","厚长裤；长时间户外可加保暖打底。"], shoes:["Closed shoes or ankle boots with medium-to-thick socks.","包脚鞋或短靴，搭配中厚袜。"], accessories:["A light scarf; gloves if your hands tend to get cold.","薄围巾；手容易冷时带上手套。"] },
  { summary:["Long sleeves with a medium-weight jacket","长袖内搭，搭配中等厚度外套"], top:["Cotton long sleeves or a medium-weight knit; easy to layer.","棉质长袖或中薄针织，方便叠穿。"], outer:["A lined jacket, trench coat or medium-weight cardigan.","夹克、风衣或中等厚度开衫。"], bottom:["Regular-weight long trousers or a long skirt with tights.","常规厚度长裤，或长裙搭配打底袜。"], shoes:["Closed trainers or loafers with regular socks.","运动鞋或乐福鞋，搭配常规厚度袜子。"], accessories:["A light scarf is optional for a cold-sensitive neck.","颈部怕冷时可选配薄围巾。"] },
  { summary:["Light long sleeves, an easy-to-remove outer layer","轻薄长袖，外套方便穿脱"], top:["A thin cotton long-sleeve tee, shirt or fine knit.","薄棉长袖、衬衫或细针织，避免厚重内搭。"], outer:["A light cardigan or unlined jacket; remove it when warm.","薄开衫或无里衬外套，觉得热时随手脱下。"], bottom:["Light-to-regular trousers or a midi skirt.","薄至常规厚度长裤，或中长裙。"], shoes:["Breathable trainers or loafers with thin socks.","透气运动鞋或乐福鞋，搭配薄袜。"], accessories:["No extra warm accessories are usually needed.","一般不需要额外保暖配件。"] },
  { summary:["Breathable light layers","轻薄透气，减少叠穿"], top:["A cotton short-sleeve tee or a loose, light shirt.","棉质短袖或宽松薄衬衫，以透气为主。"], outer:["Usually optional; a thin layer works in cool indoor spaces.","通常无需外套；空调环境可备一件薄衬衫。"], bottom:["Light trousers, a skirt or shorts to suit your outing.","轻薄长裤、裙装或短裤，按出行场景选择。"], shoes:["Breathable shoes with thin socks, or suitable sandals.","透气鞋搭薄袜，或适合行程的凉鞋。"], accessories:["Keep accessories light and easy to remove.","配件尽量轻便，避免闷热。"] },
  { summary:["Loose, airy fabrics and minimal layers","宽松通风，尽量减少层数"], top:["A loose short-sleeve or sleeveless top in light cotton or linen.","轻薄棉麻短袖或无袖上衣，版型宽松通风。"], outer:["Skip heavy layers; use a loose thin cover if needed.","避免厚外套；有遮挡需要时选择宽松薄外搭。"], bottom:["Loose shorts, a skirt or airy, light trousers.","宽松短裤、裙装或通风的薄长裤。"], shoes:["Breathable footwear; avoid heavy, lined shoes.","选择透气鞋或凉鞋，避免厚重加绒鞋。"], accessories:["A light hat for sunny outdoor time.","晴天户外可配轻便遮阳帽。"] },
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
  if(rain||snow)take.push(copy([snow?"Water-resistant outer layer; keep gloves and socks dry.":"An umbrella or rain jacket for the current rain.",snow?"防水外层，注意手套与袜子保持干爽。":"当前有降水，带伞或轻便雨衣。"]));
  if(range&&(range.max-range.min>=6||range.min<actual-4))take.push(copy(["An extra removable layer for the lower end of today's temperature range.","当天温差或低温较明显，带一件便于穿脱的备用外搭。"]));
  if(!take.length)take.push(copy([adjusted<16?"Keep your outer layer handy when moving indoors and out.":"A light extra layer if you expect cool air-conditioned spaces.",adjusted<16?"室内外切换时，随手带好外套。":"行程包含较冷的空调环境时，可备一件薄外搭。"]));
  if(wind)notes.push(copy(["Wind is noticeable: prefer a wind-blocking outer layer and secure loose accessories.","当前风较大：外层优先挡风，固定好帽子和围巾。"]));
  notes.push(copy([adjusted<16?"For prolonged sitting or outdoor time, add a removable layer.":"For brisk walking, choose breathable fabrics and remove a layer if warm.",adjusted<16?"久坐或长时间户外，可增加一层方便穿脱的衣物。":"步行活动较多时，以透气为主，觉得热就及时减层。"]));
  return {
    summary:copy(outfit.summary),
    basis:copy([`${data.realtime.apparent_temperature==null?"Temperature":"Feels like"} ${Math.round(actual)}°C${range?` · today ${Math.round(range.min)}–${Math.round(range.max)}°C`:""}`,`${data.realtime.apparent_temperature==null?"气温":"体感"} ${Math.round(actual)}°C${range?` · 当天 ${Math.round(range.min)}～${Math.round(range.max)}°C`:""}`]),
    items:[
      {key:"top",label:copy(["Top","上衣"]),text:copy(outfit.top)},
      {key:"outer",label:copy(["Outer layer","外套"]),text:copy(outfit.outer)},
      {key:"bottom",label:copy(["Bottom","下装"]),text:copy(outfit.bottom)},
      {key:"shoes",label:copy(["Shoes & socks","鞋袜"]),text:rain||snow?copy([snow?"Water-resistant, grippy closed shoes with warm socks; avoid smooth soles.":"Water-resistant closed shoes with grippy soles; keep socks dry.",snow?"防水防滑包脚鞋，搭配保暖袜，避免光滑鞋底。":"防水包脚鞋配防滑鞋底，袜子保持干爽。"]):copy(outfit.shoes)},
      {key:"accessories",label:copy(["Accessories","配件"]),text:copy(outfit.accessories)},
      {key:"carry",label:copy(["Take along","随身"]),text:take.join(" ")},
    ],notes,
  };
}
