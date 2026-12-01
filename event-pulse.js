/* Event Pulse displays database events and persisted Q reviews; no simulated traffic. */
window.createQuestEventPulse=({getData,navigate,refreshWorkspace,openProject,toast})=>{
 const el=(tag,text='',cls='')=>{const n=document.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
 const roles={work:['Work review','Tasks, deadlines and next steps'],schedule:['Schedule review','Dates, time zones and preparation'],notes:['Notes review','Project summaries and useful notes']};
 const domains=['all','task','calendar','note','expense','project','review','draft'];
 const titles={all:'All activity',task:'Tasks',calendar:'Calendar',note:'Notes',expense:'Expenses',project:'Projects',review:'Q reviews',draft:'Draft decisions'};
 const time=value=>value&&Number.isFinite(Date.parse(value))?new Date(value).toLocaleString('en-ZA',{timeZone:'Africa/Johannesburg',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}):'—';
 const number=value=>Number.isFinite(Number(value))?Number(value).toLocaleString('en-US',{maximumFractionDigits:1}):'—';
 const view=el('section','','view event-pulse');view.id='eventPulse';
 view.innerHTML=`<header class="ep-top"><div><div class="eyebrow">Quest / Event operations</div><h1>Event Pulse</h1><p>Project changes, Q reviews and the drafts that need your decision.</p></div><div class="ep-tools"><button type="button" class="button" data-ep-discard hidden>Discard unsaved edits</button><button type="button" class="button" data-ep-motion>Pause motion</button><button type="button" class="button" data-ep-refresh>Refresh</button></div></header>
 <p class="ep-status" data-ep-status role="status">Choose Event Pulse to load current activity.</p><div class="ep-setup" data-ep-setup hidden><b>Connect Event Pulse storage</b><p>The page needs the Event Pulse database migration before it can record activity and Q reviews.</p><a class="button" href="/setup-guide.html#event-pulse" target="_blank" rel="noopener noreferrer" data-ep-setup-link>Open complete setup</a></div>
 <div class="ep-controls"><label>Project<select class="input" data-ep-project><option value="">All accessible projects</option></select></label><label>Q review<select class="input" data-ep-role><option value="work">Work and deadlines</option><option value="schedule">Schedule and preparation</option><option value="notes">Notes and summaries</option></select></label><button type="button" class="button primary" data-ep-run>Run Q review</button></div><p class="ep-help" data-ep-review-help>Choose an editable project to run Q. Each review uses one AI request and creates internal drafts for review.</p>
 <div class="ep-stats"><div><span>Events · last 24h</span><b data-ep-count="events_24h">—</b></div><div><span>Activity queue</span><b data-ep-count="backlog">—</b></div><div><span>Drafts to review</span><b data-ep-count="pending_drafts">—</b></div><div><span>Queue needs attention</span><b data-ep-count="dead">—</b></div><div><span>Q duration · p95</span><b data-ep-count="review_p95_ms">—</b></div></div>
 <div class="ep-domains" data-ep-domains role="group" aria-label="Filter activity"></div>
 <div class="ep-workspace"><section class="ep-wheel-card"><div class="ep-card-heading"><h2>Project event flow</h2><span data-ep-wheel-state>Waiting for data</span></div><canvas data-ep-wheel tabindex="0" aria-label="Recorded project events feeding the activity handler and three Q review types. Use the lists beside the wheel for event and review details."></canvas><p class="ep-legend"><span>● Recorded</span><span>● Queued / running</span><span>● Needs attention</span></p><p class="ep-help">The wheel shows recorded events. Queue sync runs while an editor has this page open; Q reviews start when you request one.</p></section>
 <div class="ep-panels"><section class="ep-card"><h2>Outbox / recent activity</h2><div class="ep-list" data-ep-events></div></section><section class="ep-card"><h2>Q / review history</h2><div class="ep-list" data-ep-reviews></div></section><section class="ep-card"><h2>Activity by type</h2><div class="ep-bars" data-ep-domain-counts></div></section><section class="ep-card"><h2>Review / drafts</h2><div class="ep-list" data-ep-proposals></div></section><section class="ep-card"><h2>Handlers / current work</h2><div class="ep-list" data-ep-handlers></div></section><section class="ep-card"><h2>Retries / attention</h2><div class="ep-list" data-ep-errors></div></section><section class="ep-card"><h2>Q / measured usage</h2><div data-ep-usage class="ep-usage"></div></section><section class="ep-card"><h2>Decision history</h2><div class="ep-list" data-ep-decisions></div></section></div></div>
 <section class="ep-agent-section"><h2>Q review agents</h2><div class="ep-agents" data-ep-agents></div></section>
 <dialog class="ep-dialog" data-ep-detail><header><h2 data-ep-detail-title>Review</h2><button type="button" class="button" data-ep-detail-close>Close</button></header><div data-ep-detail-body></div></dialog>
 <dialog class="ep-dialog ep-edit" data-ep-editor><form data-ep-edit-form><header><h2 data-ep-edit-title>Review draft</h2><button type="button" class="button" data-ep-edit-close>Close</button></header><p data-ep-edit-project class="ep-help"></p><label>Title<input class="input" name="title" maxlength="160" required></label><label>Text / context<textarea class="input" name="body" maxlength="6000" rows="5"></textarea></label><label data-ep-task-date>Due date<input class="input" name="due_date" type="date"></label><div class="ep-event-fields" data-ep-event-fields><label>Date<input class="input" name="event_date" type="date"></label><label>Time<input class="input" name="event_time" type="time"></label><label>Time zone<input class="input" name="time_zone" maxlength="80" value="Africa/Johannesburg"></label><label>Location<input class="input" name="location" maxlength="300"></label></div><p class="ep-help" data-ep-edit-evidence></p><p class="ep-help">Tasks are assigned to the member saving them. Their extra context remains in this review. Event times use the selected time zone.</p><p data-ep-edit-status role="status"></p><footer><button type="submit" class="button primary" data-ep-save>Save draft</button><button type="button" class="button" data-ep-reject>Reject draft</button></footer></form></dialog>`;
 document.querySelector('.content').append(view);
 const nav=el('button','Event Pulse');nav.type='button';nav.dataset.view='eventPulse';nav.hidden=true;window.QuestNavigation?.decorate(nav,'eventPulse');document.querySelector('.sidebar .nav').append(nav);
 const $=query=>view.querySelector(query),canvas=$('[data-ep-wheel]'),ctx=canvas.getContext('2d'),detail=$('[data-ep-detail]'),editor=$('[data-ep-editor]'),form=$('[data-ep-edit-form]');
 let identity='',epoch=0,selected='',domain='all',snapshot=null,active=false,storageReady=false,configured=false,loading=false,busyReview=false,busyDecision=false,busyDrain=false;
 let timer=null,channel=null,channelDb=null,channelKey='',debounce=null,raf=0,paused=matchMedia('(prefers-reduced-motion: reduce)').matches,canvasW=1,canvasH=1,lastRequest=null,editing=null,drainCursor=0;
 const requests=new Set(),drafts=new Map();
 function markDrafts(){if(drafts.size)view.dataset.appUnsent='true';else delete view.dataset.appUnsent;$('[data-ep-discard]').hidden=!drafts.size;}
 const permitted=()=>{const d=getData();return !!(d.user?.id&&d.policy?.ready&&!d.policy.personal_only&&!d.policy.studio_only_project_id&&!d.policy.private_fragile_owner_id&&(d.policy.is_admin||d.projects.length));};
 const writable=id=>!!id&&getData().projects.some(p=>p.id===id)&&getData().canEdit(id);
 const projectName=id=>getData().projects.find(p=>p.id===id)?.name||'Project';
 const current=(generation,uid)=>generation===epoch&&getData().user?.id===uid&&permitted();
 const connection=()=>navigator.onLine!==false;
 function stopFeed(){if(timer)clearInterval(timer);timer=null;if(debounce)clearTimeout(debounce);debounce=null;if(channel)channelDb?.removeChannel(channel);channel=null;channelDb=null;channelKey='';}
 function cancelRequests(){for(const r of requests)r.abort();requests.clear();}
 function clearDialogs(){if(detail.open)detail.close();if(editor.open)editor.close();form.reset();delete form.dataset.appDirty;$('[data-ep-detail-body]').replaceChildren();for(const query of ['[data-ep-edit-project]','[data-ep-edit-evidence]','[data-ep-edit-status]'])$(query).textContent='';}
 function reset(){epoch++;cancelRequests();stopFeed();snapshot=null;identity='';selected='';lastRequest=null;editing=null;drafts.clear();markDrafts();storageReady=false;configured=false;loading=busyReview=busyDecision=busyDrain=false;active=false;nav.hidden=true;view.hidden=true;clearDialogs();render();stopMotion();}
 function scopeChanged(){epoch++;cancelRequests();snapshot=null;lastRequest=null;editing=null;storageReady=false;configured=false;loading=busyReview=busyDecision=busyDrain=false;clearDialogs();stopFeed();render();}
 async function request(action,{method='GET',data={}}={}){
  const generation=epoch,uid=getData().user?.id,d=getData();if(!permitted()||!connection())throw Error('You’re offline or this project is unavailable.');
  const session=await d.db.auth?.getSession();if(!current(generation,uid))throw Error('Account or project changed.');
  const token=session?.data?.session?.access_token;if(!token)throw Error('Refresh your sign-in and retry.');
  const abort=new AbortController();requests.add(abort);const timeout=setTimeout(()=>abort.abort(),method==='GET'?15000:55000);
  try{
   const query=method==='GET'?'?'+new URLSearchParams({action,...(selected?{project_id:selected}:{})}):'';
   const response=await fetch('/api/event-pulse'+query,{method,headers:{Authorization:'Bearer '+token,...(method==='POST'?{'Content-Type':'application/json'}:{})},credentials:'same-origin',cache:'no-store',signal:abort.signal,...(method==='POST'?{body:JSON.stringify({action,...data})}:{})});
   let result;try{result=await response.json();}catch{throw Error('Event Pulse returned an unreadable response. Refresh before retrying.');}
   if(!current(generation,uid))throw Error('Account or project changed.');
   if(!response.ok){
    if(response.status===401||response.status===403){scopeChanged();drafts.clear();markDrafts();void refreshWorkspace?.();}
    const error=Error(result.message||'The request was not confirmed. Refresh its status before retrying.');error.code=result.code;throw error;
   }
   return result;
  }finally{clearTimeout(timeout);requests.delete(abort);}
 }
 function controls(){
  $('[data-ep-run]').disabled=!storageReady||!configured||!writable(selected)||busyReview||!connection();
  $('[data-ep-project]').disabled=busyReview;$('[data-ep-role]').disabled=busyReview;
  $('[data-ep-refresh]').disabled=loading||!connection();
  $('[data-ep-motion]').textContent=paused?'Resume motion':'Pause motion';
  $('[data-ep-save]').disabled=busyDecision||!editing||!writable(editing.project_id)||!connection();
  $('[data-ep-reject]').disabled=$('[data-ep-save]').disabled;
  $('[data-ep-review-help]').textContent=busyReview?'Q is reviewing this project. Its saved status and output will appear here.':!storageReady?'Complete Event Pulse storage setup to record activity and Q reviews.':!selected?'Choose one editable project to run a focused Q review.':!writable(selected)?'You have viewing access to this project. An editor can run Q or save a draft.':!configured?'Activity is connected. The owner needs to connect Q’s OpenAI key before running reviews.':'One AI request per review. Q proposes internal tasks, notes or calendar events; an editor reviews each before saving.';
 }
 function sourceTitle(event){
  const d=getData(),records=event.source_table==='tasks'?d.tasks:event.source_table==='calendar_events'?d.calendarEvents:null;
  return records?.find(r=>r.id===event.source_id&&r.project_id===event.project_id)?.title||event.event_type.replaceAll('.',' · ');
 }
 function row(root,title,subtitle,badge,click){const n=el(click?'button':'div','','ep-row');if(click){n.type='button';n.onclick=click;}const text=el('span');text.append(el('b',title),el('small',subtitle));n.append(text,el('i',badge));root.append(n);return n;}
 function empty(root,message){root.replaceChildren(el('p',message,'ep-empty'));}
 function render(){
  controls();const metrics=snapshot?.metrics||{};
  for(const n of view.querySelectorAll('[data-ep-count]')){const value=metrics[n.dataset.epCount];n.textContent=value==null?'—':number(value)+(n.dataset.epCount==='review_p95_ms'?' ms':'');}
  const events=(snapshot?.events||[]).filter(e=>domain==='all'||e.event_type.split('.')[0]===domain),reviews=snapshot?.reviews||[],proposals=snapshot?.proposals||[];
  const eventsRoot=$('[data-ep-events]');eventsRoot.replaceChildren();for(const e of events.slice(0,25))row(eventsRoot,sourceTitle(e),projectName(e.project_id)+' · '+time(e.created_at),e.state,()=>showEvent(e));if(!events.length)empty(eventsRoot,storageReady?'No recorded events in this filter yet.':'Connect storage to see real project activity.');
  const reviewRoot=$('[data-ep-reviews]');reviewRoot.replaceChildren();for(const r of reviews.slice(0,15))row(reviewRoot,roles[r.role]?.[0]||'Q review',projectName(r.project_id)+' · '+time(r.created_at),r.state,()=>showReview(r.id));if(!reviews.length)empty(reviewRoot,'No Q reviews have been run yet.');
  const pending=$('[data-ep-proposals]');pending.replaceChildren();for(const p of proposals.filter(p=>p.state==='pending'))row(pending,p.payload.title,projectName(p.project_id)+' · '+p.kind,'Review',()=>openDraft(p.id));if(!pending.children.length)empty(pending,'No drafts are waiting for a decision.');
  const decisions=$('[data-ep-decisions]');decisions.replaceChildren();for(const p of proposals.filter(p=>p.state!=='pending').slice(0,12))row(decisions,p.reviewed_payload?.title||p.payload.title,time(p.decided_at)+' · '+(p.decided_by===getData().user?.id?'You':'Project member'),p.state,()=>showReview(p.review_id));if(!decisions.children.length)empty(decisions,'No recorded decisions yet.');
  const bars=$('[data-ep-domain-counts]');bars.replaceChildren();const counts=domains.slice(1).map(d=>[d,(snapshot?.events||[]).filter(e=>e.event_type.startsWith(d+'.')).length]),max=Math.max(1,...counts.map(x=>x[1]));
  for(const [d,count] of counts){const b=el('button','','ep-domain-bar');b.type='button';const track=el('span','','ep-track'),fill=el('i');fill.style.width=(count/max*100)+'%';track.append(fill);b.append(el('span',titles[d]),track,el('b',String(count)));b.onclick=()=>setDomain(d);bars.append(b);}bars.append(el('small','Counts in the 80 most recent accessible events.','ep-help'));
  const handlers=$('[data-ep-handlers]');handlers.replaceChildren();row(handlers,'Activity recorder','Transaction-backed event metadata',snapshot?number(metrics.backlog)+' queued':'—');for(const [key,[name]] of Object.entries(roles))row(handlers,name,'On-demand Q review',String(reviews.filter(r=>r.role===key&&r.state==='running').length)+' running');
  const errors=$('[data-ep-errors]');errors.replaceChildren();for(const r of reviews.filter(r=>r.state==='failed'))row(errors,roles[r.role]?.[0]||'Q review',(r.error_code||'review_failed')+' · attempt '+r.attempts+'/3','Details',()=>showReview(r.id));for(const e of (snapshot?.events||[]).filter(e=>e.state==='dead'))row(errors,e.event_type,e.error_code||'Activity needs attention','5 attempts',()=>showEvent(e));if(!errors.children.length)empty(errors,'No recorded failures in the current window.');
  const usage=$('[data-ep-usage]');usage.replaceChildren();const measured=reviews.filter(r=>r.input_tokens!=null&&r.output_tokens!=null);usage.append(el('b',measured.length?number(measured.reduce((s,r)=>s+r.input_tokens+r.output_tokens,0)):'—'),el('span','Measured tokens in the loaded reviews'),el('small',measured.length+' reviews have provider-reported usage.','ep-help'));
  const agents=$('[data-ep-agents]');agents.replaceChildren();for(const [key,[name,description]] of Object.entries(roles)){
   const latest=reviews.find(r=>r.role===key),card=el('article','','ep-agent '+(latest?.state||'idle'));
   card.append(el('span','','ep-agent-dot'),el('h3',name),el('p',description),el('small',latest?latest.state+' · '+time(latest.updated_at):'Idle · no review recorded'));
   const button=el('button',latest?'Open review':'No review yet','button');button.type='button';button.disabled=!latest;button.onclick=()=>showReview(latest.id);card.append(button);agents.append(card);
  }
  $('[data-ep-wheel-state]').textContent=snapshot?'Actual events · last synced '+time(snapshot.server_time):'Waiting for data';draw();
 }
 function setDomain(value){domain=value;for(const b of $('[data-ep-domains]').children)b.setAttribute('aria-pressed',String(b.dataset.domain===domain));render();}
 for(const d of domains){const b=el('button',titles[d],'button');b.type='button';b.dataset.domain=d;b.setAttribute('aria-pressed',String(d==='all'));b.onclick=()=>setDomain(d);$('[data-ep-domains]').append(b);}
 function showEvent(e){
  $('[data-ep-detail-title]').textContent=e.event_type;const body=$('[data-ep-detail-body]');body.replaceChildren(el('p',projectName(e.project_id)),el('p','Recorded '+time(e.created_at)+' SAST'),el('p','Source: '+e.source_table+' / '+e.source_id),el('p','State: '+e.state+' · attempts '+e.attempts+'/5'),el('p',e.actor_id===getData().user?.id?'Changed by you.':'Changed by a project member or system process.'));
  if(!detail.open)detail.showModal();
 }
 function showReview(id){
  const r=snapshot?.reviews.find(r=>r.id===id);if(!r)return;
  $('[data-ep-detail-title]').textContent=roles[r.role]?.[0]||'Q review';const body=$('[data-ep-detail-body]');body.replaceChildren(el('p',projectName(r.project_id)+' · '+time(r.created_at)+' SAST','ep-help'));
  const stages=el('ol','','ep-stages');for(const [label,state] of [['Read permitted project records','done'],['Q review',r.state==='done'?'done':r.state==='running'?'running':'failed'],['Validate internal drafts',r.state==='done'?'done':'waiting'],['Review and save',r.state==='done'?'ready':'waiting']]){const n=el('li',label+' · '+state);n.dataset.state=state;stages.append(n);}body.append(stages);
  body.append(el('p',r.summary|| (r.state==='running'?'Q’s request is still running. Refresh to check the saved result.':'The review did not complete. No result is claimed. Check its saved state before retrying.'),'ep-review-summary'));
  if(r.error_code)body.append(el('p','Status: '+r.error_code,'ep-error'));
  body.append(el('p','Attempt '+r.attempts+'/3 · '+(r.duration_ms==null?'Duration not reported':number(r.duration_ms)+' ms')+' · '+(r.input_tokens==null?'Usage not reported':number(r.input_tokens)+' input / '+number(r.output_tokens)+' output tokens'),'ep-help'));
  for(const p of snapshot.proposals.filter(p=>p.review_id===id))row(body,p.payload.title,p.kind+' · '+p.state,p.state==='pending'?'Review':'View',()=>{if(p.state==='pending'){detail.close();openDraft(p.id);}else toast?.('This draft was '+p.state+'.');});
  const expired=r.state==='running'&&Date.parse(r.lease_until)<Date.now();
  if((r.state==='failed'||expired)&&r.created_by===getData().user?.id&&r.attempts<3&&writable(r.project_id)){
   const retry=el('button','Retry Q review','button');retry.type='button';retry.disabled=busyReview||!connection();retry.onclick=()=>{detail.close();void runReview({id:r.id,project:r.project_id,role:r.role,retry:true});};body.append(retry);
  }
  if(!detail.open)detail.showModal();
 }
 function editorValue(){const data=Object.fromEntries(new FormData(form));return {title:data.title,body:data.body,due_date:editing?.kind==='task'?data.due_date||null:null,event_date:editing?.kind==='event'?data.event_date||null:null,event_time:editing?.kind==='event'?data.event_time||null:null,time_zone:data.time_zone||'Africa/Johannesburg',location:editing?.kind==='event'?data.location||'':''};}
 function openDraft(id){
  const p=snapshot?.proposals.find(p=>p.id===id);if(!p||p.state!=='pending')return;editing=p;
  const value=drafts.get(id)||p.payload;for(const name of ['title','body','due_date','event_date','event_time','time_zone','location'])form.elements.namedItem(name).value=value[name]||'';
  $('[data-ep-edit-title]').textContent='Review '+p.kind+' draft';$('[data-ep-edit-project]').textContent=projectName(p.project_id)+' · '+(writable(p.project_id)?'Project editor':'View only');
  $('[data-ep-edit-evidence]').textContent='Evidence: '+p.evidence_ids.join(', ');$('[data-ep-task-date]').hidden=p.kind!=='task';$('[data-ep-event-fields]').hidden=p.kind!=='event';
  form.elements.namedItem('event_date').required=p.kind==='event';form.elements.namedItem('body').required=p.kind==='note';
  for(const field of form.querySelectorAll('input,textarea'))field.readOnly=!writable(p.project_id);
  $('[data-ep-save]').textContent={task:'Create task',note:'Save project note',event:'Add to calendar'}[p.kind];$('[data-ep-edit-status]').textContent='';controls();editor.showModal();
 }
 form.oninput=()=>{if(editing){drafts.set(editing.id,editorValue());markDrafts();form.dataset.appDirty='true';}};
 async function decide(decision){
  if(!editing||busyDecision||!writable(editing.project_id)||!connection())return;if(decision==='apply'&&!form.reportValidity())return;
  const item=editing,generation=epoch,uid=getData().user?.id;busyDecision=true;controls();const reviewed=editorValue();drafts.set(item.id,reviewed);markDrafts();$('[data-ep-edit-status]').textContent='Saving the recorded decision…';
  try{await request('decide',{method:'POST',data:{draft_id:item.id,decision,reviewed:decision==='apply'?reviewed:null,revision:item.revision}});if(!current(generation,uid))return;
   drafts.delete(item.id);markDrafts();delete form.dataset.appDirty;editor.close();editing=null;toast?.(decision==='apply'?'Saved in Quest':'Draft rejected');await refreshWorkspace?.();await refresh({drain:false});
  }catch(error){if(current(generation,uid))$('[data-ep-edit-status]').textContent=error.message;}
  finally{if(current(generation,uid)){busyDecision=false;controls();}}
 }
 async function runReview(options={}){
  const project=options.project||selected,role=options.role||$('[data-ep-role]').value;if(busyReview||!writable(project)||!configured||!connection())return;
  const generation=epoch,uid=getData().user.id;
  const id=options.id||(lastRequest?.project===project&&lastRequest.role===role?lastRequest.id:crypto.randomUUID());lastRequest={id,project,role};busyReview=true;controls();$('[data-ep-status]').textContent='Q is reading the selected project and preparing a review…';
  try{const result=await request('review',{method:'POST',data:{project_id:project,review_id:id,role,retry:options.retry===true}});if(!current(generation,uid))return;
   if(result.review?.state!=='running')lastRequest=null;await refresh({drain:false});if(active&&snapshot?.reviews.some(r=>r.id===id))showReview(id);
  }catch(error){if(current(generation,uid))$('[data-ep-status]').textContent=error.message+' Refresh to check the saved job before retrying.';}
  finally{if(current(generation,uid)){busyReview=false;controls();}}
 }
 async function drain(){
  if(busyDrain||!active||!snapshot?.metrics.backlog)return;
  const projects=(selected?[selected]:getData().projects.map(p=>p.id)).filter(writable);if(!projects.length)return;
  const ids=Array.from({length:Math.min(3,projects.length)},(_,i)=>projects[(drainCursor+i)%projects.length]);drainCursor=(drainCursor+ids.length)%projects.length;
  const generation=epoch,uid=getData().user.id;busyDrain=true;
  try{for(const project_id of ids){if(!current(generation,uid))return;await request('process',{method:'POST',data:{project_id}});}if(current(generation,uid))await refresh({drain:false});}
  catch(error){if(current(generation,uid))$('[data-ep-status]').textContent='Queue sync was not confirmed. '+error.message;}
  finally{if(current(generation,uid))busyDrain=false;}
 }
 function ensureFeed(){
  if(!active||!storageReady||!permitted())return;
  if(!timer)timer=setInterval(()=>{if(active&&!document.hidden&&connection())void refresh();},15000);
  const key=getData().user.id+':'+selected;if(channelKey===key)return;
  if(channel)channelDb?.removeChannel(channel);channelKey=key;channelDb=getData().db;
  const schedule=()=>{if(!active||!permitted())return;if(debounce)clearTimeout(debounce);debounce=setTimeout(()=>{debounce=null;void refresh();},500);};
  channel=channelDb.channel('quest-event-pulse:'+key);
  for(const event of ['INSERT','UPDATE'])channel=channel.on('postgres_changes',{event,schema:'public',table:'quest_pulse_events',...(selected?{filter:'project_id=eq.'+selected}:{})},schedule);
  channel.subscribe();
 }
 async function refresh({drain:shouldDrain=true}={}){
  if(!active||!permitted()||loading||!connection())return;const generation=epoch,uid=getData().user.id;loading=true;controls();
  try{const result=await request('snapshot');if(!current(generation,uid))return;snapshot=result;storageReady=true;configured=result.configured===true;$('[data-ep-setup]').hidden=true;
   $('[data-ep-status]').textContent='Connected · synced '+time(result.server_time)+' SAST · current project permissions applied.';render();ensureFeed();if(shouldDrain)void drain();
  }catch(error){if(current(generation,uid)){
   if(error.code==='event_pulse_setup_required'){storageReady=false;snapshot=null;$('[data-ep-setup]').hidden=false;$('[data-ep-setup-link]').hidden=!getData().policy?.is_admin;}
   $('[data-ep-status]').textContent=error.message;render();
  }}finally{if(current(generation,uid)){loading=false;controls();}}
 }
 function sync(){
  const d=getData(),allowed=permitted();nav.hidden=!allowed;view.hidden=!allowed;if(!allowed){if(identity)reset();return;}
  const key=JSON.stringify([d.user.id,d.projects.map(p=>[p.id,!!d.canEdit(p.id)]).sort()]);
  if(identity!==key){scopeChanged();drafts.clear();markDrafts();identity=key;if(!d.projects.some(p=>p.id===selected))selected='';}
  const select=$('[data-ep-project]');const options=[['','All accessible projects'],...d.projects.map(p=>[p.id,p.name])];
  if(JSON.stringify([...select.options].map(o=>[o.value,o.textContent]))!==JSON.stringify(options)){select.replaceChildren(...options.map(([id,name])=>{const o=el('option',name);o.value=id;return o;}));select.value=selected;}
  controls();
 }
 function stopMotion(){if(raf)cancelAnimationFrame(raf);raf=0;}
 function draw(){
  const w=canvasW,h=canvasH,cx=w/2,cy=h/2,r=Math.min(w,h)*.34,t=performance.now()/1000;
  ctx.clearRect(0,0,w,h);ctx.fillStyle='#0b0c10';ctx.fillRect(0,0,w,h);ctx.strokeStyle='#454146';ctx.lineWidth=.8;
  for(const ring of [.46,.76,1,1.16]){ctx.beginPath();ctx.arc(cx,cy,r*ring,0,Math.PI*2);ctx.stroke();}
  const nodes=[['ACTIVITY',snapshot?.metrics?.backlog?'queued':'done'],...Object.entries(roles).map(([key,[name]])=>[name.toUpperCase(),snapshot?.reviews.find(q=>q.role===key)?.state||'idle'])];
  const positions=nodes.map((_,i)=>{const a=-Math.PI/2+i*Math.PI*2/nodes.length;return [cx+Math.cos(a)*r,cy+Math.sin(a)*r];});
  const events=(snapshot?.events||[]).filter(e=>domain==='all'||e.event_type.startsWith(domain+'.')).slice(0,40);
  events.forEach((event,i)=>{
   const hash=Array.from(event.id).reduce((s,c)=>s+c.charCodeAt(0),0),a=i*2.39996,rad=r*(.16+(hash%56)/100),x=cx+Math.cos(a)*rad,y=cy+Math.sin(a)*rad,target=positions[i%positions.length];
   const color=event.state==='dead'?'#ff6d68':event.state==='queued'?'#ff9b52':'#a2b3bb';
   ctx.strokeStyle=color+'30';ctx.beginPath();ctx.moveTo(x,y);ctx.quadraticCurveTo(cx,cy,target[0],target[1]);ctx.stroke();
   ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,event.state==='queued'?3:1.8,0,Math.PI*2);ctx.fill();
   if(!paused&&Date.now()-Date.parse(event.created_at)<120000){const f=(t*.23+i*.17)%1;ctx.fillStyle='#ffc68f';ctx.beginPath();ctx.arc(x+(target[0]-x)*f,y+(target[1]-y)*f,2,0,Math.PI*2);ctx.fill();}
  });
  ctx.font=(w<420?'9':'11')+'px ui-monospace,monospace';ctx.textAlign='center';
  nodes.forEach(([name,state],i)=>{const [x,y]=positions[i],color=state==='failed'?'#ff6d68':state==='running'||state==='queued'?'#ff9b52':state==='done'?'#93d5b6':'#8c8b96';ctx.fillStyle='#1d1c22';ctx.strokeStyle=color;ctx.beginPath();ctx.roundRect(x-Math.min(75,w*.19),y-20,Math.min(150,w*.38),40,8);ctx.fill();ctx.stroke();ctx.fillStyle=color;ctx.fillText(name,x,y-1);ctx.fillStyle='#b9b3c1';ctx.fillText(state,x,y+13);});
  ctx.fillStyle='#e9e4ed';ctx.font='bold '+(w<420?20:27)+'px ui-monospace,monospace';ctx.fillText('Q',cx,cy-4);ctx.font='10px ui-monospace,monospace';ctx.fillStyle='#a9a0ae';ctx.fillText(snapshot?'RECORDED EVENT FLOW':'WAITING FOR DATA',cx,cy+18);
 }
 function size(){const box=canvas.getBoundingClientRect(),dpr=Math.min(devicePixelRatio||1,2);canvasW=Math.max(1,box.width);canvasH=Math.max(1,box.height);canvas.width=Math.round(canvasW*dpr);canvas.height=Math.round(canvasH*dpr);ctx.setTransform(dpr,0,0,dpr,0,0);draw();}
 function animate(){stopMotion();if(!active||paused||document.hidden)return;let previous=0;const frame=now=>{raf=0;if(!active||paused||document.hidden)return;if(now-previous>40){draw();previous=now;}raf=requestAnimationFrame(frame);};raf=requestAnimationFrame(frame);}
 const observer=new ResizeObserver(size);observer.observe(canvas);
 const visibility=()=>{if(active&&!document.hidden){animate();void refresh();}else stopMotion();};document.addEventListener('visibilitychange',visibility);
 window.addEventListener('offline',()=>{if(!active)return;controls();$('[data-ep-status]').textContent='Offline · showing the last saved snapshot. Draft edits remain in this session; reconnect to save.';});
 window.addEventListener('online',()=>{if(active){controls();void refresh();}});
 $('[data-ep-project]').onchange=event=>{selected=event.target.value;scopeChanged();sync();void refresh();};
 $('[data-ep-discard]').onclick=()=>{if(!confirm('Discard your unsaved Event Pulse edits? Saved Quest records will be kept.'))return;drafts.clear();markDrafts();editing=null;clearDialogs();controls();};
 $('[data-ep-run]').onclick=()=>void runReview();$('[data-ep-refresh]').onclick=()=>void refresh();$('[data-ep-motion]').onclick=()=>{paused=!paused;controls();animate();draw();};
 $('[data-ep-detail-close]').onclick=()=>detail.close();$('[data-ep-edit-close]').onclick=()=>editor.close();
 form.onsubmit=e=>{e.preventDefault();void decide('apply');};$('[data-ep-reject]').onclick=()=>void decide('reject');
 sync();render();return {sync,reset,activate(id){active=id==='eventPulse'&&permitted();if(active){sync();size();animate();void refresh();}else{stopFeed();stopMotion();if(detail.open)detail.close();if(editor.open)editor.close();}},refresh};
};
