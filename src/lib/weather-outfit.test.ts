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
  assert.match(cold.items[0].text,/薄羊毛衫/);
  assert.match(hot.items[0].text,/短袖/);
  assert.match(weatherOutfit(weather(20),"balanced",false).basis,/气温 20/);
  assert.equal(balanced.items.length,6);
});
test("rain, snow, wind and daily range modify actionable clothing details",()=>{
  const rain=weatherOutfit(weather(20,{skycon:"LIGHT_RAIN",wind:{speed:25,direction:90}}),"balanced",false,{min:10,max:23});
  assert.match(rain.items.find(item=>item.key==="shoes")!.text,/防水/);
  assert.match(rain.items.find(item=>item.key==="carry")!.text,/折叠伞/);
  assert.match(rain.items.find(item=>item.key==="carry")!.text,/针织开衫/);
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

test("garment and carry recommendations stay Chinese at every band in either UI language",()=>{
  for(const temperature of [-10,0,5,8,13,16,19,22,27,28,35]){
    for(const preference of ["cold","balanced","hot"] as const){
      for(const skycon of ["CLEAR_DAY","CLOUDY","LIGHT_RAIN","LIGHT_SNOW"]){
        const data=weather(temperature,{skycon,wind:{speed:25,direction:90}});
        const chinese=weatherOutfit(data,preference,false,{min:temperature-4,max:temperature+3});
        const english=weatherOutfit(data,preference,true,{min:temperature-4,max:temperature+3});
        assert.deepEqual(english.items.map(item=>item.text),chinese.items.map(item=>item.text));
        assert(english.items.every(item=>/[\u4e00-\u9fff]/.test(item.text)&&!/[a-z]/i.test(item.text)));
        assert.equal(english.items[0].label,"Top");
        assert.equal(chinese.items[0].label,"上衣");
        assert.match(english.basis,/Temperature/);
        assert.match(chinese.basis,/气温/);
      }
    }
  }
});
