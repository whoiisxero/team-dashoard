"""Built Quest integration. Provider responses are transport fixtures, not live-price evidence."""
import json,subprocess,tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
from playwright.sync_api import sync_playwright,expect
from browser_config import CHROMIUM

root=Path(__file__).resolve().parents[1]
subprocess.run(['node','scripts/build.mjs'],cwd=root,check=True)
html=(root/'dist/index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture=(root/'tests/member-access-fixture.js').read_text()+"""
db.auth={getSession:async()=>({data:{session:{access_token:'fixture-session-'+user.id}}})};
accessTest.lab=questLab;window.forecastLiveReady=true;
"""
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
csp=next(h['value'] for item in json.loads((root/'vercel.json').read_text())['headers'] for h in item['headers'] if h['key']=='Content-Security-Policy')
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(root/'dist'),**kwargs)
    def log_message(self,*args):pass
    def end_headers(self):self.send_header('Content-Security-Policy',csp);super().end_headers()
    def do_GET(self):
        if self.path=='/':
            body=html.encode();self.send_response(200);self.send_header('Content-Type','text/html');self.send_header('Content-Length',str(len(body)));self.end_headers();self.wfile.write(body)
        elif self.path=='/api/trading-access':
            actor=self.headers.get('Authorization','').removeprefix('Bearer fixture-session-')
            body=json.dumps({'allowed':actor in ('josh','tertius')}).encode();self.send_response(200);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.end_headers();self.wfile.write(body)
        else:super().do_GET()

server=ThreadingHTTPServer(('127.0.0.1',0),Handler);Thread(target=server.serve_forever,daemon=True).start();origin=f'http://127.0.0.1:{server.server_port}'
state={'fail':False,'requests':[],'denied':False}
output=Path('/workspace/outputs') if Path('/workspace/outputs').is_dir() else Path(tempfile.gettempdir())
try:
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox'])
        context=browser.new_context(viewport={'width':1440,'height':1050},timezone_id='Africa/Johannesburg',reduced_motion='reduce')
        def route(r):
            url=r.request.url
            if url.startswith('https://s3.tradingview.com/'):
                state['requests'].append({'url':url,'headers':r.request.headers})
                if state['fail']:return r.abort()
                script="""(()=>{const s=document.currentScript;if(!s?.parentElement?.isConnected)return;const config=JSON.parse(s.textContent);(window.forecastProviderConfigs||=[]).push(config);const f=document.createElement('iframe');f.src='https://www.tradingview-widget.com/fixture/';f.style.cssText='width:100%;height:100%;border:0';s.parentElement.querySelector('.tradingview-widget-container__widget').append(f);})();"""
                return r.fulfill(body=script,content_type='application/javascript')
            if url.startswith('https://www.tradingview-widget.com/'):
                return r.fulfill(body='<html><body style="background:#050d12;color:#adc8c5;font:15px monospace;padding:28px"><h2>PROVIDER TRANSPORT FIXTURE</h2><p>No live prices are shown in this test.</p><p>Market closed / exchange delay status belongs inside the provider chart.</p></body></html>',content_type='text/html')
            return r.fulfill(body='',content_type='text/css')
        context.route('https://**/*',route)
        page=context.new_page();errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script("document.addEventListener('securitypolicyviolation',e=>(window.cspViolations||=[]).push(e.blockedURI))")
        page.goto(origin);page.wait_for_function('window.forecastLiveReady')
        assert state['requests']==[]
        page.evaluate("accessTest.navigate('questLab')")
        page.locator('#questLab [data-tab=forecast]').click()
        host=page.locator('#questLab [data-forecast-market]')
        expect(host.locator('iframe')).to_have_count(1)
        expect(host.locator('[data-live-status]')).to_contain_text('quote time')
        assert page.evaluate('accessTest.lab.snapshot().dataMode')=='market'
        assert page.evaluate('accessTest.lab.snapshot().forecast')=={'generated':False}
        assert page.locator('#questLab [data-forecast-demo]').is_hidden()
        assert page.locator('#questLab [data-read=anchor]').is_hidden()
        assert 'not connected' in host.inner_text()
        assert 'Exness' in host.inner_text() and 'spread' in host.inner_text()
        assert 'Africa/Johannesburg (UTC+2)' in host.inner_text()
        def config():return page.evaluate('forecastProviderConfigs.at(-1)')
        assert config()['symbol']=='BITSTAMP:BTCUSD' and config()['timezone']=='Africa/Johannesburg'
        assert config()['allow_symbol_change'] is False and config()['withdateranges'] is True
        assert host.locator('[data-live-market] option').count()==18
        expected={'nvda':'NASDAQ:NVDA','gold':'OANDA:XAUUSD','copper':'COMEX:HG1!','wti':'TVC:USOIL','brent':'TVC:UKOIL','bnb':'BINANCE:BNBUSDT'}
        for asset,symbol in expected.items():
            host.locator('[data-live-market]').select_option(asset)
            page.wait_for_function('(s)=>window.forecastProviderConfigs.at(-1).symbol===s',arg=symbol)
            expect(host.locator('iframe')).to_have_count(1)
        assert 'USDT / coin' in host.locator('[data-live-feed]').inner_text()
        for interval in ['1','5','15','60','240','D']:
            host.locator('[data-live-interval]').select_option(interval)
            page.wait_for_function('(v)=>window.forecastProviderConfigs.at(-1).interval===v',arg=interval)
        host.locator('[data-live-market]').select_option('nvda');host.locator('[data-live-interval]').select_option('15')
        page.locator('#questLab [data-forecast-mode=demo]').click()
        assert host.is_hidden() and host.locator('iframe').count()==0
        assert page.evaluate('accessTest.lab.snapshot().forecast.asset')=='nvda'
        assert page.evaluate('accessTest.lab.snapshot().forecast.interval')==15
        assert 'SIMULATION' in page.locator('#questLab #ql-forecast').inner_text()
        page.locator('#questLab [data-forecast-mode=market]').click()
        expect(host.locator('iframe')).to_have_count(1)
        assert config()['symbol']=='NASDAQ:NVDA' and config()['interval']=='15'
        assert page.locator('#questLab [data-forecast-demo]').is_hidden()
        state['fail']=True;host.locator('[data-live-retry]').click()
        expect(host.locator('[data-live-status]')).to_contain_text('unavailable')
        assert host.locator('iframe').count()==0
        assert 'No sample prices' in host.inner_text()
        assert page.evaluate('accessTest.lab.snapshot().dataMode')=='market'
        assert page.locator('#questLab [data-forecast-demo]').is_hidden()
        state['fail']=False;host.locator('[data-live-retry]').click();expect(host.locator('iframe')).to_have_count(1)
        context.set_offline(True);expect(host.locator('[data-live-status]')).to_contain_text('offline');assert host.locator('iframe').count()==0
        context.set_offline(False);expect(host.locator('iframe')).to_have_count(1)
        page.evaluate("accessTest.navigate('tasks')");assert page.locator('#questLab iframe').count()==0
        page.evaluate("accessTest.navigate('questLab')");expect(host.locator('iframe')).to_have_count(1);assert config()['symbol']=='NASDAQ:NVDA'
        # Screenshots visibly identify fixtures so they cannot imply market verification.
        page.evaluate("const p=document.createElement('p');p.textContent='LOCAL UI TEST · PROVIDER RESPONSES MOCKED · NO LIVE PRICE VERIFICATION';p.style.cssText='position:fixed;bottom:4px;right:12px;z-index:999;background:#30203c;color:white;padding:10px;font:11px monospace';document.body.append(p)")
        page.screenshot(path=str(output/'Quest-Forecast-Market-Desktop.png'),animations='disabled')
        for width,height in [(390,844),(320,740),(844,390)]:
            page.set_viewport_size({'width':width,'height':height})
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        page.set_viewport_size({'width':390,'height':844});host.locator('[data-live-market]').scroll_into_view_if_needed();page.screenshot(path=str(output/'Quest-Forecast-Market-Phone.png'),animations='disabled')
        # Fresh accounts receive market mode, not the previous member's demo or selection.
        for actor in ['josh','tertius']:
            page.evaluate('(id)=>accessTest.switchUser(id)',actor)
            page.wait_for_function('() => !document.querySelector("#questHomeLab").hidden')
            page.locator('#questHomeLab [data-tab=forecast]').scroll_into_view_if_needed()
            member=page.locator('#questHomeLab [data-forecast-market]')
            expect(member.locator('iframe')).to_have_count(1)
            assert page.evaluate('accessTest.lab.snapshot().dataMode')=='market'
            assert page.evaluate('accessTest.lab.snapshot().forecast')=={'generated':False}
            assert page.evaluate('accessTest.lab.snapshot().live.asset')=='btc'
            assert page.locator('.sidebar [data-view=members]').is_hidden()
            assert page.locator('#onlineMemberList').inner_text()==''
        page.evaluate("accessTest.profiles.richard={ready:true,is_admin:false,shared_access:false};accessTest.records.team_members.push({user_id:'richard',display_name:'Richard'});accessTest.rules.richard=[];accessTest.switchUser('richard')")
        page.wait_for_function('() => document.querySelector("#userName").textContent==="Richard"')
        assert page.locator('#questHomeLab').is_hidden() and page.locator('#questLabSurface iframe').count()==0
        assert page.evaluate('accessTest.writes.length')==0
        assert not errors,errors
        assert not page.evaluate('window.cspViolations||[]')
        assert all('authorization' not in r['headers'] for r in state['requests'])
        assert not any('fixture-session' in json.dumps(c) for c in page.evaluate('window.forecastProviderConfigs||[]'))
        cached=page.evaluate('(async()=>{const urls=[];for(const key of await caches.keys())for(const r of await(await caches.open(key)).keys())urls.push(r.url);return urls})()')
        assert not any('tradingview' in u or '/api/' in u for u in cached)
        browser.close()
    print('PASS Forecast Lab market mode: real-provider integration with explicit source/timing limits, no default generated prices, 18 markets including NVIDIA, minute/hour/day intervals, SAST, demo opt-in, failure/retry/offline recovery without fabricated fallback, hidden-view cleanup, mobile fit, owner/Josh/Tertius access and account reset, CSP and no provider/private-data caching. Provider transport mocked; current quote availability still needs an online check.')
finally:server.shutdown();server.server_close()
