"""Reuse, live preview, conversion and confirmed-save PDF workflow; fixture records only."""
from pathlib import Path
import mimetypes
from playwright.sync_api import sync_playwright
from browser_config import CHROMIUM

root=Path(__file__).resolve().parents[1]
out=root/'test-results';out.mkdir(exist_ok=True)
html=(root/'index.html').read_text().replace("import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.117.3/+esm';","const createClient=()=>({auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>{}}});")
fixture='\n'.join((root/'tests'/f).read_text() for f in ['member-access-fixture.js','personal-workspace-fixture.js','private-quotes-fixture.js'])+'''
P.personal_quotes.push({id:'saved-quote',owner_id:'cas',reference:'Q-SAMPLE-001',revision:1,total_cents:135000,created_at:'2026-12-01T22:30:00Z',updated_at:'2026-12-01T22:30:00Z',content:{business:'Ki Lifestyle',kind:'quote',client:'Sample client',email:'sample@example.test',contact:'Sample business contact details',notes:'Sample payment terms, editable before sharing.',status:'accepted',valid_until:'2030-01-30',items:[{description:'Massage',quantity:2,unit_cents:67500}]}});
P.personal_quotes.push({id:'owner-secret-quote',owner_id:'quan',reference:'OWNER-SECRET',revision:1,total_cents:9900,content:{business:'OWNER-SECRET-BUSINESS',client:'OWNER-SECRET-CLIENT',kind:'quote',items:[{description:'OWNER-SECRET-SERVICE',quantity:1,unit_cents:9900}]}});
await privateQuotes.refresh();accessTest.navigate('quotes');window.efficiencyReady=true;
'''
html=html.replace('</script></body>',fixture.replace('</script','<\\/script')+'</script></body>')
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=CHROMIUM,args=['--no-sandbox'])
    page=browser.new_page(viewport={'width':1600,'height':1050});errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.on('dialog',lambda d:d.accept())
    def route(r):
        url=r.request.url
        if url=='http://dashboard.test/':return r.fulfill(body=html,content_type='text/html')
        if url.startswith('http://dashboard.test/'):
            path=root/url.removeprefix('http://dashboard.test/').split('?')[0]
            if path.name in ['home.js','d3.min.js']:return r.fulfill(body='',content_type='application/javascript')
            return r.fulfill(body=path.read_bytes() if path.is_file() else b'',content_type=mimetypes.guess_type(path)[0] or 'text/plain')
        return r.fulfill(body='',content_type='text/css')
    page.context.route('**/*',route);page.goto('http://dashboard.test/');page.wait_for_function('window.efficiencyReady')
    assert 'OWNER-SECRET' not in page.locator('#quoteList').inner_text()
    page.locator('#quoteFilter').select_option('draft');assert page.locator('#quoteList .quote-card').count()==0
    page.locator('#quoteFilter').select_option('accepted');assert page.locator('#quoteList .quote-card').count()==1
    page.locator('#quoteNew').click()
    assert page.locator('#quoteContact').input_value()=='Sample business contact details'
    assert 'Sample payment terms' in page.locator('#quoteNotes').input_value()
    assert 'OWNER-SECRET' not in page.locator('#quoteSavedClient').inner_text()+page.locator('#quotePreset').inner_text()+page.locator('#quoteBusinessNames').inner_text()
    page.locator('#quoteSavedClient').select_option('0');assert page.locator('#quoteEmail').input_value()=='sample@example.test'
    page.locator('#quotePreset').select_option('Massage');assert page.locator('[data-price]').input_value()=='675.00'
    assert page.locator('[data-quantity]').input_value()=='1'
    page.locator('#quoteClient').fill('Preview <script>text only</script>')
    page.wait_for_function('document.querySelector("#quoteLivePreview").shadowRoot.textContent.includes("Preview <script>text only</script>")')
    assert page.locator('#quoteLivePreview script').count()==0
    assert page.locator('#quoteLivePreview .total-box strong').inner_text().replace('\xa0',' ').endswith('675,00')
    page.locator('[data-price]').fill('')
    page.wait_for_function('document.querySelector("#quoteLivePreview").shadowRoot.querySelector(".total-box strong").textContent==="—"')
    assert page.locator('#quoteLivePreview table tbody td').nth(2).inner_text()=='—'
    page.locator('[data-price]').fill('675.00');page.locator('#quoteClient').fill('New sample client')
    page.wait_for_function('document.querySelector("#quoteLivePreview").shadowRoot.textContent.includes("New sample client")')
    page.locator('#quoteLivePreview .document-logo').wait_for()
    page.screenshot(path=str(out/'document-editor-desktop.png'))
    # A printable saved record must never be shown after a failed save.
    page.evaluate('accessTest.quotes.failSave=true')
    with page.expect_popup() as pop:page.locator('#quoteSavePdf').click()
    saved_pdf=pop.value
    page.wait_for_function('document.querySelector("#quoteSaveStatus").textContent.includes("not confirmed")')
    assert saved_pdf.title()=='Document not saved';assert saved_pdf.locator('main').count()==0
    assert 'New sample client' not in saved_pdf.locator('body').inner_text()
    attempt=page.evaluate('accessTest.quotes.attempts.at(-1).quote_id')
    page.evaluate('accessTest.quotes.failSave=false');page.locator('#quoteSavePdf').click()
    page.wait_for_function('!document.querySelector("#quoteDialog").open')
    assert page.evaluate('accessTest.quotes.attempts.at(-1).quote_id')==attempt
    saved_pdf.wait_for_function('document.querySelector(".document-logo")?.naturalWidth>0')
    assert saved_pdf.locator('.client h3').inner_text()=='New sample client'
    assert len(page.context.pages)==2
    saved_pdf.pdf(path=str(out/'ki-lifestyle-quote-redesign.pdf'),format='A4',print_background=True,prefer_css_page_size=True)
    saved_pdf.close()
    # Quote -> invoice keeps the accepted quote intact and creates a separate draft.
    page.locator('#quoteList [data-quote-id=saved-quote]').get_by_role('button',name='Create invoice',exact=True).click()
    assert page.locator('#invoices').is_visible();assert page.locator('#quoteHeading').inner_text()=='New invoice'
    assert page.locator('#quoteState').input_value()=='draft';assert page.locator('#quoteExpiry').input_value()==''
    assert 'Q-SAMPLE-001' in page.locator('#quoteSourceNotice').inner_text()
    assert page.locator('[data-quantity]').input_value()=='2';assert page.locator('[data-price]').input_value()=='675.00'
    page.locator('#quoteExpiry').fill('2030-02-15')
    with page.expect_popup() as pop:page.locator('#quoteSavePdf').click()
    invoice_pdf=pop.value;invoice_pdf.wait_for_function('document.querySelector(".document-logo")?.naturalWidth>0')
    page.wait_for_function('!document.querySelector("#quoteDialog").open')
    invoice=page.evaluate('accessTest.records.personal_quotes.find(q=>q.content.kind==="invoice")')
    assert invoice['id']!='saved-quote' and invoice['id']!=attempt
    assert invoice['content']['from_quote_reference']=='Q-SAMPLE-001' and invoice['content']['status']=='draft'
    assert page.evaluate('accessTest.records.personal_quotes.find(q=>q.id==="saved-quote").content.status')=='accepted'
    assert '15 February 2030' in invoice_pdf.locator('.dates').inner_text()
    assert 'Related quote' in invoice_pdf.locator('.dates').inner_text()
    invoice_pdf.pdf(path=str(out/'ki-lifestyle-invoice-redesign.pdf'),format='A4',print_background=True,prefer_css_page_size=True)
    # Duplicate clears the due date, source reference and status for a new document.
    card=page.locator('#quoteList .quote-card');card.locator('summary').click();card.get_by_role('button',name='Duplicate',exact=True).click()
    assert page.locator('#quoteState').input_value()=='draft' and page.locator('#quoteExpiry').input_value()==''
    page.locator('#quoteSave').click();page.wait_for_function('!document.querySelector("#quoteDialog").open')
    duplicate=page.evaluate('accessTest.quotes.attempts.at(-1)')
    assert duplicate['quote_id']!=invoice['id'] and duplicate['expected_revision'] is None
    assert 'from_quote_reference' not in duplicate['content']
    for width in [390,320]:
        page.set_viewport_size({'width':width,'height':844});page.locator('#quoteNew').click()
        assert page.locator('#quotePreviewDetails').get_attribute('open') is None
        page.locator('#quotePreviewDetails summary').click();page.locator('#quoteClient').fill('Phone sample client')
        page.wait_for_function('document.querySelector("#quoteLivePreview").shadowRoot.textContent.includes("Phone sample client")')
        assert page.locator('#quoteDialog').evaluate('(d)=>d.scrollWidth<=d.clientWidth')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        if width==390:page.screenshot(path=str(out/'document-editor-phone.png'))
        page.locator('#quoteClose').click()
    # Session change clears saved client/service options, live content and PDF windows.
    page.locator('#quoteNew').click();page.evaluate("accessTest.switchUser('tertius')")
    page.wait_for_function('document.querySelector("#userName").textContent==="Tertius"')
    assert invoice_pdf.is_closed();assert page.locator('#quoteDialog').get_attribute('open') is None
    for selector in ['#quoteList','#quoteSavedClient','#quotePreset','#quoteBusinessNames']:
        assert page.locator(selector).inner_text()==''
    assert page.evaluate('!document.querySelector("#quoteLivePreview").shadowRoot.childNodes.length')
    assert not errors,errors
    browser.close()
print('PASS document efficiency: own recent clients/prices/terms, safe live paper preview, incomplete-price display, failed Save/PDF retry, separate invoice conversion, draft duplication, filters, account cleanup and 320/390px editor layouts. Fixture documents only.')
