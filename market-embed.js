/* Shared public TradingView embed. Inputs contain market settings only. */
window.createQuestMarketEmbed=({host,status,kind,config,title})=>{
  if(!['advanced-chart','market-quotes'].includes(kind))throw new RangeError('Unsupported market widget.');
  const node=(tag,text,cls='')=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
  host.replaceChildren();host.setAttribute('aria-busy','true');status.textContent='Loading TradingView…';
  const wrap=document.createElement('div');wrap.className='tradingview-widget-container';
  const content=document.createElement('div');content.className='tradingview-widget-container__widget';wrap.append(content);
  const credit=document.createElement('div');credit.className='tradingview-widget-copyright';
  const link=node('a','Market data by TradingView');link.href='https://www.tradingview.com/';link.target='_blank';link.rel='noopener noreferrer';credit.append(link);wrap.append(credit);
  let destroyed=false,observing=true,state='loading';
  const observer=new MutationObserver(()=>{
    const frame=wrap.querySelector('iframe');if(!frame||!observing)return;
    observing=false;observer.disconnect();frame.title=title;frame.allowFullscreen=true;
    frame.addEventListener('load',()=>{
      if(destroyed)return;clearTimeout(timer);state='frame_loaded';host.setAttribute('aria-busy','false');
      // Loading an iframe does not establish that its quotes are current.
      status.textContent='TradingView chart opened. Check the provider’s quote time, market status and any delay inside the chart.';
    });
  });
  const fail=()=>{
    if(destroyed)return;clearTimeout(timer);observer.disconnect();state='unavailable';host.setAttribute('aria-busy','false');
    host.replaceChildren(node('p','Market data could not be loaded. Check your connection, reload, or open the full chart.','trading-widget-error'));
    status.textContent='TradingView is unavailable in this window. No sample prices have been substituted.';
  };
  const timer=setTimeout(fail,20000);observer.observe(wrap,{childList:true,subtree:true});
  const script=document.createElement('script');script.src=`https://s3.tradingview.com/external-embedding/embed-widget-${kind}.js`;
  script.async=true;script.textContent=JSON.stringify(config);script.onerror=fail;wrap.append(script);host.append(wrap);
  return {get state(){return state;},destroy(){destroyed=true;state='inactive';clearTimeout(timer);observer.disconnect();host.replaceChildren();host.setAttribute('aria-busy','false');}};
};
