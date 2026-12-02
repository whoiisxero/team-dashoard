/* Printable business documents use saved data and the matching business branding. */
window.createQuestQuoteDocument=({logoSource=null}={})=>{
 const windows=new Set(),windowTokens=new WeakMap(),previews=new Map();let logoData=null;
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
  .document-meta{text-align:right;min-width:180px;max-width:48%}.document-meta h2{font:normal 36px/1.15 Georgia,serif;margin:6px 0 14px;color:#4a245b}.reference{font-size:11px;letter-spacing:.4px;overflow-wrap:anywhere}.status{display:inline-block;padding:6px 10px;border:1px solid #d9dfd1;border-radius:4px;font-size:10px;margin-top:14px;color:#617052;background:#f5f7f0}
  .client-section{display:flex;justify-content:space-between;gap:28px;padding:30px 0}.client{min-width:0;flex:1}.label{color:#76836f;font-size:10px;letter-spacing:1.8px;text-transform:uppercase;margin:0 0 10px}.client h3{font-size:16px;margin:0 0 8px;font-weight:500;overflow-wrap:anywhere}.client p{margin:0;font-size:12px;color:#65705e;overflow-wrap:anywhere}.dates{display:grid;gap:12px;align-content:start;min-width:180px;max-width:48%;margin:0}.dates div{display:grid;grid-template-columns:auto auto;gap:18px;font-size:11px}.dates dt{color:#73806b}.dates dd{margin:0;text-align:right;overflow-wrap:anywhere}
  table{width:100%;border-collapse:collapse;table-layout:fixed;margin:12px 0 0}caption{text-align:left;color:#76836f;font-size:10px;letter-spacing:1.8px;text-transform:uppercase;padding-bottom:12px}thead{display:table-header-group}th{background:#f1edf4;color:#694b76;text-transform:uppercase;font-size:9px;letter-spacing:1px;font-weight:600;padding:13px 10px;text-align:right;border-bottom:1px solid #ccd6c3}th:first-child{text-align:left;width:46%}th:nth-child(2){width:10%}th:nth-child(3),th:nth-child(4){width:22%}td{padding:17px 10px;border-bottom:1px solid #e4e8df;font-size:12px;line-height:1.65;text-align:right;vertical-align:top;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}td:first-child{text-align:left;white-space:pre-wrap}tr{break-inside:avoid}
  .total-section{display:flex;justify-content:flex-end;margin:24px 0 35px;break-inside:avoid}.total-box{min-width:300px;max-width:100%;display:flex;justify-content:space-between;gap:35px;padding:19px 15px;background:#482458;color:#fff;align-items:center;border-radius:12px}.total-box span{color:#e7d396;font-size:11px;letter-spacing:.8px}.total-box strong{font:normal 24px Georgia,serif;font-variant-numeric:tabular-nums;text-align:right}
  .terms-section{padding:22px 0 0;border-top:1px solid #dce2d5;orphans:3;widows:3}.terms-section h3{font-size:11px;color:#627356;font-weight:600;margin:0 0 12px}.terms{font-size:12px;line-height:1.9;margin:0;color:#56634f}.tax-note{font-size:10px;color:#798370;margin:18px 0 0}.document-footer{border-top:1px solid #dce2d5;margin-top:38px;padding-top:18px;font:italic 16px Georgia,serif;color:#687a5a;break-inside:avoid}
  @page{size:A4;margin:15mm}@media print{:root{background:white}body{margin:0}.document-tools{display:none}main{margin:0;padding:0;box-shadow:none;min-height:0;max-width:none}th,.total-box,.status{-webkit-print-color-adjust:exact;print-color-adjust:exact}.business h1{font-size:27px}.document-header{padding-bottom:23px}.client-section{padding:25px 0}td{padding:13px 10px}}
  @media screen and (max-width:600px){.document-tools{align-items:flex-start;flex-direction:column}main{margin:0;padding:25px 18px;min-height:0}.document-header{gap:16px}.document-meta{min-width:120px}.business h1{font-size:24px}.document-meta h2{font-size:21px}.contact{font-size:11px}.client-section{gap:16px}.dates{min-width:140px}.dates div{grid-template-columns:1fr;gap:4px}.dates dd{text-align:left}.total-box{min-width:0;width:100%;gap:20px}th,td{padding-left:5px;padding-right:5px;font-size:10px}th{font-size:8px;letter-spacing:.4px}}
 `;

 const safeMoney=value=>Number.isSafeInteger(value)?money(value):'—';
 const kiBusiness=record=>/^ki\s+lifestyle/i.test(record.content.business||'');
 function layout(d,record){
  const c=record.content,invoice=c.kind==='invoice',node=(tag,text='',cls='')=>{const n=d.createElement(tag);n.textContent=String(text??'');if(cls)n.className=cls;return n;};
  const main=node('main'),header=node('header','','document-header'),business=node('div','','business'),meta=node('div','','document-meta');
  let logo=null;if(kiBusiness(record)){logo=node('img','','document-logo');logo.alt=c.business;business.append(logo);}
  business.append(node('h1',c.business||'Business name'));if(c.contact)business.append(node('p',c.contact,'contact'));
  meta.append(node('h2',invoice?'Invoice':'Quotation'),node('p',record.reference||'DRAFT','reference'),node('span',status[c.status]||'Draft','status'));header.append(business,meta);
  const clients=node('section','','client-section'),client=node('div','','client'),dates=node('dl','','dates');client.append(node('p',invoice?'Bill to':'Prepared for','label'),node('h3',c.client||'Client name'));if(c.email)client.append(node('p',c.email));
  const issued=Date.parse(record.created_at);if(Number.isFinite(issued)){const row=node('div');row.append(node('dt','Issued'),node('dd',new Date(issued).toLocaleDateString('en-ZA',{timeZone:'Africa/Johannesburg',day:'numeric',month:'long',year:'numeric'})));dates.append(row);}
  if(typeof c.from_quote_reference==='string'&&c.from_quote_reference){const row=node('div');row.append(node('dt','Related quote'),node('dd',c.from_quote_reference.slice(0,100)));dates.append(row);}
  const expiry=day(c.valid_until);if(expiry){const row=node('div');row.append(node('dt',invoice?'Payment due':'Valid until'),node('dd',expiry));dates.append(row);}clients.append(client,dates);
  const table=node('table'),head=node('thead'),heading=node('tr'),body=node('tbody');table.append(node('caption','Itemised services'));for(const title of ['Service','Qty','Unit price','Amount']){const th=node('th',title);th.scope='col';heading.append(th);}head.append(heading);
  for(const item of c.items.length?c.items:[{description:'Add a service line'}]){const row=node('tr'),valid=Number.isSafeInteger(item.unit_cents)&&Number.isInteger(item.quantity);row.append(node('td',item.description||'Service description'),node('td',Number.isInteger(item.quantity)?item.quantity:'—'),node('td',safeMoney(item.unit_cents)),node('td',safeMoney(valid?item.quantity*item.unit_cents:null)));body.append(row);}table.append(head,body);
  const totals=node('section','','total-section'),total=node('div','','total-box');total.append(node('span',(invoice?'INVOICE TOTAL':'QUOTE TOTAL')+' · ZAR'),node('strong',safeMoney(record.total_cents)));totals.append(total);main.append(header,clients,table,totals);
  if(c.notes){const terms=node('section','','terms-section');terms.append(node('h3',invoice?'Payment details & notes':'Notes & terms'),node('p',c.notes,'terms'));main.append(terms);}
  main.append(node('footer','Thank you for choosing '+(c.business||'our business')+'.','document-footer'));
  return {main,logo,business};
 }
 function usable(w){try{return windows.has(w)&&!w.closed&&w.location.href==='about:blank';}catch{return false;}}
 function reserve(){const w=window.open('','_blank');if(!w)return null;w.opener=null;windows.add(w);w.document.title='Preparing saved document';w.document.body.textContent='Saving your document in Quest. The PDF will open here after the save is confirmed.';return w;}
 function fail(w){if(!usable(w))return;windowTokens.delete(w);w.document.title='Document not saved';w.document.body.textContent='The save was not confirmed. Return to Quest and retry. No document is ready to send yet.';}
 function release(w){windows.delete(w);windowTokens.delete(w);try{if(!w.closed){w.document.body.replaceChildren();w.close();}}catch{}}
 function clearPreview(target){const entry=previews.get(target);entry?.observer?.disconnect();previews.delete(target);target.shadowRoot?.replaceChildren();target.style.height='';}
 function closeAll(){for(const target of [...previews.keys()])clearPreview(target);for(const w of [...windows])release(w);}
 function preview(target,record){
  if(!target||!record?.content)return;clearPreview(target);const root=target.shadowRoot||target.attachShadow({mode:'open'}),style=document.createElement('style');
  style.textContent=css+`:host{display:block;position:relative;color:#29352e;font-family:Arial,Helvetica,sans-serif}.preview-canvas{position:absolute;left:0;top:0;width:794px;transform-origin:top left}.preview-canvas main{width:794px;max-width:none;min-height:1123px;margin:0;padding:56.7px;box-shadow:none}.preview-canvas .document-header{gap:30px;padding-bottom:23px}.preview-canvas .business h1{font-size:27px}.preview-canvas .document-meta{min-width:180px}.preview-canvas .document-meta h2{font-size:36px}.preview-canvas .contact{font-size:12px}.preview-canvas .client-section{gap:28px;padding:25px 0}.preview-canvas .dates{min-width:180px}.preview-canvas .dates div{grid-template-columns:auto auto;gap:18px}.preview-canvas .dates dd{text-align:right}.preview-canvas .total-box{min-width:300px;width:auto;gap:35px}.preview-canvas td{font-size:12px;padding:13px 10px}.preview-canvas th{font-size:9px;letter-spacing:1px;padding:13px 10px}`;
  const canvas=document.createElement('div');canvas.className='preview-canvas';const paper=layout(document,record);canvas.append(paper.main);root.append(style,canvas);
  const entry={};previews.set(target,entry);
  const fit=()=>{if(previews.get(target)!==entry)return;const scale=Math.min(1,(target.clientWidth||380)/794);canvas.style.transform='scale('+scale+')';const height=Math.ceil(canvas.scrollHeight*scale)+'px';if(target.style.height!==height)target.style.height=height;};
  if(typeof ResizeObserver==='function'){entry.observer=new ResizeObserver(fit);entry.observer.observe(target);entry.observer.observe(canvas);}fit();
  if(paper.logo)void loadLogo().then(src=>{if(previews.get(target)!==entry)return;paper.logo.onload=()=>{paper.business.classList.add('has-logo');fit();};paper.logo.src=src;}).catch(()=>{if(previews.get(target)===entry){paper.logo.remove();fit();}});
 }
 function open(record,{target=null}={}){
  if(!record?.content||!Array.isArray(record.content.items)||!record.content.items.length||!Number.isSafeInteger(record.total_cents))return false;
  const w=target||reserve();if(!usable(w))return false;const token={};windowTokens.set(w,token);const d=w.document,c=record.content,kind=c.kind==='invoice'?'Invoice':'Quotation';
  d.title=c.business+' - '+kind+' '+record.reference;d.documentElement.lang='en-ZA';
  const node=(tag,text='',cls='')=>{const n=d.createElement(tag);n.textContent=text;if(cls)n.className=cls;return n;};
  const charset=d.createElement('meta');charset.charset='utf-8';const viewport=d.createElement('meta');viewport.name='viewport';viewport.content='width=device-width,initial-scale=1';d.head.replaceChildren(charset,viewport,node('title',d.title),node('style',css));d.body.replaceChildren();
  const tools=node('nav','','document-tools');tools.setAttribute('aria-label','Document actions');tools.append(node('span','Saved document · review, print or save as PDF.'));const actions=node('div'),print=node('button','Print / save PDF'),close=node('button','Close');print.type=close.type='button';print.onclick=()=>w.print();close.onclick=()=>release(w);actions.append(print,close);tools.append(actions);
  const paper=layout(d,record);d.body.append(tools,paper.main);
  if(paper.logo){print.disabled=true;const current=()=>usable(w)&&windowTokens.get(w)===token;paper.logo.onload=()=>{if(current()){paper.business.classList.add('has-logo');print.disabled=false;}};paper.logo.onerror=()=>{if(current()){paper.logo.remove();print.disabled=false;}};void loadLogo().then(src=>{if(current())paper.logo.src=src;}).catch(()=>paper.logo.onerror());}
  w.focus();return true;
 }
 return {open,reserve,fail,release,preview,clearPreview,closeAll};
};
