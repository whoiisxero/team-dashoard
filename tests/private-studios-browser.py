"""Owner/Ako-only creative and events studios, using project-scoped fixture data."""
from pathlib import Path
import mimetypes
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM

root=Path(__file__).resolve().parents[1];out=root/'test-results';out.mkdir(exist_ok=True)
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture='\n'.join((root/'tests'/f).read_text() for f in ['member-access-fixture.js','personal-workspace-fixture.js','private-quotes-fixture.js'])+'''
P.team_members.push({user_id:'ako',display_name:'Ako'});
accessTest.profiles.ako={ready:true,is_admin:false,personal_only:false,personal_workspace_enabled:true,role_label:'Manager & CEO',personal_workspace_ready:true,project_mode:'all',shared_access:true,can_create_projects:true,editable_project_ids:null};
accessTest.rules.ako=['fragile','loden','cryptink','groundxero'];
P.personal_profiles.push({user_id:'ako',preferred_name:'Ako',business_name:'Fragile',theme:'blue',density:'comfortable',text_size:'normal',time_zone:'Africa/Johannesburg',setup_complete:true});
for(const id of ['cryptink','groundxero']){
 P.projects.push({id,name:id,client:'Private studio',status:'On track',access_restricted:true});
 P.tasks.push({id:id+'-task',project_id:id,title:id==='cryptink'?'Review design directions':'Prepare production plan',status:'In progress',assigned_to:'ako',created_by:'quan',due_date:'2030-03-01'});
 P.calendar_events.push({id:id+'-date',project_id:id,title:id==='cryptink'?'Design review':'Production meeting',event_date:'2030-03-02',event_time:'14:00',time_zone:'Africa/Johannesburg',created_by:'quan'});
 P.brand_messages.push({id:id+'-message',project_id:id,user_id:'quan',body:id+' sample update <script>text only</script>',created_at:'2026-12-02T10:00:00Z'});
 P.brand_moodboard_items.push({id:id+'-pin',project_id:id,created_by:'ako',kind:'note',title:id+' visual direction',notes:'A private sample reference.',created_at:'2026-12-02T10:00:00Z'});
}
const studioRpc=db.rpc;db.rpc=async(name,args={})=>name==='quest_private_studio_members'?{data:['cryptink','groundxero'].includes(args.target_project)&&accessible(args.target_project)?P.team_members.filter(m=>['quan','ako'].includes(m.user_id)):[]}:studioRpc(name,args);
await accessTest.switchUser('ako');window.privateStudiosReady=true;
'''
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox']);page=browser.new_page(viewport={'width':1440,'height':1050});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    def route(r):
        url=r.request.url
        if url=='http://dashboard.test/':return r.fulfill(body=html,content_type='text/html')
        if url.startswith('http://dashboard.test/'):
            path=root/url.removeprefix('http://dashboard.test/').split('?')[0]
            if path.name in ['home.js','d3.min.js']:return r.fulfill(body='',content_type='application/javascript')
            return r.fulfill(body=path.read_bytes() if path.is_file() else b'',content_type=mimetypes.guess_type(path)[0] or 'text/plain')
        return r.fulfill(body='',content_type='text/css')
    page.context.route('**/*',route);page.goto('http://dashboard.test/');page.wait_for_function('window.privateStudiosReady')
    page.wait_for_function('document.documentElement.dataset.theme==="blue"')
    for name,task,date in [('cryptink','Review design directions','Design review'),('groundxero','Prepare production plan','Production meeting')]:
        page.locator('.sidebar [data-view='+name+']').click();page.wait_for_function('(name)=>document.querySelector("#"+name+"Tasks").textContent.includes("In progress")',arg=name)
        assert page.locator('#'+name+' h1').inner_text()==name
        assert task in page.locator('#'+name+'Tasks').inner_text();assert date in page.locator('#'+name+'Events').inner_text()
        assert '14:00 Africa/Johannesburg' in page.locator('#'+name+'Events').inner_text()
        assert page.locator('#'+name+'Missing').is_hidden();assert page.evaluate('document.documentElement.dataset.theme')=='blue'
        page.locator('#'+name+' [data-brand-add=task]').first.click()
        page.wait_for_function('document.querySelectorAll("#field-assigned_to option").length===3')
        assert page.locator('#field-project_id').input_value()==name
        assert page.locator('#field-assigned_to option').all_text_contents()==['Unassigned','Quan','Ako']
        page.locator('#cancelDialog').click()
        page.locator('#'+name+' [data-brand-add=calendar]').first.click();assert page.locator('#field-project_id').input_value()==name;page.locator('#cancelDialog').click()
        page.locator('#'+name+' [data-studio-tab=chat]').click();page.wait_for_function('(name)=>!document.querySelector("#"+name+"ChatSend").disabled',arg=name)
        assert '<script>text only</script>' in page.locator('#'+name+'Messages').inner_text();assert page.locator('#'+name+'Messages script').count()==0
        assert ('groundxero' if name=='cryptink' else 'cryptink') not in page.locator('#'+name+'Messages').inner_text()
        page.locator('#'+name+'ChatText').fill(name+' ready to review');page.locator('#'+name+'ChatSend').click()
        page.wait_for_function('(name)=>document.querySelector("#"+name+"Messages").textContent.includes("ready to review")',arg=name)
        assert page.evaluate('(name)=>accessTest.writes.some(w=>w.table==="brand_messages"&&w.values.project_id===name&&w.values.user_id==="ako")',name)
        page.locator('#'+name+' [data-studio-tab=board]').click();page.locator('#'+name+'AddPin').click();page.locator('#'+name+'PinKind').select_option('note')
        page.locator('#'+name+'PinTitle').fill('Sample new direction');page.locator('#'+name+'PinNotes').fill('<script>Safe reference text</script>');page.locator('#'+name+'PinForm [type=submit]').click()
        page.wait_for_function('(name)=>!document.querySelector("#"+name+"PinDialog").open',arg=name)
        assert '<script>Safe reference text</script>' in page.locator('#'+name+'Board').inner_text();assert page.locator('#'+name+'Board script').count()==0
        page.locator('#'+name+' [data-studio-tab=work]').click();page.locator('#'+name+'ProjectWorkspace').click()
        assert page.locator('#projectWorkspace').is_visible()
        page.locator('.sidebar [data-view='+name+']').click();page.locator('#'+name+' [data-view=quotes]').click()
        page.wait_for_function('!document.querySelector("#quoteNew").disabled');page.locator('#quoteNew').click()
        assert {'cryptink','groundxero'}.issubset(set(page.locator('#quoteBusinessNames option').all_text_contents()))
        page.locator('#quoteClose').click()
    page.keyboard.press('Control+k');page.locator('#questPageQuery').fill('cryptink');page.keyboard.press('Enter');assert page.locator('#cryptink').is_visible()
    page.locator('#qaOpen').click();page.locator('#qaInput').fill('Q pull up groundxero');page.locator('#qaSend').click()
    page.wait_for_function('document.querySelector("#qaPanel").hidden');assert page.locator('#groundxero').is_visible()
    assert page.evaluate('document.documentElement.dataset.theme')=='blue'
    page.screenshot(path=str(out/'groundxero-desktop.png'),full_page=True)
    page.locator('.sidebar [data-view=cryptink]').click();page.screenshot(path=str(out/'cryptink-desktop.png'),full_page=True)
    for width in [390,320]:
        page.set_viewport_size({'width':width,'height':844})
        page.wait_for_function('document.querySelector("#sidebar").getBoundingClientRect().right<=0')
        for name in ['cryptink','groundxero']:
            page.evaluate('(name)=>accessTest.navigate(name)',name)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,name)
        if width==390:page.screenshot(path=str(out/'groundxero-phone.png'),full_page=True)
    page.set_viewport_size({'width':1440,'height':1050})
    # Read-only/revoked access cannot leave previous studio records or drafts on screen.
    page.evaluate("accessTest.profiles.ako.editable_project_ids=[];accessTest.refresh()")
    page.wait_for_function('document.querySelector("#groundxeroChatSend").disabled')
    assert page.locator('#groundxero [data-brand-add=task]').first.is_disabled()
    page.evaluate("accessTest.rules.ako=['fragile','loden'];accessTest.refresh()")
    page.wait_for_function('document.querySelector(".sidebar [data-view=groundxero]").hidden')
    assert page.locator('#groundxeroMessages').inner_text()=='';assert page.locator('#cryptinkBoard').inner_text().find('Sample new direction')==-1
    for member in ['josh','tertius']:
        page.evaluate('(member)=>accessTest.switchUser(member)',member);page.wait_for_function('(member)=>document.querySelector("#userName").textContent.toLowerCase()===member',arg=member)
        for name in ['cryptink','groundxero']:
            assert page.locator('.sidebar [data-view='+name+']').is_hidden();page.evaluate('(name)=>accessTest.navigate(name)',name);assert page.locator('#'+name).is_hidden()
    page.evaluate("accessTest.switchUser('quan')");page.wait_for_function('document.querySelector("#userName").textContent==="Quan"')
    page.locator('.sidebar [data-view=cryptink]').click();assert page.locator('#cryptink').is_visible()
    assert not errors,errors
    browser.close()
print('PASS cryptink/groundxero: scoped workstation tasks/dates/assignees, conversation and references, document links, finder/Q, stable theme, owner/Ako visibility, other-member denial, revocation cleanup and mobile layout. Transport fixtures only.')
