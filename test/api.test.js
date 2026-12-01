import {test} from 'node:test';
import assert from 'node:assert/strict';
import {api,ENDPOINT} from '../public/api.js';
test('Apps Script transport and browser identity',async(t)=>{
  let stored=null,request;
  t.mock.method(globalThis,'fetch',async(url,options)=>{request={url:new URL(url),options};return {ok:true,json:async()=>({ok:true,saved:true})};});
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>stored,setItem:(_,value)=>{stored=value}}});
  t.after(()=>delete globalThis.localStorage);
  await api('state');assert.equal(request.url.origin,new URL(ENDPOINT).origin);assert.equal(request.url.searchParams.get('action'),'state');assert.equal(request.options.credentials,'omit');
  await api('response',{firstName:'Matt'});const first=JSON.parse(request.options.body);
  assert.equal(first.action,'response');assert.equal(first.firstName,'Matt');assert(first.token.length>=40);
  assert.equal(request.options.headers['Content-Type'],'text/plain;charset=UTF-8');assert(!request.url.href.includes(first.token));
  await api('me');assert.equal(JSON.parse(request.options.body).token,first.token);
  await api('suggestions',{category:'places',label:'Lake'});assert.equal(JSON.parse(request.options.body).token,undefined);
});
test('HTTP 200 application errors and invalid responses are reported',async(t)=>{
  t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({ok:false,error:'Run setup first'})}));
  await assert.rejects(api('state'),/Run setup first/);
  globalThis.fetch=async()=>({ok:true,json:async()=>{throw Error('HTML login screen')}});
  await assert.rejects(api('state'),/service is unavailable/);
});
