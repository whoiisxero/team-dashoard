"""Owner layout preview: real UI, sample-only data, no permission or business writes."""
from pathlib import Path
import mimetypes,subprocess
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM
root=Path(__file__).resolve().parents[1]
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture=''.join((root/'tests'/name).read_text() for name in ['member-access-fixture.js','personal-workspace-fixture.js','private-quotes-fixture.js'])+'''
accessTest.records.personal_notes.push({id:'carol-secret',owner_id:'cas',kind:'business',category:'Ki Lifestyle services',title:'REAL_CAROL_NOTE',body:'REAL_CAROL_PRIVATE_BODY',status:'open',revision:1});
accessTest.records.personal_quotes.push({id:'private-quote',owner_id:'cas',reference:'PRIVATE_CAROL_REFERENCE',content:{kind:'quote',client:'REAL_CLIENT_SECRET',business:'Ki Lifestyle',status:'draft',items:[{description:'REAL_PRIVATE_SERVICE',quantity:1,unit_cents:12345}]},total_cents:12345});
await accessTest.switchUser('quan');window.ownerKiReady=true;
'''
html=html.replace('</script></body>',fixture+'</script></body>')
subprocess.run(['node','scripts/build-ki-lifestyle-preview.mjs'],cwd=root,check=True)
with sync_playwright() as p:
 browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);context=browser.new_context(viewport={'width':1440,'height':1050});page=context.new_page();errors=[];network=[]
 page.on('pageerror',lambda e:errors.append(str(e)))
 def route(r):
  url=r.request.url;network.append(url)
  if url=='http://dashboard.test/':return r.fulfill(body=html,content_type='text/html')
  if url.startswith('http://dashboard.test/'):
   file=root/url.removeprefix('http://dashboard.test/').split('?')[0]
   if file.name in ['home.js','d3.min.js']:return r.fulfill(body='',content_type='application/javascript')
   return r.fulfill(body=file.read_bytes() if file.is_file() else b'',content_type=mimetypes.guess_type(file)[0] or 'text/plain')
  return r.fulfill(body='',content_type='text/css')
 context.route('**/*',route);page.goto('http://dashboard.test/');page.wait_for_function('window.ownerKiReady')
 page.locator('.sidebar [data-view=kiLifestylePreview]').click();view=page.locator('#kiLifestylePreview');assert view.is_visible()
 assert 'Sample content' in view.inner_text();assert page.locator('.ki-preview-logo').evaluate('(i)=>i.naturalWidth>0')
 before=page.evaluate('({team:accessTest.writes.length,notes:accessTest.personal.writes.length,quotes:accessTest.quotes.attempts.length})')
 for section in ['studio','services','quotes','invoices','calendar','bookings']:
  page.locator('[data-ki-tab='+section+']').click();assert page.locator('#kiPreview-'+section).is_visible()
  assert 'REAL_' not in view.inner_text() and 'PRIVATE_CAROL_REFERENCE' not in view.inner_text()
 page.locator('.ki-preview-form [name=title]').fill('Owner unsent preview example')
 page.locator('.ki-preview-form [type=submit]').click();assert 'Owner unsent preview example' in page.locator('#kiPreview-calendar').inner_text()
 page.locator('[data-ki-tab=quotes]').click()
 with page.expect_popup() as pop:page.locator('#kiPreview-quotes .ki-button').click()
 sample=pop.value;sample.wait_for_function('document.querySelector(".document-logo")?.naturalWidth>0');assert 'Sample client' in sample.locator('body').inner_text();assert 'demonstration amounts' in sample.locator('body').inner_text()
 assert page.evaluate('({team:accessTest.writes.length,notes:accessTest.personal.writes.length,quotes:accessTest.quotes.attempts.length})')==before
 assert not any('/api/calendar-bookings' in u for u in network)
 page.evaluate("accessTest.switchUser('tertius')");page.wait_for_function('document.querySelector("#userName").textContent==="Tertius"')
 assert sample.is_closed();assert page.locator('.sidebar [data-view=kiLifestylePreview]').is_hidden();page.evaluate("accessTest.navigate('kiLifestylePreview')");assert not view.is_visible()
 assert page.locator('.ki-preview-form [name=title]').input_value()=='Sample massage appointment'
 page.evaluate("accessTest.switchUser('cas')");page.wait_for_function('document.querySelector("#userName").textContent==="Cas"');assert page.locator('.sidebar [data-view=kiLifestylePreview]').is_hidden()
 page.evaluate("accessTest.switchUser('quan')");page.wait_for_function('!document.querySelector(".sidebar [data-view=kiLifestylePreview]").hidden');page.evaluate("accessTest.navigate('kiLifestylePreview')")
 for width in [390,320]:page.set_viewport_size({'width':width,'height':844});assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
 assert not errors,errors
 # Standalone review file works with all HTTP networking denied.
 standalone=browser.new_page(viewport={'width':1280,'height':1050});outgoing=[];standalone.on('request',lambda r:outgoing.append(r.url) if r.url.startswith(('http:','https:')) else None)
 standalone.route('http://**/*',lambda r:r.abort());standalone.route('https://**/*',lambda r:r.abort())
 # Managed Chromium blocks file: navigation. Read the exact exported document
 # into a blank browser page and exercise its embedded scripts and assets.
 standalone.set_content((root/'test-results/Ki-Lifestyle-Owner-Preview.html').read_text());standalone.wait_for_function('document.querySelector(".ki-preview-logo").naturalWidth>0')
 standalone.locator('[data-ki-tab=services]').click();assert standalone.locator('#kiPreview-services .ki-preview-card').count()==6
 standalone.locator('[data-ki-tab=quotes]').click()
 with standalone.expect_popup() as pop:standalone.locator('#kiPreview-quotes .ki-button').click()
 offline_doc=pop.value;offline_doc.wait_for_function('document.querySelector(".document-logo")?.naturalWidth>0');assert 'Sample client' in offline_doc.locator('body').inner_text();offline_doc.close()
 standalone.locator('[data-ki-tab=studio]').click();standalone.screenshot(path=str(root/'test-results/ki-lifestyle-owner-preview.png'),full_page=True)
 standalone.set_viewport_size({'width':390,'height':844});assert standalone.evaluate('document.documentElement.scrollWidth<=innerWidth');assert not outgoing,outgoing
 browser.close();print('PASS Ki Lifestyle owner preview: owner sidebar/route, sample-only documents and services, no business/permission writes, no real client records, local booking exercise, role/account reset, sample PDF cleanup, phone widths and standalone offline preview without HTTP requests.')
