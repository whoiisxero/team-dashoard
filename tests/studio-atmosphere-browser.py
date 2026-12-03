"""Real pointer, touch and animation lifecycle checks with fixture accounts."""
from pathlib import Path
import mimetypes
from io import BytesIO
from PIL import Image,ImageChops
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM

root=Path(__file__).resolve().parents[1];out=root/'test-results';out.mkdir(exist_ok=True)
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture='\n'.join((root/'tests'/f).read_text() for f in ['member-access-fixture.js','personal-workspace-fixture.js','private-quotes-fixture.js'])+'''
for(const name of ['groundxero','cryptink']){P.projects.push({id:name,name,status:'On track',access_restricted:true});accessTest.rules.tertius.push(name);}await accessTest.switchUser('quan');window.atmosphereReady=true;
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
    def check_local_colour(name):
        page.evaluate('(name)=>accessTest.navigate(name)',name)
        page.wait_for_function('(name)=>[...document.querySelectorAll("#"+name+" .brand-logo,#"+name+" .studio-lens-art")].every(i=>i.complete&&i.naturalWidth>0)',arg=name)
        hero=page.locator('#'+name+' .business-studio-hero');canvas=page.locator('#'+name+' .studio-atmosphere')
        assert canvas.is_visible() and canvas.evaluate('(e)=>getComputedStyle(e).pointerEvents')=='none'
        assert page.locator('#'+name+' h1').inner_text()==name
        strength='parseFloat(document.querySelector("#'+name+' .business-studio-hero").style.getPropertyValue("--atmosphere-strength"))'
        page.mouse.move(1100,35);page.wait_for_function(strength+'<=.01')
        page.wait_for_function('window.atmosphereDraws>100')
        assert canvas.evaluate('(e)=>e.getContext("2d").getImageData(0,0,e.width,e.height).data.some((v,i)=>i%4===3&&v>0)')
        # Freeze decorative motion to compare actual artwork pixels outside the cursor circle.
        page.emulate_media(reduced_motion='reduce')
        hide=page.add_style_tag(content='.studio-atmosphere,.studio-atmosphere-shift,.has-studio-atmosphere::before{visibility:hidden!important}')
        before=Image.open(BytesIO(hero.screenshot())).convert('RGB')
        region=hero.bounding_box();box=page.locator('.'+name+'-logo').bounding_box()
        radius=hero.evaluate('(e)=>parseFloat(e.style.getPropertyValue("--atmosphere-radius"))')
        assert 20<=radius<=80
        badge=page.locator('#'+name+' .brand-initial').bounding_box()
        points=[(box['x']+box['width']*f,box['y']+box['height']*.6) for f in [.34,.76]]+[(badge['x']+badge['width']/2,badge['y']+badge['height']/2)]
        for x,y in points:
            page.mouse.move(x,y,steps=8);page.wait_for_function(strength+'>=.99')
            after=Image.open(BytesIO(hero.screenshot())).convert('RGB')
            difference=ImageChops.difference(before,after).convert('L').point(lambda v:255 if v>=8 else 0)
            changed=difference.getbbox();assert changed is not None,(name,'Cursor should recolour nearby lettering')
            cx=x-region['x'];cy=y-region['y']
            assert changed[0]>=cx-radius-4 and changed[2]<=cx+radius+4,(name,changed,cx,radius)
            assert changed[1]>=cy-radius-4 and changed[3]<=cy+radius+4,(name,changed,cy,radius)
        page.mouse.move(1100,35);page.wait_for_function(strength+'<=.01')
        recovered=Image.open(BytesIO(hero.screenshot())).convert('RGB')
        assert ImageChops.difference(before,recovered).convert('L').point(lambda v:255 if v>=8 else 0).getbbox() is None
        hide.evaluate('(e)=>e.remove()');page.emulate_media(reduced_motion='no-preference')
        page.mouse.move(box['x']+box['width']*.48,box['y']+box['height']*.6,steps=10)
        page.wait_for_function(strength+'>=.9')
        page.screenshot(path=str(out/(name+'-local-cursor-desktop.png')),full_page=True)
        page.mouse.move(1100,35);page.wait_for_function(strength+'<=.01')
        page.locator('#'+name+' [data-brand-add=task]').first.click();assert page.locator('#entryDialog').is_visible();page.locator('#cancelDialog').click()
    for name in ['groundxero','cryptink']:check_local_colour(name)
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
        for name in ['groundxero','cryptink']:
            page.evaluate('(name)=>accessTest.navigate(name)',name)
            assert page.locator('#'+name+' .studio-atmosphere').is_visible()
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            if width==390:page.screenshot(path=str(out/(name+'-local-cursor-phone.png')),full_page=True)
    page.evaluate("accessTest.switchUser('josh')");page.wait_for_function('document.querySelector("#userName").textContent==="Josh"')
    assert page.locator('#groundxero').is_hidden() and page.locator('#cryptink').is_hidden()
    page.wait_for_timeout(150);before=page.evaluate('atmosphereDraws');page.wait_for_timeout(250);assert page.evaluate('atmosphereDraws')==before
    # Actual touch events leave scrolling and the task button available.
    phone=browser.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True)
    phone.route('**/*',route);touch=phone.new_page();touch.on('pageerror',lambda e:errors.append(str(e)))
    touch.goto('http://dashboard.test/');touch.wait_for_function('window.atmosphereReady')
    for name in ['groundxero','cryptink']:
        touch.evaluate('(name)=>accessTest.navigate(name)',name)
        touch.locator('.'+name+'-logo').tap()
        assert not touch.locator('#'+name+' .business-studio-hero').evaluate('(e)=>e.classList.contains("is-stirred")')
        touch.locator('#'+name+' [data-brand-add=task]').first.tap();assert touch.locator('#entryDialog').is_visible();touch.locator('#cancelDialog').tap()
    assert not errors,errors
    browser.close()
print('PASS both atmospheres: real cursor recolouring stays inside a small radius by pixel comparison, old position recovers, brand colours elsewhere stay unchanged, mist/embers, click-through, navigation/account cleanup, reduced motion, 320/390px and real touch input. Fixture accounts only.')
