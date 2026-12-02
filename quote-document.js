/* Printable business documents use saved data and the matching business branding. */
window.createQuestQuoteDocument=({logoSource=null}={})=>{
 const windows=new Set();let logoData=null;
 function loadLogo(){if(typeof logoSource==='string'&&logoSource.startsWith('data:image/png;base64,'))return Promise.resolve(logoSource);if(!logoData)logoData=fetch('/assets/ki-lifestyle/ki-lifestyle-logo.png',{cache:'force-cache'}).then(r=>{if(!r.ok)throw Error('Logo unavailable');return r.blob();}).then(blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(Error('Logo unreadable'));reader.readAsDataURL(blob);})).catch(error=>{logoData=null;throw error;});return logoData;}
 const money=value=>new Intl.NumberFormat('en-ZA',{style:'currency',currency:'ZAR'}).format(value/100);
 const day=value=>{
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return '';
  const parsed=new Date(value+'T12:00:00Z');
  return Number.isFinite(parsed.getTime())?parsed.toLocaleDateString('en-ZA',{timeZone:'UTC',day:'numeric',month:'long',year:'numeric'}):'';
 };
 const status={draft:'Draft',sent_manually:'Sent',accepted:'Accepted',declined:'Declined',paid:'Paid',cancelled:'Cancelled'};
 const css=`
  :root{font-family:Arial,Helvetica,sans-serif;color:#29352e;background:#edf0e9;font-synthesis:none}
  *{box-sizing:border-box}body{margin:0}button{font:600 14px Arial;cursor:pointer}
  .document-tools{display:flex;align-items:center;justify-content:space-between;gap:16px;max-width:940px;margin:24px auto;padding:0 20px;color:#556153;font-size:13px}
  .document-tools div{display:flex;gap:10px;flex-wrap:wrap}.document-tools button{border:1px solid #a8b49e;border-radius:7px;padding:11px 17px;background:white;color:#334b35}.document-tools button:first-child{background:#344e3c;color:white;border-color:#344e3c}
  main{max-width:900px;margin:0 auto 40px;background:white;padding:52px 48px;min-height:1080px;box-shadow:0 12px 40px #26362612}
  .document-header{display:flex;justify-content:space-between;gap:30px;border-bottom:2px solid #bd9851;padding-bottom:30px}
  .business{min-width:0;flex:1}.document-logo{display:block;width:340px;max-width:100%;height:auto;margin-bottom:16px}.business.has-logo h1{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);margin:0}.business h1{font:normal 30px/1.2 Georgia,serif;margin:0 0 12px;color:#4a245b;overflow-wrap:anywhere}
  .contact,.terms{white-space:pre-wrap;overflow-wrap:anywhere}.contact{font-size:12px;line-height:1.8;color:#64705f;margin:0}
  .document-meta{text-align:right;min-width:180px;max-width:48%}.document-meta h2{font:normal 26px/1.25 Georgia,serif;margin:6px 0 14px;color:#4a245b}.reference{font-size:11px;letter-spacing:.4px;overflow-wrap:anywhere}.status{display:inline-block;padding:6px 10px;border:1px solid #d9dfd1;border-radius:4px;font-size:10px;margin-top:14px;color:#617052;background:#f5f7f0}
  .client-section{display:flex;justify-content:space-between;gap:28px;padding:30px 0}.client{min-width:0;flex:1}.label{color:#76836f;font-size:10px;letter-spacing:1.8px;text-transform:uppercase;margin:0 0 10px}.client h3{font-size:16px;margin:0 0 8px;font-weight:500;overflow-wrap:anywhere}.client p{margin:0;font-size:12px;color:#65705e;overflow-wrap:anywhere}.dates{display:grid;gap:12px;align-content:start;min-width:180px;max-width:48%;margin:0}.dates div{display:grid;grid-template-columns:auto auto;gap:18px;font-size:11px}.dates dt{color:#73806b}.dates dd{margin:0;text-align:right}
  table{width:100%;border-collapse:collapse;table-layout:fixed;margin:12px 0 0}caption{text-align:left;color:#76836f;font-size:10px;letter-spacing:1.8px;text-transform:uppercase;padding-bottom:12px}thead{display:table-header-group}th{background:#f1edf4;color:#694b76;text-transform:uppercase;font-size:9px;letter-spacing:1px;font-weight:600;padding:13px 10px;text-align:right;border-bottom:1px solid #ccd6c3}th:first-child{text-align:left;width:46%}th:nth-child(2){width:10%}th:nth-child(3),th:nth-child(4){width:22%}td{padding:17px 10px;border-bottom:1px solid #e4e8df;font-size:12px;line-height:1.65;text-align:right;vertical-align:top;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}td:first-child{text-align:left;white-space:pre-wrap}tr{break-inside:avoid}
  .total-section{display:flex;justify-content:flex-end;margin:24px 0 35px;break-inside:avoid}.total-box{min-width:300px;max-width:100%;display:flex;justify-content:space-between;gap:35px;padding:19px 15px;background:#482458;color:#fff;align-items:center}.total-box span{color:#e7d396;font-size:11px;letter-spacing:.8px}.total-box strong{font:normal 24px Georgia,serif;font-variant-numeric:tabular-nums;text-align:right}
  .terms-section{padding-top:22px;border-top:1px solid #dce2d5;break-inside:avoid}.terms-section h3{font-size:11px;color:#627356;font-weight:600;margin:0 0 12px}.terms{font-size:12px;line-height:1.9;margin:0;color:#56634f}.tax-note{font-size:10px;color:#798370;margin:18px 0 0}.document-footer{border-top:1px solid #dce2d5;margin-top:38px;padding-top:18px;font:italic 16px Georgia,serif;color:#687a5a;break-inside:avoid}
  @page{size:A4;margin:15mm}@media print{:root{background:white}body{margin:0}.document-tools{display:none}main{margin:0;padding:0;box-shadow:none;min-height:0;max-width:none}th,.total-box,.status{-webkit-print-color-adjust:exact;print-color-adjust:exact}.business h1{font-size:27px}.document-header{padding-bottom:23px}.client-section{padding:25px 0}td{padding:13px 10px}}
  @media screen and (max-width:600px){.document-tools{align-items:flex-start;flex-direction:column}main{margin:0;padding:25px 18px;min-height:0}.document-header{gap:16px}.document-meta{min-width:120px}.business h1{font-size:24px}.document-meta h2{font-size:21px}.contact{font-size:11px}.client-section{gap:16px}.dates{min-width:140px}.dates div{grid-template-columns:1fr;gap:4px}.dates dd{text-align:left}.total-box{min-width:0;width:100%;gap:20px}th,td{padding-left:5px;padding-right:5px;font-size:10px}th{font-size:8px;letter-spacing:.4px}}
 `;
 function closeAll(){for(const w of windows){try{if(!w.closed){w.document.body.replaceChildren();w.close();}}catch{}}windows.clear();}
 function open(record){
  const c=record?.content;
  if(!c||!Array.isArray(c.items)||!c.items.length||!Number.isSafeInteger(record.total_cents))return false;
  const w=window.open('','_blank');if(!w)return false;
  w.opener=null;for(const previous of windows)if(previous.closed)windows.delete(previous);windows.add(w);
  const d=w.document,invoice=c.kind==='invoice',kind=invoice?'Invoice':'Quotation';
  const node=(tag,text='',cls='')=>{const n=d.createElement(tag);n.textContent=String(text??'');if(cls)n.className=cls;return n;};
  d.title=c.business+' - '+kind+' '+record.reference;d.documentElement.lang='en-ZA';
  const charset=d.createElement('meta');charset.charset='utf-8';const viewport=d.createElement('meta');viewport.name='viewport';viewport.content='width=device-width,initial-scale=1';const style=node('style',css);d.head.replaceChildren(charset,viewport,node('title',d.title),style);d.body.replaceChildren();
  const tools=node('nav','','document-tools');tools.setAttribute('aria-label','Document actions');tools.append(node('span','Review the saved document, then print or save it as a PDF.'));const actions=node('div'),print=node('button','Print / save PDF'),close=node('button','Close');print.type=close.type='button';print.onclick=()=>w.print();close.onclick=()=>{windows.delete(w);w.close();};actions.append(print,close);tools.append(actions);
  const main=node('main'),header=node('header','','document-header'),business=node('div','','business'),meta=node('div','','document-meta');
  if(/^ki\s+lifestyle/i.test(c.business)){const logo=node('img','','document-logo');logo.alt=c.business;print.disabled=true;logo.onload=()=>{business.classList.add('has-logo');print.disabled=false;};logo.onerror=()=>{logo.remove();print.disabled=false;};void loadLogo().then(source=>{if(!w.closed)logo.src=source;}).catch(()=>logo.onerror());business.append(logo);}
  business.append(node('h1',c.business));if(c.contact)business.append(node('p',c.contact,'contact'));
  meta.append(node('h2',kind),node('p',record.reference,'reference'),node('span',status[c.status]||'Draft','status'));header.append(business,meta);
  const clientSection=node('section','','client-section'),client=node('div','','client'),dates=node('dl','','dates');client.append(node('p',invoice?'Bill to':'Prepared for','label'),node('h3',c.client));if(c.email)client.append(node('p',c.email));
  const issued=Date.parse(record.created_at);if(Number.isFinite(issued)){const row=node('div');row.append(node('dt','Issued'),node('dd',new Date(issued).toLocaleDateString('en-ZA',{timeZone:'Africa/Johannesburg',day:'numeric',month:'long',year:'numeric'})));dates.append(row);}
  const expiry=day(c.valid_until);if(expiry){const row=node('div');row.append(node('dt',invoice?'Payment due':'Valid until'),node('dd',expiry));dates.append(row);}clientSection.append(client,dates);
  const table=node('table'),head=node('thead'),headRow=node('tr'),body=node('tbody');table.append(node('caption','Itemised services'));for(const title of ['Service','Qty','Unit price','Amount']){const cell=node('th',title);cell.scope='col';headRow.append(cell);}head.append(headRow);
  for(const item of c.items){const row=node('tr');row.append(node('td',item.description),node('td',item.quantity),node('td',money(item.unit_cents)),node('td',money(item.quantity*item.unit_cents)));body.append(row);}table.append(head,body);
  const totals=node('section','','total-section'),total=node('div','','total-box');total.append(node('span','TOTAL · ZAR'),node('strong',money(record.total_cents)));totals.append(total);
  main.append(header,clientSection,table,totals);
  if(c.notes){const terms=node('section','','terms-section');terms.append(node('h3',invoice?'Payment details & notes':'Notes & terms'),node('p',c.notes,'terms'));main.append(terms);}
  main.append(node('footer','Thank you for choosing '+c.business+'.','document-footer'));
  d.body.append(tools,main);w.focus();return true;
 }
 return {open,closeAll};
};
