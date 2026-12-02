"""Real pointer, touch and animation lifecycle checks with fixture accounts."""
from pathlib import Path
import mimetypes
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM

root=Path(__file__).resolve().parents[1];out=root/'test-results';out.mkdir(exist_ok=True)
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture='\n'.join((root/'tests'/f).read_text() for f in ['member-access-fixture.js','personal-workspace-fixture.js','private-quotes-fixture.js'])+'''
P.projects.push({id:'groundxero',name:'groundxero',status:'On track',access_restricted:true});
accessTest.rules.tertius.push('groundxero');await accessTest.switchUser('quan');window.atmosphereReady=true;
'''
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox'])
    errors=[]
    def route(r):
        url=r.request.url
        if url=='http://dashboard.test/':return r.fulfill(body=html,content_type='text/html')
        if url.startswith('http://dashboard.test/'):
            path=root/url.removeprefix('http://dashboard.test/').split('?')[0]
            if path.name in ['home.js','d3.min.js']:return r.fulfill(body='',content_type='application/javascript')
            return r.fulfill(body=path.read_bytes() if path.is_file() else b'',content_type=mimetypes.guess_type(path)[0] or 'text/plain')
        return r.fulfill(body='',content_type='text/css')
    context=browser.new_context(viewport={'width':1440,'height':1050})
    context.route('**/*',route)
    context.add_init_script("window.atmosphereDraws=0;const draw=CanvasRenderingContext2D.prototype.drawImage;CanvasRenderingContext2D.prototype.drawImage=function(...args){if(this.canvas.classList.contains('studio-atmosphere'))window.atmosphereDraws++;return draw.apply(this,args);};")
    page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto('http://dashboard.test/');page.wait_for_function('window.atmosphereReady')
    page.evaluate("accessTest.navigate('groundxero')")
    page.wait_for_function('document.querySelector(".groundxero-logo").complete&&document.querySelector(".groundxero-logo").naturalWidth>0')
    canvas=page.locator('#groundxero .studio-atmosphere');assert canvas.is_visible()
    assert canvas.evaluate('(e)=>getComputedStyle(e).pointerEvents')=='none'
    page.mouse.move(1100,35);page.wait_for_function('window.atmosphereDraws>100')
    hue='parseFloat(document.querySelector("#groundxero .business-studio-hero").style.getPropertyValue("--atmosphere-hue"))'
    page.wait_for_function(hue+'>=-2')
    assert canvas.evaluate('(e)=>e.getContext("2d").getImageData(0,0,e.width,e.height).data.some((v,i)=>i%4===3&&v>0)')
    page.screenshot(path=str(out/'groundxero-mist-red-desktop.png'),full_page=True)
    box=page.locator('.groundxero-logo').bounding_box()
    page.mouse.move(box['x']+box['width']*.2,box['y']+box['height']*.65,steps=12)
    page.wait_for_function(hue+'<=-60')
    page.mouse.move(box['x']+box['width']*.76,box['y']+box['height']*.5,steps=20)
    page.screenshot(path=str(out/'groundxero-mist-purple-desktop.png'),full_page=True)
    page.mouse.move(1100,35);page.wait_for_function(hue+'>=-2')
    page.locator('#groundxero [data-brand-add=task]').first.click();assert page.locator('#entryDialog').is_visible();page.locator('#cancelDialog').click()
    # Navigation stops the decorative work; returning resumes it.
    page.evaluate("accessTest.navigate('overview')");page.wait_for_timeout(150)
    before=page.evaluate('atmosphereDraws');page.wait_for_timeout(250);assert page.evaluate('atmosphereDraws')==before
    page.evaluate("accessTest.navigate('groundxero')");page.wait_for_function('(n)=>atmosphereDraws>n',arg=before)
    page.emulate_media(reduced_motion='reduce');page.wait_for_timeout(150)
    before=page.evaluate('atmosphereDraws');page.wait_for_timeout(250);assert page.evaluate('atmosphereDraws')==before
    page.emulate_media(reduced_motion='no-preference')
    for width in [390,320]:
        page.set_viewport_size({'width':width,'height':844})
        page.wait_for_function('document.querySelector("#sidebar").getBoundingClientRect().right<=0')
        page.wait_for_function('document.documentElement.scrollWidth<=innerWidth')
        assert canvas.is_visible()
        if width==390:page.screenshot(path=str(out/'groundxero-mist-phone.png'),full_page=True)
    page.evaluate("accessTest.switchUser('josh')");page.wait_for_function('document.querySelector("#userName").textContent==="Josh"')
    assert page.locator('#groundxero').is_hidden()
    page.wait_for_timeout(150);before=page.evaluate('atmosphereDraws');page.wait_for_timeout(250);assert page.evaluate('atmosphereDraws')==before
    # Actual touch events leave scrolling and the task button available.
    phone=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    phone.route('**/*',route);touch=phone.new_page();touch.on('pageerror',lambda e:errors.append(str(e)))
    touch.goto('http://dashboard.test/');touch.wait_for_function('window.atmosphereReady');touch.evaluate("accessTest.navigate('groundxero')")
    touch.locator('.groundxero-logo').tap()
    assert not touch.locator('#groundxero .business-studio-hero').evaluate('(e)=>e.classList.contains("is-stirred")')
    touch.locator('#groundxero [data-brand-add=task]').first.tap();assert touch.locator('#entryDialog').is_visible()
    assert not errors,errors
    browser.close()
print('PASS atmosphere: visible mist/embers, real mouse purple response/red recovery, click-through, navigation/account cleanup, reduced-motion still frame, 320/390px layouts and real touch input. Fixture accounts only.')
