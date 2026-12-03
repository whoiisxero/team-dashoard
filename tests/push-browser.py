"""Exercise per-device consent, preferences and account cleanup with transport fixtures."""
from pathlib import Path
import mimetypes,json,base64,threading
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM
from full_access_fixture import full_access_fixture
root=Path(__file__).resolve().parents[1];out=root/'test-results';out.mkdir(exist_ok=True)
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture=(root/'tests/notifications-fixture.js').read_text().replace("user={id:'quan'};calendarEvents", "db.auth={getSession:async()=>({data:{session:{access_token:'fixture-signed-in-member-token'}}})};user={id:'quan'};calendarEvents")
html=full_access_fixture(html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>'))
stub=r"""
window.pushTest={requests:0,permission:'default',binding:null,unsubscribed:0,subscription:null,swMessages:[]};
window.Notification={get permission(){return pushTest.permission},requestPermission:async()=>{pushTest.requests++;pushTest.permission='granted';return 'granted'}};
window.PushManager=class{};
const device={endpoint:'https://fcm.googleapis.com/fcm/send/browser-fixture',toJSON(){return {endpoint:this.endpoint,keys:{p256dh:'B'+'A'.repeat(86),auth:'A'.repeat(22)}}},unsubscribe:async()=>{pushTest.unsubscribed++;pushTest.subscription=null;return true;}};
const reg={active:{postMessage(data,ports){pushTest.swMessages.push(data);pushTest.binding=data.binding;ports[0].postMessage({ok:true});}},waiting:null,addEventListener(){},pushManager:{getSubscription:async()=>pushTest.subscription,subscribe:async()=>{pushTest.subscription=device;return device;}}};
const worker={ready:Promise.resolve(reg),controller:reg.active,addEventListener(){},register:async()=>reg,getRegistration:async()=>reg};
Object.defineProperty(navigator,'serviceWorker',{value:worker,configurable:true});
"""
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);page=b.new_page(viewport={'width':1440,'height':1000});page.add_init_script(stub);errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 state={'configured':True,'enabled':False,'owner':None,'requests':[]}
 def route(r):
  url=r.request.url
  if url=='http://localhost/':return r.fulfill(body=html,content_type='text/html')
  if '/api/push' in url:
   d=r.request.post_data_json;state['requests'].append(d);a=d['action']
   if a=='config':return r.fulfill(json={'configured':state['configured'],'public_key':base64.urlsafe_b64encode(b'\x04'+b'a'*64).decode().rstrip('='),'message':state.get('setup_message')})
   if a=='save':state['enabled']=True;state['owner']='quan';return r.fulfill(json={'enabled':True,'binding':'00000000-0000-4000-8000-000000000001'})
   if a=='status':return r.fulfill(json={'enabled':state['enabled'],'binding':'00000000-0000-4000-8000-000000000001','messages':True,'work':False,'reminders':True})
   if a=='remove':state['enabled']=False;return r.fulfill(json={'enabled':False})
   if a=='test':return r.fulfill(json={'accepted':True,'message':'The push service accepted the test. Check this device for its notification.'})
   raise AssertionError(a)
  if url.startswith('http://localhost/'):
   f=root/url.removeprefix('http://localhost/').split('?')[0]
   if f.name in ('home.js','d3.min.js'):return r.fulfill(body='',content_type='application/javascript')
   return r.fulfill(body=f.read_bytes() if f.is_file() else b'',content_type=mimetypes.guess_type(f)[0] or 'text/plain')
  return r.fulfill(body='',content_type='text/css')
 page.route('**/*',route);page.goto('http://localhost/');page.wait_for_function('window.ready');page.wait_for_function('!document.querySelector("[data-push-enable]").disabled')
 assert page.evaluate('pushTest.requests')==0,'No automatic permission prompt'
 page.locator('[data-push-enable]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("Enabled")')
 assert page.evaluate('pushTest.requests')==1;assert page.evaluate('pushTest.binding')
 assert len([r for r in state['requests'] if r['action']=='save'])==1
 page.locator('[data-push-preferences] [name=work]').uncheck();page.locator('[data-push-save]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("preferences saved")')
 assert [r for r in state['requests'] if r['action']=='save'][-1]['work'] is False
 page.locator('[data-push-test]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("accepted")')
 page.screenshot(path=str(out/'quest-push-desktop.png'))
 for width in (390,320):
  page.set_viewport_size({'width':width,'height':844});page.wait_for_function('document.querySelector("#sidebar").getBoundingClientRect().right<=0');assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  if width==390:page.locator('.quest-push-settings').screenshot(path=str(out/'quest-push-phone.png'))
 page.locator('[data-push-disable]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("disabled")');assert page.evaluate('pushTest.binding') is None
 page.locator('[data-push-enable]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("Enabled")');assert page.evaluate('pushTest.requests')==1
 state['enabled']=False;page.evaluate("inboxTest.switchUser('tertius')");page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("off for this account")');assert page.evaluate('pushTest.binding') is None;assert page.evaluate('pushTest.unsubscribed')>=2
 assert page.evaluate('pushTest.requests')==1
 state['configured']=False;page.locator('[data-push-refresh]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("owner activation")');assert page.locator('[data-push-enable]').is_disabled()
 state['setup_message']='This Vercel deployment is missing: SUPABASE_SERVICE_ROLE_KEY. Link it to Quest Production, then redeploy.';page.locator('[data-push-refresh]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("SUPABASE_SERVICE_ROLE_KEY")');assert page.locator('[data-push-enable]').is_disabled()
 state['setup_message']='Supabase background push is not active. Run the complete activation SQL.';page.locator('[data-push-refresh]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("background push is not active")')
 state['configured']=True;page.evaluate("pushTest.permission='denied'");page.locator('[data-push-refresh]').click();page.wait_for_function('document.querySelector("[data-push-status]").textContent.includes("blocked")');assert page.locator('[data-push-enable]').is_disabled()
 assert not errors,errors;b.close()
 # Exercise the actual built service worker and IndexedDB, without a provider or subscription.
 class Static(SimpleHTTPRequestHandler):
  def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(root/'dist'),**kwargs)
  def log_message(self,*args):pass
  def do_GET(self):
   if self.path=='/':
    self.send_response(200);self.send_header('Content-Type','text/html');self.end_headers();self.wfile.write(b'<title>Quest worker test</title><script>navigator.serviceWorker.register("/service-worker.js")</script>');return
   super().do_GET()
 server=ThreadingHTTPServer(('127.0.0.1',0),Static);threading.Thread(target=server.serve_forever,daemon=True).start();base='http://localhost:'+str(server.server_port)
 b=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);context=b.new_context();context.grant_permissions(['notifications'],origin=base);page=context.new_page();cdp=context.new_cdp_session(page);registrations=[]
 cdp.on('ServiceWorker.workerRegistrationUpdated',lambda event:registrations.extend(event['registrations']));cdp.send('ServiceWorker.enable');page.goto(base);page.wait_for_function('navigator.serviceWorker.controller!==null');page.wait_for_function('navigator.serviceWorker.ready.then(r=>!!r.active)')
 assert registrations
 registration_id=next(r['registrationId'] for r in reversed(registrations) if not r.get('isDeleted'))
 bind="""async value=>{const r=await navigator.serviceWorker.ready;return new Promise(resolve=>{const c=new MessageChannel();c.port1.onmessage=e=>resolve(e.data);r.active.postMessage({type:'QUEST_PUSH_BIND',binding:value},[c.port2]);});}"""
 binding='00000000-0000-4000-8000-000000000001';assert page.evaluate(bind,binding)['ok']
 cdp.send('ServiceWorker.deliverPushMessage',{'origin':base,'registrationId':registration_id,'data':json.dumps({'v':1,'binding':binding,'tag':'quest-'+binding,'title':'Private actor','url':'https://evil.test/'})})
 page.wait_for_function('navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(n=>n.length===1)')
 notification=page.evaluate('navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(n=>({title:n[0].title,body:n[0].body,data:n[0].data,icon:n[0].icon}))')
 assert notification['title']=='Quest' and 'Private' not in notification['body'];assert notification['data']=={'quest':True};assert notification['icon'].endswith('/icons/quest-192.png')
 assert page.evaluate(bind,None)['ok'];page.wait_for_function('navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(n=>n.length===0)')
 cdp.send('ServiceWorker.deliverPushMessage',{'origin':base,'registrationId':registration_id,'data':json.dumps({'v':1,'binding':binding,'tag':'quest-'+binding})});page.wait_for_timeout(300)
 assert page.evaluate('navigator.serviceWorker.ready.then(r=>r.getNotifications()).then(n=>n.length)')==0,'Signed-out binding blocks stale pushes'
 # The self-contained activation guide generates a real VAPID key pair and complete private SQL locally.
 page.goto(base+'/setup/push.html');page.locator('#generate').click();page.wait_for_function('!document.querySelector("#downloadSql").disabled')
 assert len(page.locator('#publicKey').input_value())==87 and len(page.locator('#privateKey').input_value())==43 and len(page.locator('#dispatchSecret').input_value())==64
 with page.expect_download() as downloaded:page.locator('#downloadSql').click()
 setup=Path(downloaded.value.path()).read_text();assert setup.endswith('-- END COMPLETE QUEST PUSH ACTIVATION\n');assert "select public.quest_configure_push('" in setup
 with page.expect_download() as downloaded:page.locator('#downloadEnv').click()
 private_env=Path(downloaded.value.path()).read_text();assert private_env.count('\n')==3 and 'WEB_PUSH_PRIVATE_KEY=' in private_env
 # Reuse the saved dispatch secret without replacing the member-facing VAPID keys.
 page.locator('#existingSecret').fill('invalid');page.locator('#useExisting').click();assert page.locator('#copySql').is_disabled()
 saved_secret='d'*64;page.locator('#existingSecret').fill(saved_secret);page.locator('#useExisting').click();assert page.locator('#downloadEnv').is_disabled()
 assert page.locator('#publicKey').input_value()=='' and page.locator('#privateKey').input_value()==''
 with page.expect_download() as downloaded:page.locator('#downloadSql').click()
 setup=Path(downloaded.value.path()).read_text();assert "quest_configure_push('"+saved_secret+"')" in setup
 assert 'create extension if not exists pg_cron;' in setup and 'create extension if not exists pg_net with schema extensions;' in setup
 assert setup.endswith('-- END COMPLETE QUEST PUSH ACTIVATION\n')
 b.close();server.shutdown()
print('PASS push UI: no automatic prompt, explicit enable, per-device categories, test acceptance wording, disable, shared-account binding cleanup, permission/setup failures and 320/390px layouts. Transport mocked.')
print('PASS real service worker: push payload handling, neutral text, opaque IndexedDB binding, stale-account suppression and actual local key/activation downloads. No provider delivery performed.')
