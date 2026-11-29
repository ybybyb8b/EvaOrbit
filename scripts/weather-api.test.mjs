import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';

test('Caiyun today never fetches future forecast; forecast is explicit and upstream failures stay safe',()=>{
  const result=spawnSync(process.execPath,['--experimental-loader',new URL('./typescript-test-loader.mjs',import.meta.url).href,'--input-type=module','-e',`
    import assert from 'node:assert/strict';
    import {getWeatherToday,getWeatherForecast} from './src/lib/services/weather.ts';
    process.env.CAIYUN_WEATHER_TOKEN='synthetic-test-token';
    const calls=[],position={latitude:31.23,longitude:121.47};
    let failDaily=false,failAll=false;
    globalThis.fetch=async url=>{
      calls.push(new URL(url));
      if(failAll)throw Error('upstream URL '+url);
      const kind=new URL(url).pathname.split('/').at(-1);
      if(failDaily&&kind==='daily')return new Response('{}',{status:403});
      const value=kind==='realtime'?{status:'ok',temperature:20,skycon:'CLEAR_DAY'}:kind==='daily'?{status:'ok',temperature:[{date:'2026-11-29T00:00+08:00',min:17,max:22}]}:{status:'ok',temperature:[{datetime:'2026-11-29T12:00+08:00',value:20}]};
      return Response.json({status:'ok',timezone:'Asia/Shanghai',result:{[kind]:value}});
    };
    const today=await getWeatherToday(position);
    assert.deepEqual(calls.map(url=>url.pathname.split('/').at(-1)),['realtime','daily']);
    assert.equal(calls[1].searchParams.get('dailysteps'),'1');
    assert.equal(today.daily.temperature[0].min,17);
    calls.length=0;
    await getWeatherForecast(position);
    assert.deepEqual(calls.map(url=>url.pathname.split('/').at(-1)),['hourly','daily']);
    assert.equal(calls[0].searchParams.get('hourlysteps'),'24');
    assert.equal(calls[1].searchParams.get('dailysteps'),'3');
    failDaily=true;
    const partial=await getWeatherToday(position);
    assert.equal(partial.realtime.temperature,20);assert.equal(partial.daily,null);assert.equal(partial.dailyUnavailable,true);
    failAll=true;
    await assert.rejects(getWeatherToday(position),error=>!error.message.includes('synthetic-test-token'));
    delete process.env.CAIYUN_WEATHER_TOKEN;
    await assert.rejects(getWeatherToday(position),error=>error.status===503);
  `],{encoding:'utf8',windowsHide:true});
  assert.equal(result.status,0,result.stderr);
});
