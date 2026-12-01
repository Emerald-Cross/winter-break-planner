import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {bestOverlap} from '../public/dates.js';
function fixture() {
  const context=vm.createContext({console,SpreadsheetApp:{flush(){}},Utilities:{DigestAlgorithm:{SHA_256:1},Charset:{UTF_8:1},computeDigest:(_,s)=>[...createHash('sha256').update(s).digest()]}});
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs',import.meta.url),'utf8'),context);
  function sheet(){const rows=[['headers']];return {rows,getLastRow:()=>rows.length,getRange:(r,c,n)=>({getValues:()=>rows.slice(r-1,r-1+n),setValues:v=>{rows[r-1]=v[0]}}),appendRow:r=>rows.push(r)};}
  return {context,db:{responses:sheet(),suggestions:sheet()}};
}
const response={token:'a'.repeat(64),firstName:'Matt',lastName:'Private',phone:'Private',groupChat:'Yes',chat:'Text',invite:'Private',dates:['2026-12-18'],activities:[],places:[],contributions:[]};
test('response updates preserve identity and public state excludes private fields',()=>{
  const {context:c,db}=fixture();c.saveResponse_(db,response);c.saveResponse_(db,{...response,dates:['2026-12-19']});
  assert.equal(db.responses.rows.length,2);assert.equal(c.state_(db).total,1);
  assert.equal(c.state_(db).people[0].dates[0],'2026-12-19');assert(!JSON.stringify(c.state_(db)).includes('Private'));
  assert.notEqual(db.responses.rows[1][0],response.token);
  c.saveResponse_(db,{...response,token:'b'.repeat(64)});assert.equal(c.state_(db).total,2);
});
test('suggestions deduplicate and contribute votes only after saving a response',()=>{
  const {context:c,db}=fixture();c.addSuggestion_(db,{category:'activities',label:'Walk'});c.addSuggestion_(db,{category:'activities',label:'walk'});
  assert.equal(db.suggestions.rows.length,2);assert.equal(c.state_(db).counts.activities.Walk,0);
  c.saveResponse_(db,{...response,activities:['Walk']});assert.equal(c.state_(db).counts.activities.Walk,1);
  c.addSuggestion_(db,{category:'places',label:'=SUM(1,2)'});assert.equal(db.suggestions.rows[2][1][0],'"');
});
test('invalid dates, choices, and tokens cannot change stored responses',()=>{
  const {context:c,db}=fixture();
  for(const date of ['2026-12-13','2026-12-24','2026-12-25','2027-01-06','2026-12-32']) assert.throws(()=>c.saveResponse_(db,{...response,dates:[date]}));
  assert.throws(()=>c.saveResponse_(db,{...response,activities:['Unknown']}));assert.throws(()=>c.tokenHash_('short'));
  assert.equal(db.responses.rows.length,1);assert.equal(c.allowedDate_('2027-01-05'),true);
});
test('best overlap requires the same people to be free all three days',()=>{
  const result=bestOverlap([{dates:['2026-12-18','2026-12-19','2026-12-20']},{dates:['2026-12-20','2026-12-21','2026-12-22']}]);
  assert.deepEqual(result,{dates:['2026-12-18','2026-12-19','2026-12-20'],count:1});
});
