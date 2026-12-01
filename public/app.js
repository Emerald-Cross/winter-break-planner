import {dates,bestOverlap} from './dates.js';
const $ = s => document.querySelector(s);
const form=$('#planner');
let state, selected = new Set(), dirty=false, saved=false;
const questionLabels={activities:'What to do',places:'Where to go?',contributions:'What can you PITCH IN'};
const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(path,body) {
  const response=await fetch('/api/'+path,body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{});
  const value=await response.json(); if(!response.ok) throw Error(value.error || 'Please try again');return value;
}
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
function renderCalendar() {
  const focused=document.activeElement?.dataset.date;
  const best=bestOverlap(state.people);
  $('#days').innerHTML=dates.map(d=>{
    const people=state.people.filter(p=>p.dates.includes(d.iso));
    const fullDate=new Date(d.iso+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric',year:'numeric',timeZone:'UTC'});
    return `<button type="button" class="day ${d.blocked?'blocked':''} ${selected.has(d.iso)?'selected':''} ${best?.dates.includes(d.iso)?'best':''}" data-date="${d.iso}" ${d.blocked?'disabled':''} aria-pressed="${selected.has(d.iso)}" aria-label="${fullDate}${d.blocked?', '+d.blocked:', '+people.length+' available'}"><span class="day-top"><span><span class="month">${d.month}</span> ${d.day}</span>${selected.has(d.iso)?'<span aria-hidden="true">✓</span>':''}</span>${d.blocked?`<span class="blocked-label">${d.blocked}</span>`:`<span class="people" aria-hidden="true">♙ ${people.length}</span>${people.length?`<span class="tooltip" aria-hidden="true">${people.map(p=>escape(p.firstName)).join(', ')}</span>`:''}`}</button>`;
  }).join('');
  if(focused) $(`[data-date="${focused}"]`)?.focus({preventScroll:true});
  $('#response-count').textContent=`${state.total} ${state.total===1?'response':'responses'}`;
  $('#best-overlap').textContent=best?`Best 3-day overlap: ${best.dates.map(iso=>{const d=dates.find(d=>d.iso===iso);return d.month+' '+d.day;}).join(' · ')} — ${best.count} ${best.count===1?'person':'people'} free all three days.`:'The best 3-day overlap will appear as responses come in.';
}
function markDirty() {dirty=true;$('#save-status').textContent='Unsaved changes';$('#save').textContent=saved?'Update my response ↗':'Save my response ↗';}
for(const [index,[key,label]] of Object.entries(Object.entries(questionLabels))) {
  const section=document.createElement('section');section.className='card';
  section.innerHTML=`<div class="section-top"><span class="number">0${Number(index)+3}</span><span>${key==='contributions'?'MAKE IT HAPPEN':'SHARE YOUR IDEAS'}</span></div><fieldset><legend class="question">${label}</legend><div id="${key}-options" class="options"></div><div class="add-row"><input id="${key}-other" aria-label="Other: ${label}" placeholder="Other…" maxlength="100"><button type="button" class="secondary" data-add="${key}">Add suggestion</button></div></fieldset>`;
  $('#questions').append(section);
}
$('#days').addEventListener('click',event=>{const button=event.target.closest('[data-date]');if(!button||button.disabled)return;const date=button.dataset.date;selected.has(date)?selected.delete(date):selected.add(date);markDirty();renderCalendar();});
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
    input.value='';markDirty();$('#save-status').textContent='Suggestion added for everyone. Save your response to include your selection.';
  } catch(error){$('#save-status').textContent=error.message;}
  finally{button.disabled=false;}
});
form.addEventListener('submit',async event=>{
  event.preventDefault();const button=$('#save');button.disabled=true;
  const data=new FormData(form);
  const body=Object.fromEntries(['firstName','lastName','phone','groupChat','chat','invite'].map(key=>[key,data.get(key)||'']));
  for(const key of Object.keys(questionLabels))body[key]=data.getAll(key);
  body.dates=[...selected];
  try{await api('response',body);saved=true;dirty=false;$('#save-status').textContent='Response saved! You can return to this browser to make changes.';button.textContent='Update my response ↗';await refresh();}
  catch(error){$('#save-status').textContent=error.message;}
  finally{button.disabled=false;}
});
let refreshing=false, refreshAgain=false;
async function refresh(){if(refreshing){refreshAgain=true;return;}refreshing=true;try{state=await api('state');renderOptions();renderCalendar();$('#connection').textContent='● Live with the group';}finally{refreshing=false;if(refreshAgain){refreshAgain=false;refresh().catch(()=>{});}}}
async function init(){
  try{
    const [publicState,mine]=await Promise.all([api('state'),api('me')]);state=publicState;renderOptions();
    if(mine.response){saved=true;const r=mine.response;for(const key of ['firstName','lastName','phone','invite'])form.elements[key].value=r[key];for(const key of ['groupChat','chat',...Object.keys(questionLabels)])for(const input of document.getElementsByName(key))input.checked=Array.isArray(r[key])?r[key].includes(input.value):r[key]===input.value;selected=new Set(r.dates);$('#save').textContent='Update my response ↗';}
    renderCalendar();form.hidden=false;$('#loading').hidden=true;
    const stream=new EventSource('/api/events');
    stream.addEventListener('update',()=>refresh().catch(()=>{$('#connection').textContent='Reconnecting…';}));
    stream.onerror=()=>{$('#connection').textContent='Reconnecting… your selections are kept';};
    window.addEventListener('online',()=>refresh().catch(()=>{}));
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh().catch(()=>{});});
  }catch(error){$('#loading').textContent='Could not load the planner. Reload to try again.';$('#connection').textContent='Offline';}
}
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue='';}});
init();
