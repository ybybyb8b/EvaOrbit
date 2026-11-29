import assert from "node:assert/strict";
import {test} from "node:test";
import {weatherOutfit} from "./weather-outfit.ts";
import type {WeatherToday} from "./weather.ts";

const weather=(temperature:number,extra:Partial<WeatherToday["realtime"]>={}):WeatherToday=>({
  position:{latitude:31.23,longitude:121.47},capturedAt:"2026-11-29T04:00:00Z",timezone:"Asia/Shanghai",daily:null,dailyUnavailable:false,
  realtime:{status:"ok",temperature,skycon:"CLEAR_DAY",...extra},
});
test("outfits follow feels-like temperature and locally selected comfort",()=>{
  const data=weather(28,{apparent_temperature:19});
  const balanced=weatherOutfit(data,"balanced",false),cold=weatherOutfit(data,"cold",false),hot=weatherOutfit(data,"hot",false);
  assert.match(balanced.basis,/体感 19/);
  assert.match(balanced.items[0].text,/薄棉长袖/);
  assert.match(cold.items[0].text,/中薄针织/);
  assert.match(hot.items[0].text,/短袖/);
  assert.match(weatherOutfit(weather(20),"balanced",false).basis,/气温 20/);
  assert.equal(balanced.items.length,6);
});
test("rain, snow, wind and daily range modify actionable clothing details",()=>{
  const rain=weatherOutfit(weather(20,{skycon:"LIGHT_RAIN",wind:{speed:25,direction:90}}),"balanced",false,{min:10,max:23});
  assert.match(rain.items.find(item=>item.key==="shoes")!.text,/防水/);
  assert.match(rain.items.find(item=>item.key==="carry")!.text,/带伞/);
  assert.match(rain.items.find(item=>item.key==="carry")!.text,/备用外搭/);
  assert.match(rain.notes.join(" "),/挡风/);
  const snow=weatherOutfit(weather(-5,{skycon:"LIGHT_SNOW"}),"balanced",false);
  assert.match(snow.items.find(item=>item.key==="top")!.text,/保暖打底/);
  assert.match(snow.items.find(item=>item.key==="shoes")!.text,/保暖袜/);
  const dry=weatherOutfit(weather(20),"balanced",false);
  assert.doesNotMatch(JSON.stringify(dry),/下雨|带伞|今晚|明天/);
});
test("all temperature bands work in both languages without unavailable forecast",()=>{
  for(const temperature of [-15,0,8,16,22,28,40])for(const english of [true,false]){
    const result=weatherOutfit(weather(temperature),"balanced",english);
    assert.ok(result.summary.length>0);
    assert.ok(result.items.every(item=>item.label&&item.text));
    assert.ok(result.notes.length>0);
  }
});
