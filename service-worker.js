/* The build supplies an exact public-asset allowlist. No API or page data is cached. */
const RELEASE='__QUEST_RELEASE__';
const PUBLIC_ASSETS=__QUEST_PUBLIC_ASSETS__;
const CACHE=`quest-public-${RELEASE}`;
const allowed=new Set(PUBLIC_ASSETS.map(path=>new URL(path,self.location.origin).href));
self.addEventListener('install',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await Promise.all(PUBLIC_ASSETS.map(async path=>{
      const response=await fetch(new Request(path,{cache:'reload',credentials:'omit'}));
      if(!response.ok)throw new Error('Public app assets could not load.');
      await cache.put(path,response);
    }));
    // A running app keeps its current code until the person chooses Update.
  })());
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=(await caches.keys()).filter(key=>key.startsWith('quest-public-'));
    // Keep one previous public release for tabs still finishing their work.
    const old=keys.filter(key=>key!==CACHE);
    await Promise.all(old.slice(0,-1).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('message',event=>{
  if(event.data?.type==='ACTIVATE_UPDATE')self.skipWaiting();
  if(event.data?.type==='QUEST_PUSH_BIND')event.waitUntil((async()=>{
    try{
      const binding=event.data.binding;
      if(binding!==null&&!/^[a-f0-9-]{36}$/i.test(binding||''))throw Error('Invalid binding');
      await pushBinding(true,binding);
      for(const notification of await self.registration.getNotifications())if(notification.tag.startsWith('quest-'))notification.close();
      event.ports[0]?.postMessage({ok:true});
    }catch{event.ports[0]?.postMessage({ok:false});}
  })());
});
// Only an opaque device binding is retained. No user, project or permission data is stored.
function pushBinding(write=false,value=null){return new Promise((resolve,reject)=>{
  const open=indexedDB.open('quest-device-push',1);
  open.onupgradeneeded=()=>open.result.createObjectStore('device');
  open.onerror=()=>reject(open.error);
  open.onsuccess=()=>{const db=open.result,tx=db.transaction('device',write?'readwrite':'readonly'),store=tx.objectStore('device');
    const request=write?store.put(value,'binding'):store.get('binding');let result;
    request.onsuccess=()=>{result=request.result;};tx.oncomplete=()=>{db.close();resolve(result);};tx.onerror=()=>{db.close();reject(tx.error);};
  };
});}
self.addEventListener('push',event=>{
  event.waitUntil((async()=>{
    let data;try{data=event.data.json();}catch{return;}
    if(data?.v!==1||!data.binding||data.binding!==await pushBinding())return;
    const tag=/^quest-[a-f0-9-]{36}$/i.test(data.tag||'')?data.tag:'quest-test';
    await self.registration.showNotification('Quest',{
      body:data.test?'Your Quest test notification has arrived.':'You have a new update. Open Quest to view your notifications.',
      icon:'/icons/quest-192.png',badge:'/icons/quest-192.png',tag,renotify:false,
      data:{quest:true}
    });
  })());
});
self.addEventListener('notificationclick',event=>{
  if(!event.notification.data?.quest)return;event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const client=windows.find(w=>w.focused)||windows.find(w=>new URL(w.url).origin===self.location.origin);
    if(client){client.postMessage({type:'QUEST_OPEN_NOTIFICATIONS'});await client.focus();}
    else await self.clients.openWindow('/?view=notifications');
  })());
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(request.method!=='GET'||url.origin!==self.location.origin||request.headers.has('authorization'))return;
  if(request.mode==='navigate'){
    event.respondWith((async()=>{
      try{return await fetch(request);}catch{
        return (await caches.open(CACHE)).match('/offline.html');
      }
    })());return;
  }
  if(url.search||!allowed.has(url.href))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE),cached=await cache.match(request);
    return cached||fetch(request);
  })());
});
