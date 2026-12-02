const CACHE='svitlo-v6';
const ASSETS=['/','/manifest.webmanifest','/icon.svg'];

async function precacheApp(cache){
  const response=await fetch('/',{cache:'reload'});
  if(!response.ok)throw new Error('App shell unavailable');
  await cache.put('/',response.clone());
  const html=await response.clone().text();
  const urls=[...html.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
    .map(match=>match[1])
    .filter(url=>url.startsWith('/')||url.startsWith('./'))
    .map(url=>new URL(url,location.origin).href);
  await Promise.all(urls.map(async url=>{
    try{
      const assetResponse=await fetch(url,{cache:'reload'});
      if(assetResponse.ok)await cache.put(url,assetResponse.clone());
    }catch{}
  }));
}

self.addEventListener('install',e=>{
  e.waitUntil(caches.open(CACHE).then(async cache=>{
    await cache.addAll(ASSETS.filter(asset=>asset!=='/'));
    await precacheApp(cache);
  }).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',e=>{
  e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('push',e=>{
  let data={title:'Світло',body:'Оновлення графіку ДТЕК'};
  try{data={...data,...e.data.json()}}catch{}
  e.waitUntil(self.registration.showNotification(data.title,{
    body:data.body,icon:data.icon||'/icon.svg',badge:data.badge||'/icon.svg',data:{url:'/'}
  }));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{
    for(const client of list){if('focus' in client)return client.focus()}
    return clients.openWindow(e.notification.data?.url||'/');
  }));
});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  if(e.request.mode==='navigate'){
    e.respondWith(fetch(e.request).then(response=>{
      if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put('/',copy))}
      return response;
    }).catch(async()=>{
      const cachedApp=await caches.match('/');
      return cachedApp||new Response('<!doctype html><html lang="uk"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Світло</title></head><body><div id="root"></div></body></html>',{status:200,headers:{'Content-Type':'text/html'}});
    }));
    return;
  }
  if(new URL(e.request.url).pathname.startsWith('/api/')){
    e.respondWith(fetch(e.request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(e.request,copy));return response}).catch(()=>caches.match(e.request)));
    return;
  }
  e.respondWith(caches.match(e.request).then(cached=>cached||fetch(e.request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(e.request,copy));return response}).catch(()=>caches.match('/'))));
});
