/* Real provider charts. This module generates no prices, history or predictions. */
window.createQuestForecastLive=(root,{markets,onSelection=()=>{}})=>{
  const feeds={
    nvda:['NASDAQ:NVDA','USD / share · Nasdaq'],aapl:['NASDAQ:AAPL','USD / share · Nasdaq'],
    msft:['NASDAQ:MSFT','USD / share · Nasdaq'],tsla:['NASDAQ:TSLA','USD / share · Nasdaq'],
    amzn:['NASDAQ:AMZN','USD / share · Nasdaq'],googl:['NASDAQ:GOOGL','USD / share · Nasdaq'],meta:['NASDAQ:META','USD / share · Nasdaq'],
    btc:['BITSTAMP:BTCUSD','USD / coin · Bitstamp'],eth:['BITSTAMP:ETHUSD','USD / coin · Bitstamp'],
    sol:['COINBASE:SOLUSD','USD / coin · Coinbase'],xrp:['BITSTAMP:XRPUSD','USD / coin · Bitstamp'],bnb:['BINANCE:BNBUSDT','USDT / coin · Binance'],
    gold:['OANDA:XAUUSD','USD / troy ounce · spot reference'],silver:['OANDA:XAGUSD','USD / troy ounce · spot reference'],
    platinum:['OANDA:XPTUSD','USD / troy ounce · spot reference'],copper:['COMEX:HG1!','USD / pound · continuous futures'],
    wti:['TVC:USOIL','USD / barrel · CFD reference'],brent:['TVC:UKOIL','USD / barrel · CFD reference']
  };
  const intervals=[['1','1 minute'],['5','5 minutes'],['15','15 minutes'],['60','1 hour'],['240','4 hours'],['D','1 day']];
  const node=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text;if(cls)el.className=cls;return el;};
  let selected='btc',interval='60',visible=false,chart=null,destroyed=false;
  root.className='ql-live-market';
  root.innerHTML='<div class="ql-live-heading"><div><div class="ql-live-eyebrow">Market data / TradingView</div><h3>Real market chart</h3><p>Prices and candles come from the selected provider.</p></div><a class="ql-button" data-live-open target="_blank" rel="noopener noreferrer">Open provider chart ↗</a></div><div class="ql-toolbar"><div class="ql-control-group"><label class="ql-select-label">Market<select class="ql-select" data-live-market></select></label><label class="ql-select-label">Interval<select class="ql-select" data-live-interval></select></label></div><button class="ql-button" data-live-retry type="button">Reload chart</button></div><p class="ql-live-feed" data-live-feed></p><p class="ql-live-status" data-live-status role="status">Open Forecast Lab to load the market chart.</p><div class="ql-live-chart" data-live-chart></div><div class="ql-live-notes"><p><b>Chart time:</b> Africa/Johannesburg (UTC+2). Move the crosshair over a candle to inspect its price and time; drag or pinch to explore history.</p><p><b>Feed timing:</b> streaming availability, exchange delays and closed-market status are shown by TradingView. A loaded chart is not proof of a current quote.</p><p><b>Exness:</b> these reference feeds can differ from your account’s bid, ask and spread. Check the listed symbol and price in Exness.</p><p><b>Forecast model:</b> a validated prediction model is not connected. The separate simulation demo contains generated prices and paths.</p></div>';
  const $=query=>root.querySelector(query),market=$('[data-live-market]'),period=$('[data-live-interval]'),status=$('[data-live-status]'),host=$('[data-live-chart]');
  for(const group of [...new Set(markets.map(m=>m.group))]){
    const options=document.createElement('optgroup');options.label=group;
    for(const item of markets.filter(m=>m.group===group&&feeds[m.id])){const option=node('option',item.name);option.value=item.id;options.append(option);}
    if(options.children.length)market.append(options);
  }
  for(const [value,label] of intervals){const option=node('option',label);option.value=value;period.append(option);}
  function selection(){
    market.value=selected;period.value=interval;const [symbol,unit]=feeds[selected];
    $('[data-live-feed]').textContent=symbol+' · '+unit;
    $('[data-live-open]').href='https://www.tradingview.com/chart/?'+new URLSearchParams({symbol,interval});
  }
  function stop(){chart?.destroy();chart=null;}
  function mount(){
    stop();if(destroyed||!visible)return;
    if(navigator.onLine===false){status.textContent='You’re offline. The market feed is disconnected; reconnect and reload.';return;}
    if(typeof window.createQuestMarketEmbed!=='function'){status.textContent='The market chart could not start. Refresh Quest and retry.';return;}
    chart=window.createQuestMarketEmbed({host,status,kind:'advanced-chart',title:markets.find(m=>m.id===selected).name+' reference market chart',config:{
      autosize:true,symbol:feeds[selected][0],interval,timezone:'Africa/Johannesburg',theme:'dark',style:'1',locale:'en',
      allow_symbol_change:false,hide_top_toolbar:false,hide_side_toolbar:innerWidth<680,withdateranges:true,
      hide_legend:false,hide_volume:false,save_image:true,calendar:false,backgroundColor:'#050d12',gridColor:'rgba(130,157,159,0.12)',support_host:'https://www.tradingview.com'
    }});
  }
  function setSelection(asset,minutes,{notify=false}={}){
    const next=String(minutes)==='1440'?'D':String(minutes);
    if(!feeds[asset]||!intervals.some(([value])=>value===next))return false;
    const changed=asset!==selected||next!==interval;selected=asset;interval=next;selection();
    if(changed)mount();if(notify)onSelection({asset:selected,interval:interval==='D'?1440:Number(interval)});return true;
  }
  market.onchange=()=>setSelection(market.value,interval,{notify:true});period.onchange=()=>setSelection(selected,period.value,{notify:true});
  $('[data-live-retry]').onclick=mount;
  const online=()=>{if(visible)mount();};
  const offline=()=>{stop();status.textContent='You’re offline. The market feed is disconnected; reconnect and reload.';};
  window.addEventListener('online',online);window.addEventListener('offline',offline);selection();
  return {
    setVisible(value){const next=!!value;if(next===visible||destroyed)return;visible=next;if(visible)mount();else{stop();status.textContent='Market chart paused while this view is hidden.';}},
    setSelection,
    reset(){stop();selected='btc';interval='60';selection();if(visible)mount();},
    snapshot(){return {asset:selected,symbol:feeds[selected][0],interval,visible,state:chart?.state||(navigator.onLine===false?'offline':'inactive'),source:'TradingView',brokerConnected:false};},
    destroy(){destroyed=true;visible=false;stop();window.removeEventListener('online',online);window.removeEventListener('offline',offline);root.replaceChildren();}
  };
};
