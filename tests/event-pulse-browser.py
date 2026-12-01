"""Actual Quest page, scoped transport fixtures. No live data or paid AI calls."""
from pathlib import Path
import json, mimetypes
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';", "const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture=(root/'tests/member-access-fixture.js').read_text()+(root/'tests/event-pulse-fixture.js').read_text()
html=html.replace('</script></body>',fixture+'</script></body>')
events=[dict(id='event-'+pid,project_id=pid,source_table='tasks',source_id=pid+'-task',event_type='task.insert',actor_id='tertius',created_at='2026-12-01T12:00:00Z',state='queued',attempts=0) for pid in ['fragile','dusted']]
reviews=[];proposals=[];calls=[];saved=[];fail_save=False;missing=False;delay_next=False;held=[]
def answer(route,body,status=200):route.fulfill(body=json.dumps(body),status=status,content_type='application/json',headers={'Cache-Control':'no-store'})
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox'])
 context=browser.new_context(viewport={'width':1440,'height':1000},reduced_motion='reduce')
 page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  global fail_save,missing,delay_next
  u=urlparse(r.request.url)
  if u.netloc!='dashboard.test':return r.fulfill(body='',content_type='text/css')
  if u.path=='/':return r.fulfill(body=html,content_type='text/html')
  if u.path=='/api/event-pulse':
   actor=r.request.headers.get('authorization','').removeprefix('Bearer fixture-pulse-session-')
   scopes=['fragile','dusted','loden'] if actor=='quan' else ['dusted'] if actor=='josh' else ['fragile','loden'] if actor=='tertius' else ['fragile']
   body=r.request.post_data_json if r.request.method=='POST' else {k:v[0] for k,v in parse_qs(u.query).items()}
   action=body.get('action','snapshot');calls.append(dict(actor=actor,action=action,body=body))
   if missing:return answer(r,{'code':'event_pulse_setup_required','message':'Event Pulse needs its complete database setup.'},503)
   if action=='snapshot':
    scope=body.get('project_id');scoped=lambda x:x['project_id'] in scopes and (not scope or x['project_id']==scope)
    if scope and scope not in scopes:return answer(r,{'message':'Project access denied'},403)
    es=list(filter(scoped,events));rs=list(filter(scoped,reviews));ps=list(filter(scoped,proposals))
    data=dict(configured=True,server_time='2026-12-01T12:30:00Z',events=es,reviews=rs,proposals=ps,metrics=dict(events_24h=len(es),backlog=sum(e['state']=='queued' for e in es),dead=0,pending_drafts=sum(d['state']=='pending' for d in ps),review_p95_ms=125 if rs else None))
    if delay_next:delay_next=False;held.append((r,data));return
    return answer(r,data)
   if action=='process':
    for e in events:
     if e['project_id']==body['project_id']:e.update(state='processed',attempts=1)
    return answer(r,{'processed':1})
   if action=='review':
    item=dict(id=body['review_id'],project_id=body['project_id'],role=body['role'],created_by=actor,state='done',attempts=1,summary='Grounded fixture review. Inspect drafts before saving.',created_at='2026-12-01T12:01:00Z',updated_at='2026-12-01T12:01:00Z',input_tokens=100,output_tokens=50,duration_ms=125)
    if not any(x['id']==item['id'] for x in reviews):
     reviews.insert(0,item)
     for kind in ['task','note','event']:
      proposals.insert(0,dict(id=item['id']+'-'+kind,review_id=item['id'],project_id=item['project_id'],kind=kind,state='pending',revision=1,evidence_ids=['task:fragile-task'],created_at=item['created_at'],payload=dict(title='Review '+kind,body='Grounded source context',due_date='2026-12-02' if kind=='task' else None,event_date='2026-12-03' if kind=='event' else None,event_time='09:00' if kind=='event' else None,time_zone='Asia/Tokyo' if kind=='event' else 'Africa/Johannesburg',location='Online' if kind=='event' else '')))
    return answer(r,{'review':item})
   if action=='decide':
    if fail_save:fail_save=False;return answer(r,{'message':'Connection interrupted. Your edits are still here; retry.'},503)
    item=next(x for x in proposals if x['id']==body['draft_id'])
    if item['state']=='pending':
     item.update(state='applied' if body['decision']=='apply' else 'rejected',reviewed_payload=body['reviewed'],decided_by=actor,decided_at='2026-12-01T12:02:00Z',revision=2)
     saved.append(body)
    return answer(r,{'proposal':item})
   return answer(r,{},400)
  if u.path.startswith('/api/'):return answer(r,{'configured':False,'destinations':{'private_notes':False,'projects':[]}})
  if u.path.startswith('/setup/'):
   setup_path=root/'dist'/u.path.lstrip('/')
   return r.fulfill(body=setup_path.read_bytes() if setup_path.is_file() else b'',content_type='text/html' if setup_path.suffix=='.html' else 'text/plain')
  path=root/u.path.lstrip('/')
  if path.name in ('home.js','d3.min.js'):return r.fulfill(body='',content_type='application/javascript')
  return r.fulfill(body=path.read_bytes() if path.is_file() else b'',content_type=mimetypes.guess_type(path)[0] or 'text/plain')
 page.route('**/*',route);page.goto('http://dashboard.test/');page.wait_for_function('window.pulseReady')
 page.evaluate("accessTest.navigate('eventPulse')")
 page.wait_for_function('document.querySelector("[data-ep-count=events_24h]").textContent==="2"')
 assert page.locator('.sidebar [data-view=eventPulse]').count()==1
 assert page.locator('[data-ep-run]').is_disabled()
 assert page.locator('[data-ep-count=review_p95_ms]').inner_text()=='—'
 assert len([c for c in calls if c['action']=='review'])==0
 assert page.locator('[data-ep-events] img').count()==0
 assert '14:00:00' in page.locator('[data-ep-events]').inner_text()
 page.locator('[data-ep-project]').select_option('fragile')
 page.wait_for_function('document.querySelector("[data-ep-count=events_24h]").textContent==="1"')
 assert 'Private Dusted' not in page.locator('#eventPulse').inner_text()
 page.locator('[data-ep-run]').click();page.locator('[data-ep-detail]').wait_for(state='visible')
 assert 'Grounded fixture review' in page.locator('[data-ep-detail]').inner_text()
 assert len(saved)==0 and len([c for c in calls if c['action']=='review'])==1
 page.locator('[data-ep-detail-close]').click()
 def draft(kind):
  page.locator('[data-ep-proposals] button').filter(has_text='Review '+kind).click()
 draft('task');page.locator('[data-ep-edit-form] [name=title]').fill('Edited launch task')
 fail_save=True;page.locator('[data-ep-save]').click();page.wait_for_function('document.querySelector("[data-ep-edit-status]").textContent.includes("Connection interrupted")')
 assert page.locator('[data-ep-edit-form] [name=title]').input_value()=='Edited launch task'
 assert len(saved)==0
 page.locator('[data-ep-save]').click();page.locator('[data-ep-editor]').wait_for(state='hidden')
 page.wait_for_function('document.querySelector("[data-ep-count=pending_drafts]").textContent==="2"')
 assert saved[0]['reviewed']['title']=='Edited launch task' and saved[0]['revision']==1
 draft('event');assert page.locator('[data-ep-edit-form] [name=time_zone]').input_value()=='Asia/Tokyo'
 page.locator('[data-ep-save]').click();page.locator('[data-ep-editor]').wait_for(state='hidden')
 assert saved[1]['reviewed']['event_date']=='2026-12-03' and saved[1]['reviewed']['event_time']=='09:00' and saved[1]['reviewed']['time_zone']=='Asia/Tokyo'
 page.wait_for_function('document.querySelector("[data-ep-count=pending_drafts]").textContent==="1"')
 draft('note');page.locator('[data-ep-edit-form] [name=body]').fill('Unsent private edit')
 context.set_offline(True);page.wait_for_function('!navigator.onLine')
 assert page.locator('[data-ep-save]').is_disabled()
 assert page.locator('[data-ep-edit-form] [name=body]').input_value()=='Unsent private edit'
 context.set_offline(False);page.wait_for_function('navigator.onLine')
 page.locator('[data-ep-edit-close]').click();draft('note')
 assert page.locator('[data-ep-edit-form] [name=body]').input_value()=='Unsent private edit'
 assert page.locator('#eventPulse').get_attribute('data-app-unsent')=='true'
 page.locator('[data-ep-edit-close]').click();page.once('dialog',lambda d:d.accept())
 page.locator('[data-ep-discard]').click();assert page.locator('#eventPulse').get_attribute('data-app-unsent') is None
 draft('note');assert page.locator('[data-ep-edit-form] [name=body]').input_value()=='Grounded source context'
 page.locator('[data-ep-reject]').click();page.locator('[data-ep-editor]').wait_for(state='hidden')
 assert saved[2]['decision']=='reject'
 assert page.locator('#eventPulse').get_attribute('data-app-unsent') is None
 page.locator('[data-ep-motion]').click();assert page.locator('[data-ep-motion]').inner_text()=='Pause motion'
 page.locator('[data-ep-motion]').click()
 shots=root/'test-results';shots.mkdir(exist_ok=True)
 page.evaluate('''()=>{const label=document.createElement('p');label.textContent='LOCAL TEST · FIXTURE DATA · No live AI or database';label.style.cssText='color:#ffbd83;font:12px monospace;padding:12px;border:1px solid #6f5133;border-radius:8px';document.querySelector('#eventPulse').prepend(label);}''')
 page.screenshot(path=str(shots/'event-pulse-desktop.png'),full_page=True)
 for width in [390,320]:
  page.set_viewport_size({'width':width,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
 page.screenshot(path=str(shots/'event-pulse-mobile.png'),full_page=True)
 page.set_viewport_size({'width':1440,'height':1000})
 page.evaluate("accessTest.switchUser('tertius')");page.evaluate("accessTest.navigate('eventPulse')")
 page.wait_for_function('document.querySelector("[data-ep-project]").options.length===3')
 assert page.locator('[data-ep-project] option').all_text_contents()==['All accessible projects','Fragile','Loden']
 page.locator('[data-ep-project]').select_option('loden');page.wait_for_function('document.querySelector("[data-ep-status]").textContent.includes("Connected")')
 assert page.locator('[data-ep-run]').is_disabled()
 page.evaluate("accessTest.switchUser('viewer')");page.evaluate("accessTest.navigate('eventPulse')")
 page.locator('[data-ep-project]').select_option('fragile');assert page.locator('[data-ep-run]').is_disabled()
 page.evaluate("accessTest.switchUser('josh')");page.evaluate("accessTest.navigate('eventPulse')")
 page.wait_for_function('document.querySelector("[data-ep-project]").options.length===2')
 assert page.locator('[data-ep-project] option').all_text_contents()==['All accessible projects','Dusted.']
 assert page.locator('[data-ep-edit-form] [name=body]').input_value()==''
 assert page.locator('[data-ep-detail-body]').inner_text()==''
 assert page.locator('[data-ep-proposals]').inner_text()=='No drafts are waiting for a decision.'
 # An old snapshot arriving after an account switch cannot repopulate the next account.
 delay_next=True;page.locator('[data-ep-refresh]').click();page.wait_for_timeout(50)
 page.evaluate("accessTest.switchUser('tertius')")
 for r,data in held:
  try:answer(r,data)
  except Exception:pass
 page.evaluate("accessTest.navigate('eventPulse')")
 page.wait_for_function('document.querySelector("[data-ep-status]").textContent.includes("Connected")')
 assert 'Private Dusted launch' not in page.locator('[data-ep-events]').inner_text()
 for actor in ['cas','guest','studio']:
  page.evaluate(f"accessTest.switchUser('{actor}')")
  assert page.locator('.sidebar [data-view=eventPulse]').is_hidden()
  page.evaluate("accessTest.navigate('eventPulse')")
  assert not page.locator('#eventPulse').evaluate('(n)=>n.classList.contains("active")')
 page.evaluate("accessTest.switchUser('quan')");missing=True;page.evaluate("accessTest.navigate('eventPulse')")
 page.locator('[data-ep-setup]').wait_for(state='visible');assert page.locator('[data-ep-setup-link]').is_visible()
 missing=False;page.locator('[data-ep-refresh]').click();page.wait_for_function('document.querySelector("[data-ep-status]").textContent.includes("Connected")')
 assert page.evaluate('accessTest.pulseChannels.filter(x=>typeof x==="object").every(x=>x.table==="quest_pulse_events"&&["INSERT","UPDATE"].includes(x.event))')
 page.evaluate("accessTest.navigate('overview')")
 # General Q navigation uses the same current-permission guard.
 page.locator('#qaOpen').click();page.locator('#qaInput').fill('Q pull up event pulse');page.locator('#qaSend').click()
 page.wait_for_function('document.querySelector("#eventPulse").classList.contains("active")')
 # The owner gets the complete tested query, including its closing blocks and marker.
 page.goto('http://dashboard.test/setup-guide.html#event-pulse')
 page.wait_for_function('!document.querySelector("#copyEventPulse").disabled')
 setup_sql=page.locator('#eventPulseSql').input_value()
 assert setup_sql.rstrip().endswith('-- END QUEST EVENT PULSE SETUP')
 assert 'quest_pulse_decide' in setup_sql and 'commit;' in setup_sql
 assert (root/'supabase/migrations/20261201_event_pulse.sql').read_text() in setup_sql
 page.locator('#copyEventPulse').click()
 assert 'copied' in page.locator('#eventPulseSetupStatus').inner_text() or 'selected' in page.locator('#eventPulseSetupStatus').inner_text()
 page.goto('http://dashboard.test/setup/event-pulse-parts/Start-Here.html')
 assert page.locator('section').count()==8
 for i,section in enumerate(page.locator('section').all(),1):
  short_sql=section.locator('textarea').input_value()
  assert len(short_sql.splitlines())<=90
  assert short_sql.rstrip().endswith(f'-- END EVENT PULSE PART {i:02d} OF 8') if i<8 else short_sql.rstrip().endswith('-- END EVENT PULSE PART 8 OF 8')
  section.locator('button').click();assert 'copied' in section.locator('[role=status]').inner_text() or 'selected' in section.locator('[role=status]').inner_text()
 assert not errors,errors
 browser.close()
 print('PASS Event Pulse browser: actual app/sidebar/Q route, scoped activity and exact metrics, explicit AI review and draft decisions, failed-save retry, time zones, offline session drafts, account reset/late responses, editor/viewer/guest rules, setup recovery, metadata-only realtime, mobile 320/390px. Transport fixtures; no live provider calls.')
