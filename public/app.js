import {dates,bestOverlap} from './dates.js';
import {api} from './api.js';
const $ = s => document.querySelector(s);
const form=$('#planner');
let state, selected = new Set(), maybe = new Set(), dirty=false, saved=false;
const questionLabels={activities:'What to do',places:'Where to go?',contributions:'What can you PITCH IN'};
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderOptions() {
  for(const category of Object.keys(state.options)) {
    const container=$('#'+category+'-options');
    const existing=new Map([...container.querySelectorAll('input')].map(input=>[input.value,input]));
    for(const label of state.options[category]) {
      if(existing.has(label)) {
        existing.get(label).parentElement.querySelector('.vote-count').textContent=state.counts[category][label] || '';
        continue;
      }
      const wrapper=document.createElement('label');wrapper.className='choice';
      const input=document.createElement('input');input.type=category==='chat'?'radio':'checkbox';input.name=category;input.value=label;
      const text=document.createElement('span');text.textContent=label;
      const count=document.createElement('span');count.className='vote-count';count.textContent=state.counts[category][label] || '';count.title='Saved responses';
      wrapper.append(input,text,count);container.append(wrapper);
    }
  }
}
function renderCalendar(){
 const focused=document.activeElement?.dataset.date;
 const best=bestOverlap(state.people);
 const peak=Math.max(1,...dates.filter(d=>!d.blocked).map(d=>state.people.filter(p=>p.dates.includes(d.iso)||(p.maybeDates||[]).includes(d.iso)).length));
 $('#days').innerHTML=dates.map(d=>{
 const yes=state.people.filter(p=>p.dates.includes(d.iso));
 const no=state.people.filter(p=>!p.dates.includes(d.iso)&&(p.maybeDates||[]).includes(d.iso));
 const total=yes.length+no.length;
 const local=selected.has(d.iso)||maybe.has(d.iso);
 const weight=1+4*total/peak;
 const bar=total?'<span class="attendance-bar" aria-hidden="true" style="--weight:'+weight+'px">'+(yes.length?'<i style="width:'+100*yes.length/total+'%"></i>':'')+(no.length?'<i class="maybe-segment" style="width:'+100*no.length/total+'%"></i>':'')+'</span>':'';
 const tip=total?'<span class="tooltip" aria-hidden="true">'+(yes.length?'Available: '+yes.map(p=>escape(p.firstName)).join(', '):'')+(yes.length&&no.length?'<br>':'')+(no.length?'Maybe: '+no.map(p=>escape(p.firstName)).join(', '):'')+'</span>':'';
 return '<button type="button" class="day '+(d.blocked?'blocked':'')+' '+(selected.has(d.iso)?'local local-available':maybe.has(d.iso)?'local local-maybe':'')+'" data-date="'+d.iso+'" '+(d.blocked?'disabled':'')+' aria-pressed="'+local+'" aria-label="'+d.iso+', '+yes.length+' available, '+no.length+' maybe"><span class="day-top"><span><span class="month">'+d.month+'</span> '+d.day+'</span>'+' '+'</span>'+(d.blocked?'<span class="blocked-label">'+d.blocked+'</span>':bar+tip)+'</button>';
 }).join('');
 if(focused) document.querySelector('[data-date="'+focused+'"]')?.focus({preventScroll:true});
 $('#response-count').textContent=state.total+' responses';
 $('#best-overlap').textContent=best?'Best 3-day overlap: '+best.count:'';
}
function markDirty(){dirty=true;$('#save-status').textContent='';$('#save').disabled=!form.elements.firstName.value.trim();}
for(const [index,[key,label]] of Object.entries(Object.entries(questionLabels))) {
  const section=document.createElement('section');section.className='card';
  section.innerHTML=`<div class="section-top"><span class="number">0${Number(index)+3}</span><span>${key==='contributions'?'MAKE IT HAPPEN':'SHARE YOUR IDEAS'}</span></div><fieldset><legend class="question">${label}</legend><div id="${key}-options" class="options"></div><div class="add-row"><input id="${key}-other" aria-label="Other: ${label}" placeholder="Other…" maxlength="100"><button type="button" class="secondary" data-add="${key}">Add suggestion</button></div></fieldset>`;
  $('#questions').append(section);
}
$('#days').addEventListener('click',event=>{const button=event.target.closest('[data-date]');if(!button||button.disabled)return;const date=button.dataset.date;const target=form.elements.mode.value==='maybe'?maybe:selected; const other=target===maybe?selected:maybe; other.delete(date);target.has(date)?target.delete(date):target.add(date);markDirty();renderCalendar();});
form.addEventListener('input',markDirty);
form.addEventListener('keydown',event=>{if(event.key==='Enter' && event.target.closest('.add-row')){event.preventDefault();event.target.closest('.add-row').querySelector('button').click();}});
form.addEventListener('click',async event=>{
  const button=event.target.closest('[data-add]');if(!button)return;
  const category=button.dataset.add,input=$('#'+category+'-other');
  if(!input.value.trim()){input.focus();return;}
  button.disabled=true;
  try {
    const {label}=await api('suggestions',{category,label:input.value});
    state=await api('state');renderOptions();renderCalendar();
    for(const option of document.getElementsByName(category)) if(option.value===label)option.checked=true;
    input.value='';markDirty();$('#save-status').textContent='';
  } catch(error){$('#save-status').textContent=error.message;}
  finally{button.disabled=false;}
});
form.addEventListener('submit',async event=>{
  event.preventDefault();const button=$('#save');button.disabled=true;
  const data=new FormData(form);
  const body=Object.fromEntries(['firstName','lastName','phone','groupChat','chat','invite'].map(key=>[key,data.get(key)||'']));
  for(const key of Object.keys(questionLabels))body[key]=data.getAll(key);
  body.dates=[...selected];body.maybeDates=[...maybe];
  try{await api('response',body);saved=true;dirty=false;form.hidden=true;$('.cover').hidden=true;$('.intro').hidden=true;$('#confirmation').hidden=false;window.scrollTo(0,0);}
  catch(error){$('#save-status').textContent=error.message;}
  finally{button.disabled=false;}
});
let refreshing=false, refreshAgain=false;
async function refresh(){if(refreshing){refreshAgain=true;return;}refreshing=true;try{state=await api('state');renderOptions();renderCalendar();$('#connection').textContent='● Up to date with the group';}finally{refreshing=false;if(refreshAgain){refreshAgain=false;refresh().catch(()=>{});}}}
async function init(){
  try{
    const [publicState,mine]=await Promise.all([api('state'),api('me')]);state=publicState;renderOptions();
    if(mine.response){saved=true;const r=mine.response;for(const key of ['firstName','lastName','phone','invite'])form.elements[key].value=r[key];for(const key of ['groupChat','chat',...Object.keys(questionLabels)])for(const input of document.getElementsByName(key))input.checked=Array.isArray(r[key])?r[key].includes(input.value):r[key]===input.value;selected=new Set(r.dates);maybe=new Set(r.maybeDates||[]);$('#save').textContent='Submit';}
    renderCalendar();form.hidden=false;$('#loading').hidden=true;$('#save').disabled=!form.elements.firstName.value.trim();
    const sync = () => refresh().catch(() => {
      $('#connection').textContent='Connection interrupted — retrying…';
    });
    // Apps Script supports requests, rather than persistent event streams.
    // Keep hidden tabs quiet to reduce Apps Script executions.
    setInterval(() => { if (!document.hidden) sync(); }, 15000);
    window.addEventListener('online',()=>refresh().catch(()=>{}));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(()=>{});});
  }catch(error){$('#loading').textContent=error.message + ' Reload to try again.';$('#connection').textContent='Offline';}
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
function clearForm(){form.reset();selected.clear();maybe.clear();dirty=false;$('#save-status').textContent='';$('#save').disabled=true;renderCalendar();}
$('#clear').addEventListener('click',()=>{if(confirm('Clear form?'))clearForm();});
$('#another').addEventListener('click',e=>{e.preventDefault();localStorage.removeItem('winter-break-response-token-v1');clearForm();saved=false;$('#confirmation').hidden=true;$('.cover').hidden=false;$('.intro').hidden=false;form.hidden=false;refresh().catch(()=>{});});
init();
