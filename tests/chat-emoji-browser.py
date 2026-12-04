"""Actual emoji picker integration with scoped chat transport fixtures."""
from pathlib import Path
import mimetypes,subprocess,sys
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM
root=Path(__file__).resolve().parents[1];out=root/'test-results';out.mkdir(exist_ok=True)
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture='\n'.join((root/'tests'/name).read_text() for name in ['member-access-fixture.js','private-chats-fixture.js'])+"\naccessTest.openChat=id=>privateChats.open(id);await accessTest.openChat('jen-room');window.emojiReady=true;"
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
def route(r):
 url=r.request.url
 if url=='http://dashboard.test/':return r.fulfill(body=html,content_type='text/html')
 if url.startswith('http://dashboard.test/'):
  f=root/url.removeprefix('http://dashboard.test/').split('?')[0]
  if f.name in ('home.js','d3.min.js'):return r.fulfill(body='',content_type='application/javascript')
  return r.fulfill(body=f.read_bytes() if f.is_file() else b'',content_type=mimetypes.guess_type(f)[0] or 'text/plain')
 return r.fulfill(body='',content_type='text/css')
def setup(context,errors):
 context.route('**/*',route);page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)));page.goto('http://dashboard.test/');page.wait_for_function('window.emojiReady&&!document.querySelector("#privateChatEmojiButton").disabled');return page
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);errors=[];context=browser.new_context(viewport={'width':1366,'height':1000});page=setup(context,errors)
 text=page.locator('#privateChatText');toggle=page.locator('#privateChatEmojiButton');panel=page.locator('#privateChatEmojiPicker');search=panel.get_by_role('searchbox',name='Search emoji')
 text.fill('Hello world');text.evaluate('(e)=>e.setSelectionRange(6,6)');toggle.click();assert panel.is_visible() and toggle.get_attribute('aria-expanded')=='true'
 search.fill('purple heart');panel.get_by_role('button',name='Purple heart',exact=True).click();assert text.input_value()=='Hello 💜world';assert text.evaluate('(e)=>e.selectionStart')==8;assert panel.is_hidden()
 assert page.evaluate('accessTest.writes.filter(w=>w.table==="private_chat_messages").length')==0
 assert page.evaluate('QuestApp.hasUnsentWork()'),'Choosing an emoji is an unsent draft, never an automatic send'
 toggle.click();assert panel.get_by_role('tab',name='Recent',exact=True).get_attribute('aria-selected')=='true';assert panel.get_by_role('button',name='Purple heart',exact=True).is_visible();panel.get_by_role('button',name='Close emoji picker').click()
 text.fill('Choose this word');text.evaluate('(e)=>e.setSelectionRange(7,11)');toggle.click();search.fill('smiling face');panel.get_by_role('button',name='Smiling face',exact=True).click();assert text.input_value()=='Choose 😊 word'
 toggle.click();panel.get_by_role('tab',name='Faces',exact=True).click();first=panel.locator('.chat-emoji-choice').first;first.focus();first.press('ArrowRight');assert page.evaluate('document.activeElement.getAttribute("aria-label")')=='Big smile';page.keyboard.press('Enter');assert '😃' in text.input_value();assert panel.is_hidden()
 toggle.click();search.fill('no such emoji 123');assert panel.locator('.chat-emoji-choice').count()==0;assert 'No matching emoji' in panel.inner_text();search.press('Escape');assert panel.is_hidden();assert toggle.evaluate('(e)=>document.activeElement===e')
 toggle.click();page.locator('#privateChatTitle').click();assert panel.is_hidden()
 text.fill('x'*4000);toggle.click();search.fill('purple heart');panel.get_by_role('button',name='Purple heart',exact=True).click();assert text.input_value()=='x'*4000;assert 'message is full' in panel.inner_text();panel.get_by_role('button',name='Close emoji picker').click()
 text.evaluate('(e)=>e.setSelectionRange(3998,4000)');toggle.click();search.fill('purple heart');panel.get_by_role('button',name='Purple heart',exact=True).click();assert text.input_value()=='x'*3998+'💜';assert text.evaluate('(e)=>e.value.length')==4000
 text.fill('');toggle.click();search.fill('clapping');panel.get_by_role('button',name='Clapping hands',exact=True).click();page.locator('#privateChatSend').click();page.wait_for_function('document.querySelector("#privateChatText").value===""');assert page.evaluate('accessTest.writes.at(-1).values.body')=='👏'
 text.fill('Draft in unavailable room');toggle.click();page.evaluate('accessTest.failPrivateRead=true');page.locator('#privateChatRefresh').click();page.wait_for_function('document.querySelector("#privateChatText").disabled');assert toggle.is_disabled() and panel.is_hidden();assert text.input_value()==''
 page.evaluate("async()=>{accessTest.failPrivateRead=false;await accessTest.openChat('jen-room');}");page.wait_for_function('!document.querySelector("#privateChatEmojiButton").disabled');text.fill('Keep my draft');toggle.click();page.evaluate("accessTest.navigate('overview')");page.wait_for_function('document.querySelector("#privateChatEmojiPicker").hidden');assert text.input_value()=='Keep my draft'
 page.evaluate("accessTest.openChat('jen-room')");page.wait_for_function('!document.querySelector("#privateChatEmojiButton").disabled');toggle.click();page.evaluate("accessTest.switchUser('josh')");page.wait_for_function('document.querySelector("#userName").textContent==="Josh"');assert panel.is_hidden() and text.input_value()=='';assert panel.locator('.chat-emoji-choice').count()==0
 assert not errors,errors;context.close()
 for width,height,fallback in [(390,844,False),(320,640,False),(390,340,False),(390,844,True)]:
  context=browser.new_context(viewport={'width':width,'height':height},is_mobile=True,has_touch=True)
  if fallback:context.add_init_script('HTMLElement.prototype.showPopover=undefined;HTMLElement.prototype.hidePopover=undefined;')
  page=setup(context,errors);text=page.locator('#privateChatText');text.fill('Phone ');text.evaluate('(e)=>e.setSelectionRange(e.value.length,e.value.length)');page.locator('#privateChatEmojiButton').click();panel=page.locator('#privateChatEmojiPicker');assert panel.is_visible()
  box=panel.bounding_box();assert box['x']>=0 and box['y']>=0 and box['x']+box['width']<=width+1 and box['y']+box['height']<=height+1,box
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
  if width==390 and height==844 and not fallback:page.screenshot(path=str(out/'chat-emoji-phone.png'))
  panel.get_by_role('tab',name='Hearts',exact=True).click();panel.get_by_role('button',name='Red heart',exact=True).click();assert text.input_value()=='Phone ❤️';assert panel.is_hidden()
  assert page.evaluate('accessTest.writes.filter(w=>w.table==="private_chat_messages").length')==0;context.close()
 assert not errors,errors;browser.close()
print('PASS chat emoji picker: cursor/selection insertion, emoji-only sends, no auto-send, search/categories/recent choices, keyboard and Escape/outside dismissal, length limits, locked drafts, account/navigation cleanup, phone/keyboard viewport fit and native-popover fallback. All messages are fixtures.')
if '--regressions' in sys.argv:
 for name in ['private-chat-layout-browser.py','private-chats-browser.py','private-chat-files-browser.py']:
  subprocess.run([sys.executable,str(root/'tests'/name)],cwd=root,check=True)
