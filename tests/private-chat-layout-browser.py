"""Real chat controller: bottom composer, independent history, anchored reads and mobile keyboard fit."""
from pathlib import Path
import mimetypes,subprocess,sys
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM
root=Path(__file__).resolve().parents[1];out=root/'test-results';out.mkdir(exist_ok=True)
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture='\n'.join((root/'tests'/name).read_text() for name in ['member-access-fixture.js','private-chats-fixture.js'])+'''
rooms.push({id:'layout-room',name:'Sample conversation',project_id:null,room_kind:'direct',personal_owner_id:'tertius',created_by:'quan'});
accessTest.records.private_chat_members.push({room_id:'layout-room',user_id:'quan'},{room_id:'layout-room',user_id:'tertius'});
for(let i=0;i<80;i++)accessTest.records.private_chat_messages.push({id:'layout-'+i,room_id:'layout-room',user_id:i%2?'quan':'tertius',body:'Sample message '+i+(i%8===0?' · A longer message to check wrapping and comfortable reading on a narrow phone screen.':''),created_at:new Date(Date.UTC(2026,9,19,8,i)).toISOString()});
accessTest.profiles.quan.personal_workspace_ready=true;
const participantsRpc=db.rpc;db.rpc=async(name,args)=>name==='private_chat_participants'?{data:roomAllowed(args.chat_id,user.id)?accessTest.records.private_chat_members.filter(m=>m.room_id===args.chat_id).map(m=>accessTest.records.team_members.find(t=>t.user_id===m.user_id)):[]}:participantsRpc(name,args);
await accessTest.switchUser('quan');await privateChats.open('layout-room');window.chatLayoutReady=true;
'''
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
def route(r):
 url=r.request.url
 if url=='http://dashboard.test/':return r.fulfill(body=html,content_type='text/html')
 if url.startswith('http://dashboard.test/'):
  f=root/url.removeprefix('http://dashboard.test/').split('?')[0]
  if f.name in ('home.js','d3.min.js'):return r.fulfill(body='',content_type='application/javascript')
  return r.fulfill(body=f.read_bytes() if f.is_file() else b'',content_type=mimetypes.guess_type(f)[0] or 'text/plain')
 return r.fulfill(body='',content_type='text/css')
at_bottom='(()=>{const e=document.querySelector("#privateChatMessages");return e.scrollHeight-e.scrollTop-e.clientHeight<3})()'
anchor='''()=>{const e=document.querySelector('#privateChatMessages'),top=e.getBoundingClientRect().top;const n=Array.from(e.children).find(n=>n.getBoundingClientRect().bottom>top+2);return {id:n?.dataset.privateMessageId,offset:n?.getBoundingClientRect().top-top};}'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);context=b.new_context(viewport={'width':1440,'height':1000});context.route('**/*',route);page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://dashboard.test/');page.wait_for_function('window.chatLayoutReady');page.wait_for_function(at_bottom)
 assert page.locator('#privateChatMessages .post').count()==80
 def fit_check(page):
  page.wait_for_function('document.querySelector("#privateChatForm").getBoundingClientRect().bottom<=innerHeight+1')
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  box=page.locator('#privateChatSend').bounding_box();assert box['y']>=0 and box['y']+box['height']<=page.viewport_size['height']+1
  assert page.locator('#privateChatSend').evaluate('(e)=>{const r=e.getBoundingClientRect(),n=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return e===n||e.contains(n)}'),'Assistant must not cover Send'
 fit_check(page)
 assert page.locator('#privateChatMessages').evaluate('(e)=>e.scrollHeight>e.clientHeight+1000')
 assert page.evaluate('document.querySelector("#privateChatForm").getBoundingClientRect().top>=document.querySelector("#privateChatMessages").getBoundingClientRect().bottom')
 assert page.locator('#privateChatMessages .is-mine').count()==40 and page.locator('#privateChatMessages .is-theirs').count()==40
 page.screenshot(path=str(out/'private-chat-layout-desktop.png'))
 # A reader halfway through history stays on the same message after a realtime arrival.
 page.locator('#privateChatMessages').evaluate('(e)=>{e.scrollTop=e.scrollHeight/3;e.dispatchEvent(new Event("scroll"));}')
 before=page.evaluate(anchor);page.evaluate('window.retainedChatNode=document.querySelector("[data-private-message-id=layout-30]")')
 page.evaluate("accessTest.records.private_chat_messages.push({id:'layout-live',room_id:'layout-room',user_id:'tertius',body:'A new sample message',created_at:'2026-10-20T12:00:00Z'});accessTest.emitPrivate()")
 page.wait_for_function('document.querySelector("[data-private-message-id=layout-live]")');after=page.evaluate(anchor)
 assert before['id']==after['id'] and abs(before['offset']-after['offset'])<3,(before,after)
 assert page.evaluate('retainedChatNode===document.querySelector("[data-private-message-id=layout-30]")'),'Unchanged messages should retain their DOM'
 assert page.locator('#privateChatLatest').is_visible() and page.locator('#privateChatLatest').inner_text()=='New messages ↓'
 page.locator('#privateChatLatest').click();page.wait_for_function(at_bottom);assert page.locator('#privateChatLatest').is_hidden()
 # While following the latest message, incoming updates stay in view.
 page.evaluate("accessTest.records.private_chat_messages.push({id:'layout-live-2',room_id:'layout-room',user_id:'tertius',body:'Another new sample message',created_at:'2026-10-20T13:00:00Z'});accessTest.emitPrivate()")
 page.wait_for_function('document.querySelector("[data-private-message-id=layout-live-2]")');page.wait_for_function(at_bottom)
 text=page.locator('#privateChatText');text.fill('Keyboard send');text.press('Shift+Enter');text.type('Second line');text.evaluate('(e)=>e.dispatchEvent(new KeyboardEvent("keydown",{key:"Enter",isComposing:true,bubbles:true}))');assert page.evaluate('accessTest.writes.filter(w=>w.table==="private_chat_messages").length')==0;text.press('Enter')
 page.wait_for_function('document.querySelector("#privateChatText").value===""');assert page.evaluate('accessTest.writes.at(-1).values.body')=='Keyboard send\nSecond line';page.wait_for_function(at_bottom)
 page.evaluate('accessTest.failPrivateWrite=true');text.fill('Keep my unsent draft');page.locator('#privateChatSend').click();page.wait_for_function('document.querySelector("#privateChatStatus").textContent.includes("denied")');assert text.input_value()=='Keep my unsent draft'
 page.evaluate("accessTest.switchUser('josh')");page.wait_for_function('document.querySelector("#userName").textContent==="Josh"');assert page.locator('#privateChatMessages').inner_text()=='' and text.input_value()==''
 assert not errors,errors;context.close()
 # Touch input keeps Enter as a newline; a smaller visual viewport represents the on-screen keyboard.
 mobile=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True);mobile.route('**/*',route);page=mobile.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto('http://dashboard.test/');page.wait_for_function('window.chatLayoutReady');page.wait_for_function(at_bottom)
 text=page.locator('#privateChatText');text.fill('Mobile line');text.press('Enter');text.type('Another line');assert page.evaluate('accessTest.writes.filter(w=>w.table==="private_chat_messages").length')==0;assert '\n' in text.input_value();fit_check(page)
 page.screenshot(path=str(out/'private-chat-layout-phone.png'))
 for width,height in [(320,640),(390,420),(390,340)]:
  page.set_viewport_size({'width':width,'height':height});fit_check(page)
 page.screenshot(path=str(out/'private-chat-layout-keyboard.png'))
 assert not errors,errors;b.close()
print('PASS private chat layout: fixed bottom composer, independent message scrolling, incoming/outgoing bubbles, anchored history on realtime updates, latest-message jump and following, keyed message reuse, desktop Enter/Shift+Enter, touch newlines, failed-send drafts, account cleanup and 320/390px/keyboard-height fit.')
if '--regressions' in sys.argv:
 for name in ['private-chats-browser.py','direct-chat-browser.py','private-chat-files-browser.py','weed-diary-chat-browser.py','assistant-browser.py']:
  subprocess.run([sys.executable,str(root/'tests'/name)],cwd=root,check=True)
