"""Real private calendar UI with explicit Google/Gmail transport fixtures."""
from pathlib import Path
from urllib.parse import urlparse
import json,mimetypes
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
base=(root/'tests/member-access-fixture.js').read_text().replace("await state.switchUser('quan');window.ready=true;",'')
personal=(root/'tests/personal-workspace-fixture.js').read_text()
auth="db.auth={getSession:async()=>({data:{session:{access_token:'fixture-google-session-'+user.id}}})};\n"
fixture=base+personal+auth+(root/'tests/personal-calendar-fixture.js').read_text()+"\nwindow.googleBookingsReady=true;"
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
configured=True;linked=True;settings=True;fail_apply=False;calls=[];bookings=[];delayed=[];hold=False
proposal=dict(title='Sample massage booking',date='2030-04-03',time='09:00',time_zone='Asia/Tokyo',duration_minutes=None,location='Studio',notes='Booking logistics only')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);context=browser.new_context(viewport={'width':1280,'height':1000});page=context.new_page();errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def answer(r,data,status=200):r.fulfill(body=json.dumps(data),status=status,content_type='application/json')
 def route(r):
  global linked,settings,fail_apply,hold
  u=urlparse(r.request.url)
  if u.netloc=='accounts.google.com':return r.fulfill(body='<p>Google fixture redirect</p><script>location.replace("http://dashboard.test/google-booking-callback.html?code=fixture-code&state=fixture-state")</script>',content_type='text/html')
  if u.netloc!='dashboard.test':return r.fulfill(body='',content_type='text/css')
  if u.path=='/':return r.fulfill(body=html,content_type='text/html')
  if u.path=='/api/calendar-bookings':
   actor=r.request.headers.get('authorization','').removeprefix('Bearer fixture-google-session-');body=r.request.post_data_json if r.request.method=='POST' else {};action=body.get('action','status');calls.append(dict(actor=actor,action=action,body=body))
   if action=='status':
    data=dict(configured=configured,ai_configured=True,connection=dict(email='carol@example.test',label_id='Label_bookings' if settings else None,label_name='Bookings',time_zone='Africa/Johannesburg',sync_since='2026-12-01T00:00:00Z',last_sync_at=None) if linked and actor=='cas' else None,bookings=bookings if actor=='cas' else [],sync_mode='manual')
    if hold:hold=False;delayed.append((r,data));return
    return answer(r,data)
   if action=='connect':return answer(r,dict(url='https://accounts.google.com/fixture-authorize',state='fixture-state',verifier='v'*64))
   if action=='complete':
    assert actor=='cas' and body['state']=='fixture-state' and body['verifier']=='v'*64;linked=True;return answer(r,dict(connected=True,email='carol@example.test'))
   if action=='labels':return answer(r,dict(labels=[dict(id='Label_bookings',name='Bookings'),dict(id='Label_later',name='Future bookings')]))
   if action=='settings':assert body['label_id']=='Label_bookings';settings=True;return answer(r,dict(saved=True))
   if action=='sync':
    if not bookings:bookings.append(dict(id='booking1',owner_id='cas',subject='Session request',sender='Sample client',excerpt='3 April at 9AM Tokyo',proposal=proposal,state='review',revision=1,event_id='google-private-event'))
    return answer(r,dict(added=1,checked=1))
   if action=='apply':
    if fail_apply:fail_apply=False;return answer(r,dict(message='Google did not confirm the save. Retry this booking.'),503)
    assert body['details']['duration_minutes']==90 and body['details']['time_zone']=='Asia/Tokyo';bookings[0]['state']='imported';bookings[0]['google_url']='https://www.google.com/calendar/event?eid=fixture';return answer(r,dict(booking=bookings[0]))
   if action=='disconnect':linked=False;return answer(r,dict(disconnected=True,revoked=True))
   return answer(r,dict(saved=True))
  if u.path.startswith('/api/'):return answer(r,dict(configured=False,destinations=dict(private_notes=False,projects=[])))
  file=root/u.path.lstrip('/')
  if u.path.startswith('/setup/'):file=root/'dist'/u.path.lstrip('/')
  if file.name in ['home.js','d3.min.js']:return r.fulfill(body='',content_type='application/javascript')
  return r.fulfill(body=file.read_bytes() if file.is_file() else b'',content_type=mimetypes.guess_type(file)[0] or 'text/plain')
 page.route('**/*',route);page.goto('http://dashboard.test/');page.wait_for_function('window.googleBookingsReady')
 page.locator('[data-gb-status]').filter(has_text='Linked Google account').wait_for()
 assert not calls or all(c['action'] not in ['sync','apply'] for c in calls)
 page.locator('[data-gb-settings] [name=time_zone]').fill('Africa/Johannesburg')
 page.locator('[data-gb-settings] [name=label]').focus();page.wait_for_function('document.querySelector("[data-gb-settings] [name=label]").options.length===3')
 page.locator('[data-gb-settings] [name=label]').select_option('Label_bookings');page.locator('[data-gb-settings] [name=since]').fill('2026-12-01');page.locator('[data-gb-settings] [type=submit]').click()
 page.locator('[data-gb-sync]').click();page.locator('.booking-row button',has_text='Review appointment').click()
 assert page.locator('.booking-dialog [name=time_zone]').input_value()=='Asia/Tokyo';assert page.locator('.booking-dialog [name=duration_minutes]').input_value()==''
 page.locator('[data-gb-add]').click();assert not any(c['action']=='apply' for c in calls)
 page.locator('.booking-dialog [name=duration_minutes]').fill('90');fail_apply=True;page.locator('[data-gb-add]').click();page.locator('[data-gb-review-status]').filter(has_text='Retry this booking').wait_for()
 assert page.locator('.booking-dialog [name=duration_minutes]').input_value()=='90'
 context.set_offline(True);page.wait_for_function('!navigator.onLine');assert page.locator('[data-gb-add]').is_disabled();context.set_offline(False);page.wait_for_function('navigator.onLine')
 page.locator('[data-gb-add]').click();page.locator('.booking-dialog').wait_for(state='hidden');page.locator('.booking-row').filter(has_text='Added to both calendars').wait_for()
 assert page.locator('.booking-row a').get_attribute('href').startswith('https://www.google.com/calendar/')
 page.evaluate("accessTest.records.personal_calendar_events.push({id:'google-private-event',owner_id:'cas',title:'Sample massage booking',detail:'Booking logistics only',location:'Studio',event_date:'2030-04-03',event_time:'09:00:00',time_zone:'Asia/Tokyo',event_starts_at:'2030-04-03T00:00:00Z',revision:1})")
 page.locator('.booking-row button',has_text='Open in Quest').click();page.locator('#personalCalendarDialog').wait_for(state='visible');assert page.locator('#personalEventDate').input_value()=='2030-04-03';page.locator('#personalCalendarCancel').click()
 for width in [390,320]:page.set_viewport_size(dict(width=width,height=844));assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.set_viewport_size(dict(width=1280,height=1000));hold=True;page.locator('[data-gb-refresh]').click();page.wait_for_timeout(50)
 page.evaluate("accessTest.switchUser('tertius')")
 for r,data in delayed:
  try:answer(r,data)
  except Exception:pass
 assert page.locator('.booking-connection').is_hidden();assert page.locator('[data-gb-list]').inner_text()=='';assert page.locator('[data-gb-evidence]').inner_text()==''
 page.evaluate("accessTest.switchUser('cas')");page.evaluate("accessTest.navigate('personalCalendar')");page.locator('[data-gb-status]').filter(has_text='Linked Google account').wait_for()
 page.once('dialog',lambda d:d.accept());page.locator('[data-gb-disconnect]').click();page.locator('[data-gb-status]').filter(has_text='Google disconnected').wait_for()
 page.locator('[data-gb-connect]').click();page.wait_for_function('window.googleBookingsReady&&location.pathname==="/"&&document.querySelector("[data-gb-status]").textContent.includes("Linked Google account")')
 assert any(c['action']=='complete' for c in calls);assert 'booking_code' not in page.url;assert page.evaluate('sessionStorage.getItem("quest-google-booking-flow-v1")') is None
 configured=False;page.locator('[data-gb-refresh]').click();page.locator('[data-gb-setup]').wait_for(state='visible');assert page.locator('[data-gb-connect]').is_disabled()
 page.goto('http://dashboard.test/setup/google-bookings.html');page.wait_for_function('!document.querySelector("#copy").disabled');sql=page.locator('#sql').input_value();assert sql.rstrip().endswith('-- END QUEST GOOGLE BOOKINGS SETUP');page.locator('#copy').click();assert 'copied' in page.locator('#status').inner_text() or 'selected' in page.locator('#status').inner_text()
 # The owner helper generates a 32-byte key locally and keeps the same value on recopy.
 before=len(calls);page.locator('#generateKey').click()
 assert page.evaluate('atob(document.querySelector("#privateKey").value).length')==32
 assert len(calls)==before
 assert page.locator('#privateKey').get_attribute('type')=='password'
 page.evaluate('window.firstGeneratedKey=document.querySelector("#privateKey").value')
 page.locator('#generateKey').click();assert page.evaluate('document.querySelector("#privateKey").value===window.firstGeneratedKey')
 assert page.evaluate('!Object.values(localStorage).includes(document.querySelector("#privateKey").value)&&!Object.values(sessionStorage).includes(document.querySelector("#privateKey").value)')
 assert not errors,errors
 browser.close();print('PASS Google booking UI: real private calendar panel, custom labels with unsaved settings, explicit checks and reviewed duration, retry/offline preservation, mobile 320/390px, account isolation/late responses, redirect + PKCE cleanup, missing-config honesty and complete SQL copy. Transport fixtures only.')
