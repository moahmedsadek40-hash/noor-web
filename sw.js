/* نور — service worker: التطبيق يفتح بدون إنترنت بعد أول مرة. */
var VER="noor-web-2";
var SHELL=["./","./index.html","./style.css","./meta.js","./pages.js","./more.js","./prayer.js","./web.js","./app.js","./quran.js",
"./NoorUI.ttf","./NoorNaskh.ttf","./AmiriQuran.ttf","./manifest.webmanifest","./icon-192.png","./icon-512.png","./apple-touch-icon.png"];

self.addEventListener("install",function(e){
 e.waitUntil(caches.open(VER).then(function(c){
  return Promise.all(SHELL.map(function(u){
   return c.add(new Request(u,{cache:"reload"})).catch(function(){});
  }));
 }).then(function(){return self.skipWaiting()}));
});

self.addEventListener("activate",function(e){
 e.waitUntil(caches.keys().then(function(keys){
  return Promise.all(keys.map(function(k){if(k!==VER)return caches.delete(k)}));
 }).then(function(){return self.clients.claim()}));
});

self.addEventListener("fetch",function(e){
 var req=e.request;
 if(req.method!=="GET")return;
 var url=new URL(req.url);

 if(req.mode==="navigate"){
  e.respondWith(
   caches.match("./index.html").then(function(r){return r||fetch(req)}).catch(function(){return caches.match("./index.html")})
  );
  return;
 }

 if(url.origin===location.origin){
  /* من الكاش فورًا، وفي نفس الوقت بنحدّث النسخة في الخلفية (stale-while-revalidate). */
  e.respondWith(
   caches.match(req,{ignoreSearch:true}).then(function(r){
    var net=fetch(req).then(function(res){
     if(res&&res.ok){var cp=res.clone();caches.open(VER).then(function(c){c.put(req,cp)})}
     return res;
    }).catch(function(){return r});
    return r||net;
   }).catch(function(){return caches.match("./index.html")})
  );
  return;
 }

 /* صور المصحف وملفات التفسير: من الكاش أولًا حتى تعمل بدون إنترنت. */
 var cacheable=/quran-pages-images/.test(url.href)||/tafsir_api/.test(url.href)||/raw\.githubusercontent\.com\/rn0x\/Adhkar-json/.test(url.href);
 if(cacheable){
  e.respondWith(
   caches.match(req).then(function(r){
    if(r)return r;
    return fetch(req).then(function(res){
     if(res&&(res.ok||res.type==="opaque")){var cp=res.clone();caches.open(VER).then(function(c){c.put(req,cp)})}
     return res;
    });
   })
  );
 }
});

self.addEventListener("notificationclick",function(e){
 e.notification.close();
 e.waitUntil(clients.matchAll({type:"window",includeUncontrolled:true}).then(function(list){
  for(var i=0;i<list.length;i++){if(list[i].url.indexOf(location.origin)===0)return list[i].focus()}
  return clients.openWindow("./");
 }));
});
