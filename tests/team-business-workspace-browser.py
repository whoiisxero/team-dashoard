"""A shared-project member uses the real private business tools, with own records."""
from pathlib import Path
import json,mimetypes,subprocess
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture=''.join((root/'tests'/name).read_text() for name in ['member-access-fixture.js','personal-workspace-fixture.js','private-quotes-fixture.js','personal-calendar-fixture.js'])+'''
accessTest.records.team_members.push({user_id:'ako',display_name:'Ako'});
accessTest.profiles.ako={ready:true,is_admin:false,personal_only:false,personal_workspace_enabled:true,role_label:'Manager & CEO',personal_workspace_ready:true,personal_calendar_ready:true,project_mode:'all',shared_access:true,can_create_projects:true,editable_project_ids:null};
accessTest.rules.ako=['fragile','loden'];
P.personal_profiles.push({user_id:'ako',preferred_name:'Ako',business_name:'Fragile',welcome_note:'Your work, ideas and plans, together.',theme:'cyberpunk',density:'comfortable',text_size:'normal',time_zone:'Africa/Johannesburg',setup_complete:true});
P.personal_notes.push({id:'owner-secret',owner_id:'quan',kind:'business',category:'Fragile / Private',title:'OWNER_PRIVATE_SECRET',body:'Confidential owner plans',status:'open',revision:1});
P.personal_quotes.push({id:'carol-secret',owner_id:'cas',reference:'CAROL_PRIVATE_DOCUMENT',content:{business:'Ki Lifestyle',client:'CAROL_PRIVATE_CLIENT',kind:'quote',items:[],status:'draft'},total_cents:12345,revision:1});
db.auth={getSession:async()=>({data:{session:{access_token:'fixture-current-member-token-'+user.id}}})};
await accessTest.switchUser('ako');window.teamBusinessReady=true;
'''
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);context=browser.new_context(viewport={'width':1440,'height':1050});page=context.new_page();errors=[];booking_calls=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  url=r.request.url
  if url=='http://dashboard.test/':return r.fulfill(body=html,content_type='text/html')
  if '/api/trading-access' in url:return r.fulfill(body=json.dumps({'allowed':'token-ako' in r.request.headers.get('authorization','')}),content_type='application/json')
  if '/api/calendar-bookings' in url:
   booking_calls.append(r.request.method)
   return r.fulfill(body=json.dumps({'configured':False,'ai_configured':False,'connection':None,'bookings':[]}),content_type='application/json')
  if url.startswith('http://dashboard.test/'):
   file=root/url.removeprefix('http://dashboard.test/').split('?')[0]
   if file.name in ['home.js','d3.min.js']:return r.fulfill(body='',content_type='application/javascript')
   return r.fulfill(body=file.read_bytes() if file.is_file() else b'',content_type=mimetypes.guess_type(file)[0] or 'text/plain')
  return r.fulfill(body='',content_type='text/css')
 context.route('**/*',route);page.goto('http://dashboard.test/');page.wait_for_function('window.teamBusinessReady')
 assert page.locator('#overview').is_visible();assert page.locator('#userName').inner_text()=='Ako';assert page.locator('#memberRoleLabel').inner_text()=='Manager & CEO'
 assert page.locator('#overview #worldGlobe').is_visible();assert page.locator('#personalGlobe').is_hidden()
 assert page.locator('#fragileShortcut').evaluate('(e)=>!e.hidden')
 for view in ['projects','globe','writing','personalCalendar','quotes','invoices','businessStudio','personalSetup','myDay','files','search','activity','eventPulse']:
  assert page.locator('.sidebar [data-view='+view+']').count()>0,view
  assert page.locator('.sidebar [data-view='+view+']').first.evaluate('(e)=>!e.hidden'),view
 for view in ['members','fragilePersonal','weedDiary','kiLifestylePreview','dusted']:
  assert page.locator('.sidebar [data-view='+view+']').is_hidden(),view
  page.evaluate('(id)=>accessTest.navigate(id)',view);assert not page.locator('#'+view).is_visible(),view
 page.locator('#overview [data-navigation-tabs=home] [data-view=personalHome]').click();page.wait_for_function('document.querySelector("#personalWelcome").textContent==="Welcome back, Ako"')
 assert 'OWNER_PRIVATE_SECRET' not in page.locator('#personalHome').inner_text()
 page.locator('.sidebar [data-view=writing]').first.click();page.wait_for_function('!document.querySelector("#writingNew").disabled')
 assert 'OWNER_PRIVATE_SECRET' not in page.locator('#writing').inner_text();assert 'Private thoughts' not in page.locator('#writing').inner_text()
 page.locator('#writingNew').click();page.locator('#personalNoteTitle').fill('Ako own idea');page.locator('#personalNoteBody').fill('Private Ako writing');page.locator('#personalNoteSave').click();page.wait_for_function('!document.querySelector("#personalNoteDialog").open')
 assert page.evaluate('accessTest.records.personal_notes.find(n=>n.title==="Ako own idea").owner_id')=='ako'
 page.locator('.sidebar-quick [data-view=calendar]').click();page.locator('#calendar [data-view=personalCalendar]').click();page.wait_for_function('!document.querySelector("#personalCalendarAdd").disabled')
 assert 'Owner confidential event' not in page.locator('#personalCalendar').inner_text()
 page.locator('#personalCalendarAdd').click();page.locator('#personalEventTitle').fill('Ako own appointment');page.locator('#personalEventDate').fill('2030-04-03');page.locator('#personalEventAllDay').uncheck();page.locator('#personalEventTime').fill('14:00');page.locator('#personalCalendarSave').click();page.wait_for_function('!document.querySelector("#personalCalendarDialog").open')
 assert page.evaluate('accessTest.records.personal_calendar_events.find(e=>e.title==="Ako own appointment").owner_id')=='ako'
 assert page.locator('[data-gb-connect]').is_disabled();assert page.locator('[data-gb-setup]').is_visible();assert booking_calls and all(x=='GET' for x in booking_calls)
 page.locator('.sidebar [data-view=quotes]').first.click();page.wait_for_function('!document.querySelector("#quoteNew").disabled');assert 'CAROL_PRIVATE' not in page.locator('#quoteList').inner_text()
 page.locator('#quoteNew').click();assert page.locator('#quoteBusiness').input_value()=='Fragile'
 page.locator('#quoteClient').fill('Sample Ako client');page.locator('[data-description]').fill('Sample service');page.locator('[data-price]').fill('125.50');page.locator('[data-quantity]').fill('2');page.locator('#quoteSave').click();page.wait_for_function('!document.querySelector("#quoteDialog").open')
 assert page.evaluate('accessTest.records.personal_quotes.find(q=>q.content.client==="Sample Ako client").owner_id')=='ako'
 with page.expect_popup() as pop:page.locator('#quoteList button',has_text='Print / save PDF').click()
 printed=pop.value;printed.wait_for_function('document.querySelector(".document-meta")');assert printed.locator('.business h1').inner_text()=='Fragile';assert printed.locator('.document-logo').count()==0;assert printed.locator('table tbody tr').count()==1
 printed.pdf(path=str(root/'test-results/ako-quote-sample.pdf'),format='A4',print_background=True);printed.close()
 page.locator('.sidebar [data-view=invoices]').first.click();page.locator('#quoteNew').click();page.locator('#quoteClient').fill('Sample Ako invoice client');page.locator('[data-description]').fill('Sample work');page.locator('[data-price]').fill('250');page.locator('#quoteSave').click();page.wait_for_function('!document.querySelector("#quoteDialog").open')
 assert page.evaluate('accessTest.records.personal_quotes.some(q=>q.owner_id==="ako"&&q.content.kind==="invoice")')
 # The same Ki Lifestyle renderer can be tested with Ako's own sample records.
 page.locator('.sidebar [data-view=personalSetup]').click();page.locator('#personalBusinessName').fill('Ki Lifestyle test');page.locator('#personalSetupSave').click()
 page.wait_for_function("document.querySelector('#businessStudioTitle').textContent==='Ki Lifestyle test'")
 page.locator('.sidebar [data-view=invoices]').click();page.wait_for_function('!document.querySelector("#quoteNew").disabled')
 page.locator('#quoteNew').click();page.locator('#quoteClient').fill('Ki demo in Ako account');page.locator('[data-description]').fill('Sample massage');page.locator('[data-price]').fill('100');page.locator('#quoteSave').click();page.wait_for_function('!document.querySelector("#quoteDialog").open')
 with page.expect_popup() as pop:page.locator('#quoteList .card',has_text='Ki demo in Ako account').get_by_role('button',name='Print / save PDF').click()
 ki=pop.value;ki.wait_for_function('document.querySelector(".document-logo")?.naturalWidth>0');assert 'CAROL_PRIVATE' not in ki.locator('body').inner_text()
 # A capability downgrade clears private UI and closes open document windows.
 page.evaluate('accessTest.profiles.ako.personal_workspace_enabled=false;accessTest.refresh()')
 page.wait_for_function('document.querySelector(".sidebar [data-view=quotes]").hidden');assert ki.is_closed();assert page.locator('#quoteList').inner_text()==''
 page.evaluate("accessTest.switchUser('cas')");page.wait_for_function('document.querySelector("#userName").textContent==="Cas"')
 page.evaluate("accessTest.navigate('quotes')");assert 'Sample Ako' not in page.locator('#quoteList').inner_text();assert page.locator('.sidebar [data-view=projects]').is_hidden()
 page.evaluate("accessTest.profiles.ako.personal_workspace_enabled=true;accessTest.switchUser('ako')");page.wait_for_function('document.querySelector("#userName").textContent==="Ako"')
 for width in [390,320]:page.set_viewport_size({'width':width,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 page.set_viewport_size({'width':1440,'height':1050});page.screenshot(path=str(root/'test-results/ako-dashboard-preview.png'),full_page=True)
 # Copy the complete exported setup, including dollar-quoted functions.
 setup=root/'test-results/team-workspace-sample-setup.html'
 subprocess.run(['node','scripts/build-team-workspace-setup.mjs','member@example.test','Manager',str(setup)],cwd=root,check=True)
 guide=browser.new_page();guide.set_content(setup.read_text());guide.evaluate("Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copiedSQL=text;}}})")
 guide.locator('#copy').click();guide.wait_for_function('typeof copiedSQL==="string"')
 expected=setup.with_suffix('.sql').read_text();assert guide.evaluate('copiedSQL')==expected;assert 'as $$' in expected and 'end $team_workspace$;' in expected
 guide.evaluate("document.querySelector('#query').value=document.querySelector('#query').value.slice(0,-100)");guide.locator('#copy').click();assert 'incomplete' in guide.locator('#status').inner_text()
 assert not errors,errors
 browser.close();print('PASS team business UI: owner-style Home/globe, Manager & CEO title, shared project navigation, own notes/calendar/quotes/invoices, matching PDF branding, separate Carol records, Google setup state, owner-private route guards, revocation/document cleanup, account switching and mobile widths. Transport fixtures only.')
