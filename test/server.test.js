import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.js';
import {dates,selectable,bestOverlap} from '../public/dates.js';
const response={firstName:'James',lastName:'Private',phone:'555-1234',groupChat:'Yes',chat:'WhatsApp',invite:'Private friend',dates:['2026-12-20','2026-12-21','2026-12-22'],activities:['Food'],places:[],contributions:[]};
async function start(dataDir){const server=createApp({dataDir});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));return {server,url:`http://127.0.0.1:${server.address().port}`};}
async function stop(server){const done=new Promise(resolve=>server.close(resolve));server.closeAllConnections();await done;}
test('calendar has four full weeks and excludes exactly the requested dates',()=>{
  assert.equal(dates.length,28);assert.equal(dates[0].iso,'2026-12-13');assert.equal(dates.at(-1).iso,'2027-01-09');assert.equal(selectable.size,17);
  for(const day of ['2026-12-13','2026-12-17','2026-12-24','2026-12-25','2027-01-06','2027-01-09'])assert.equal(selectable.has(day),false);
  assert.equal(selectable.has('2027-01-05'),true);
});
test('three-day overlap uses the same people on every date, not summed daily totals',()=>{
  const people=[{dates:['2026-12-18','2026-12-19']},{dates:['2026-12-19','2026-12-20']},{dates:['2026-12-26','2026-12-27','2026-12-28']}];
  assert.deepEqual(bestOverlap(people),{dates:['2026-12-26','2026-12-27','2026-12-28'],count:1});
  assert.equal(bestOverlap([{dates:['2026-12-23','2026-12-24','2026-12-25']}]),null);
});
test('shared suggestions, private edits, validation, SSE and persistence',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'winter-test-'));let app=await start(dir);
  const request=async(path,body,cookie)=>fetch(app.url+'/api/'+path,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(cookie?{cookie}:{})},...(body?{body:JSON.stringify(body)}:{})});
  try{
    let result=await request('state');const cookie=result.headers.get('set-cookie').split(';')[0];const state=await result.json();
    assert.equal(state.total,0);assert.ok(state.options.activities.includes('Food')===false);
    // Add suggestion immediately; no response submission is needed.
    result=await request('suggestions',{category:'activities',label:' Stargazing '},cookie);assert.equal(result.status,201);
    result=await request('suggestions',{category:'activities',label:'stargazing'},cookie);assert.equal(result.status,200);assert.equal((await result.json()).label,'Stargazing');
    result=await request('state');assert.equal((await result.json()).options.activities.filter(x=>x==='Stargazing').length,1);
    const body={...response,activities:['Stargazing']};
    const abort=new AbortController();const events=await fetch(app.url+'/api/events',{headers:{cookie},signal:abort.signal});const reader=events.body.getReader();await reader.read();
    const message=reader.read();result=await request('response',body,cookie);assert.equal(result.status,200);
    const event=await Promise.race([message,new Promise((_,reject)=>{const timer=setTimeout(()=>reject(Error('No live update')),2000);timer.unref();})]);assert.match(new TextDecoder().decode(event.value),/event: update/);abort.abort();
    result=await request('state');const publicState=await result.json();assert.equal(publicState.total,1);assert.equal(publicState.counts.activities.Stargazing,1);assert.deepEqual(publicState.people,[{firstName:'James',dates:body.dates}]);
    assert.doesNotMatch(JSON.stringify(publicState),/555-1234|Private|winter_session/);
    assert.equal((await (await request('me')).json()).response,null);
    assert.equal((await (await request('me',null,cookie)).json()).response.phone,'555-1234');
    result=await request('response',{...body,dates:['2026-12-24']},cookie);assert.equal(result.status,400);
    result=await request('response',{...body,activities:['invented']},cookie);assert.equal(result.status,400);
    result=await request('suggestions',{category:'__proto__',label:'bad'},cookie);assert.equal(result.status,400);
    result=await fetch(app.url+'/api/response',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://unrelated.example'},body:JSON.stringify(body)});assert.equal(result.status,403);
    result=await request('response',{...body,firstName:'Zach',dates:['2026-12-21']},cookie);assert.equal(result.status,200);
    assert.equal((await (await request('state')).json()).total,1);
    await stop(app.server);app=await start(dir);
    const restored=await (await request('me',null,cookie)).json();assert.equal(restored.response.firstName,'Zach');assert.equal((await (await request('state')).json()).options.activities.includes('Stargazing'),true);
    result=await fetch(app.url+'/');assert.equal(result.status,200);assert.match(result.headers.get('content-security-policy'),/frame-ancestors 'none'/);
    assert.equal((await fetch(app.url+'/server.js')).status,404);
  } finally {await stop(app.server);rmSync(dir,{recursive:true,force:true});}
});
