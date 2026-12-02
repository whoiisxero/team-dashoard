"""A hybrid member keeps the same chosen theme across team and personal pages."""
from pathlib import Path
import mimetypes
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture=''.join((root/'tests'/file).read_text() for file in ['member-access-fixture.js','personal-workspace-fixture.js'])+'''
accessTest.records.team_members.push({user_id:'ako',display_name:'Ako'});
accessTest.profiles.ako={ready:true,is_admin:false,personal_only:false,personal_workspace_enabled:true,personal_workspace_ready:true,personal_calendar_ready:true,project_mode:'all',shared_access:true,can_create_projects:true};
accessTest.rules.ako=['fragile','loden'];
P.personal_profiles.push({user_id:'ako',preferred_name:'Ako',business_name:'Fragile',welcome_note:'Your work',theme:'cyberpunk',density:'comfortable',text_size:'normal',time_zone:'Africa/Johannesburg',setup_complete:true});
await accessTest.switchUser('ako');window.themeReady=true;
'''
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);page=browser.new_page(viewport={'width':1440,'height':1050});errors=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 page.add_init_script("localStorage.setItem('quest-layout-colour','rose')")
 def route(r):
  if r.request.url=='http://dashboard.test/':return r.fulfill(body=html,content_type='text/html')
  if r.request.url.startswith('http://dashboard.test/'):
   file=root/r.request.url.removeprefix('http://dashboard.test/').split('?')[0]
   if file.name in ['home.js','d3.min.js']:return r.fulfill(body='',content_type='application/javascript')
   return r.fulfill(body=file.read_bytes() if file.is_file() else b'',content_type=mimetypes.guess_type(file)[0] or 'text/plain')
  return r.fulfill(body='',content_type='text/css')
 page.route('**/*',route);page.goto('http://dashboard.test/');page.wait_for_function('window.themeReady&&document.querySelector("#businessStudioTitle").textContent==="Fragile"')
 def theme(value):page.wait_for_function('(value)=>document.documentElement.dataset.theme===value&&document.querySelector("#layoutColour").value===value',arg=value)
 theme('cyberpunk')
 for view in ['personalHome','overview','businessStudio','writing','overview']:
  page.evaluate('(view)=>accessTest.navigate(view)',view);theme('cyberpunk')
 if page.locator('#colourPanel').is_hidden():page.locator('[popovertarget=colourPanel]').click()
 page.locator('#layoutColour').select_option('blue');theme('blue')
 for view in ['personalHome','businessStudio','overview','personalSetup']:
  page.evaluate('(view)=>accessTest.navigate(view)',view);theme('blue')
 page.wait_for_function('document.querySelector("#personalTheme").value==="blue"')
 page.locator('#personalTheme').select_option('violet');page.locator('#personalSetupSave').click();page.wait_for_function('document.querySelector("#personalHome").classList.contains("active")');theme('violet')
 page.evaluate("accessTest.navigate('overview')");theme('violet')
 page.evaluate("accessTest.switchUser('cas')");page.wait_for_function('document.querySelector("#userName").textContent==="Cas"');theme('rose')
 page.evaluate("accessTest.switchUser('ako')");page.wait_for_function('document.querySelector("#userName").textContent==="Ako"');theme('violet')
 page.evaluate("()=>{window.originalThemeSet=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new DOMException('Blocked','SecurityError')};}")
 if page.locator('#colourPanel').is_hidden():page.locator('[popovertarget=colourPanel]').click()
 page.locator('#layoutColour').select_option('green');theme('green')
 page.evaluate("accessTest.navigate('personalHome')");theme('green');page.evaluate("accessTest.navigate('overview')");theme('green')
 assert not errors,errors
 browser.close();print('PASS member themes: saved preference applies on Home, unchanged across workspace/business/notes, toolbar choice survives navigation, explicit settings persist, account separation and blocked-storage session choice.')
