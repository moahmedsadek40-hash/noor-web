/* نور — طبقة الويب.
   الأندرويد كان يوفّر جسر NoorNative (إشعارات، أذان، بوصلة، موقع، تنزيل صفحات).
   الملف ده يوفّر البدائل المتاحة في المتصفح بنفس الأسماء، مع الحفاظ على حدود المنصة. */
(function(){
"use strict";
var LS=window.localStorage;
function lsGet(k,d){try{var v=LS.getItem(k);return v===null?d:JSON.parse(v)}catch(e){return d}}
function lsSet(k,v){try{LS.setItem(k,JSON.stringify(v))}catch(e){}}

/* ---------------- المصادر ---------------- */
var ADHKAR_URL="https://raw.githubusercontent.com/rn0x/Adhkar-json/main/adhkar.json";
var ADHKAR_KEY="noor_adhkar_v1";
var MUSHAF_BASE="https://cdn.jsdelivr.net/gh/QuranHub/quran-pages-images@main/ayat/hafs/";
var TF_BASE="https://cdn.jsdelivr.net/gh/spa5k/tafsir_api@1.2.3/tafsir/";
var TF_EDITIONS={jalalayn:"ar-tafsir-al-jalalayn",saadi:"ar-tafsir-as-saadi","ru-tafseer-al-saddi":"ru-tafseer-as-saddi"};
var C_MUSHAF="noor-mushaf-v1",C_TF="noor-tafsir-v1";

function mushafUrl(p){return MUSHAF_BASE+p+".png"}
function tfEdition(k){return TF_EDITIONS[k]||k}
function tfUrl(k,s){return TF_BASE+tfEdition(k)+"/"+s+".json"}
function mushafSet(){return lsGet("noor_mushaf_pages",{})}
function tfSet(k){return lsGet("noor_tf_"+k,{})}
function hasCache(){return typeof caches!=="undefined"}
function cacheOpen(n){return hasCache()?caches.open(n):Promise.reject(new Error("no-cache"))}

/* ---------------- إشعارات ---------------- */
function notify(title,body,tag){
 if(!("Notification" in window)||Notification.permission!=="granted")return;
 var o={body:body,icon:"icon-192.png",badge:"icon-192.png",tag:tag||String(Date.now()),dir:"rtl",lang:"ar"};
 if(navigator.serviceWorker&&navigator.serviceWorker.ready){
  navigator.serviceWorker.ready.then(function(r){r.showNotification(title,o)}).catch(function(){try{new Notification(title,o)}catch(e){}});
 }else{try{new Notification(title,o)}catch(e){}}
}

/* ---------------- الجسر ---------------- */
var N={};
window.NoorNative=N;

N.isDark=function(){try{return !!matchMedia("(prefers-color-scheme: dark)").matches}catch(e){return false}};

var wl=null;
N.keepOn=function(on){
 try{
  if(on){if(!wl&&navigator.wakeLock)navigator.wakeLock.request("screen").then(function(s){wl=s;s.addEventListener("release",function(){wl=null})}).catch(function(){})}
  else if(wl){wl.release().catch(function(){});wl=null}
 }catch(e){}
};

/* إعدادات الإشعارات: بتُحفظ هنا، والتذكير بيشتغل والتطبيق مفتوح. */
var CFG=null;
N.saveConfig=function(json){
 try{CFG=JSON.parse(json);lsSet("noor_cfg",CFG)}catch(e){}
 /* أول فتح: منبعتش إشعار ذكر على طول، نبدأ العد من دلوقتي. */
 if(!lsGet("noor_last_dhikr",0))lsSet("noor_last_dhikr",Date.now());
 if(!tickTimer)startTicker();
};

N.requestLocation=function(){
 if(!navigator.geolocation){window.onLocationError("المتصفح مش بيدعم تحديد الموقع");return}
 navigator.geolocation.getCurrentPosition(function(pos){
  window.onLocation(pos.coords.latitude,pos.coords.longitude,pos.coords.accuracy||0);
 },function(err){
  var m=err&&err.code===1?"الموقع مرفوض من إعدادات المتصفح":"تعذّر تحديد موقعك دلوقتي";
  window.onLocationError(m);
 },{enableHighAccuracy:true,timeout:20000,maximumAge:300000});
};
N.hasLocationPermission=function(){return true};
N.locationOn=function(){return true};

N.findMosques=function(la,lo,r){
 var q='[out:json][timeout:25];(node["amenity"="place_of_worship"]["religion"="muslim"](around:'+Math.round(r)+','+la+','+lo+');way["amenity"="place_of_worship"]["religion"="muslim"](around:'+Math.round(r)+','+la+','+lo+'););out center 40;';
 /* ترتيب المرايا: لو واحدة مش شغالة أو رجّعت فاضي بنجرّب اللي بعدها. */
 var eps=["https://overpass-api.de/api/interpreter","https://maps.mail.ru/osm/tools/overpass/api/interpreter","https://overpass.kumi.systems/api/interpreter","https://overpass.osm.ch/api/interpreter"];
 function dist(la1,lo1,la2,lo2){
  var R=6371000,dLa=(la2-la1)*Math.PI/180,dLo=(lo2-lo1)*Math.PI/180;
  var a=Math.sin(dLa/2)*Math.sin(dLa/2)+Math.cos(la1*Math.PI/180)*Math.cos(la2*Math.PI/180)*Math.sin(dLo/2)*Math.sin(dLo/2);
  return 2*R*Math.asin(Math.min(1,Math.sqrt(a)));
 }
 function parse(j){
  var out=[];
  (j.elements||[]).forEach(function(e){
   var ela=e.lat!==undefined?e.lat:(e.center&&e.center.lat),elo=e.lon!==undefined?e.lon:(e.center&&e.center.lon);
   if(ela===undefined||elo===undefined)return;
   var nm=(e.tags&&(e.tags.name||e.tags["name:ar"]||e.tags["name:en"]))||"مسجد";
   out.push({n:nm,la:ela,lo:elo,d:dist(la,lo,ela,elo)});
  });
  out.sort(function(a,b){return a.d-b.d});
  return out.slice(0,30);
 }
 function tryEp(i){
  if(i>=eps.length){window.onMosquesError();return}
  fetch(eps[i],{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:"data="+encodeURIComponent(q)})
   .then(function(res){if(!res.ok)throw new Error("http");return res.text()})
   .then(function(t){
    var j=null;try{j=JSON.parse(t)}catch(e){throw new Error("bad")}
    if(!j||!j.elements)throw new Error("bad");
    var list=parse(j);
    if(!list.length){tryEp(i+1);return}
    window.onMosquesList(r,JSON.stringify(list),"OSM");
   })
   .catch(function(){tryEp(i+1)});
 }
 tryEp(0);
};

/* البوصلة: على iOS محتاجة موافقة من ضغطة المستخدم (وقت فتح الشاشة). */
var oriHandler=null;
N.startCompass=function(){
 if(oriHandler)return;
 oriHandler=function(e){
  var h=null;
  if(typeof e.webkitCompassHeading==="number"&&!isNaN(e.webkitCompassHeading))h=e.webkitCompassHeading;
  else if(e.absolute&&typeof e.alpha==="number")h=(360-e.alpha)%360;
  if(h!==null&&window.onHeading)window.onHeading(h);
 };
 function attach(){
  if("ondeviceorientationabsolute" in window)window.addEventListener("deviceorientationabsolute",oriHandler,true);
  else window.addEventListener("deviceorientation",oriHandler,true);
 }
 try{
  if(typeof DeviceOrientationEvent!=="undefined"&&typeof DeviceOrientationEvent.requestPermission==="function"){
   DeviceOrientationEvent.requestPermission().then(function(r){if(r==="granted")attach()}).catch(function(){});
  }else attach();
 }catch(e){}
};
N.stopCompass=function(){
 if(!oriHandler)return;
 try{window.removeEventListener("deviceorientationabsolute",oriHandler,true);window.removeEventListener("deviceorientation",oriHandler,true)}catch(e){}
 oriHandler=null;
};

/* ---------------- صفحات المصحف ---------------- */
N.mushafPath=function(p){return mushafSet()[p]?mushafUrl(p):""};
N.mushafCached=function(){return Object.keys(mushafSet()).length};
N.mushafWifi=function(){try{var c=navigator.connection;return !c||c.type!=="cellular"}catch(e){return true}};
N.mushafDownload=function(p){
 var set=mushafSet();
 if(set[p]){window.mushafPageReady&&window.mushafPageReady(p,mushafUrl(p));return}
 var url=mushafUrl(p);
 fetch(url,{mode:"cors",cache:"default"}).then(function(r){
  if(!r.ok)throw new Error("http"+r.status);
  return cacheOpen(C_MUSHAF).then(function(c){return c.put(url,r.clone())}).catch(function(){}).then(function(){return true});
 }).then(function(){
  var s=mushafSet();s[p]=1;lsSet("noor_mushaf_pages",s);
  window.mushafPageReady&&window.mushafPageReady(p,url);
 }).catch(function(){window.mushafPageFail&&window.mushafPageFail(p,1)});
};
N.mushafClear=function(){
 lsSet("noor_mushaf_pages",{});
 if(hasCache)caches.delete(C_MUSHAF);
};
N.mushafDownloadAll=function(){
 var todo=[];for(var p=1;p<=604;p++)todo.push(p);
 var done=0,failed=0,set=mushafSet(),i=0;
 function step(){
  if(i>=todo.length){
   window.mushafAllDone&&window.mushafAllDone(done,failed);return;
  }
  var p=todo[i++];
  if(set[p]){done++;window.mushafAllProgress&&window.mushafAllProgress(done,todo.length,failed);step();return}
  var url=mushafUrl(p);
  fetch(url,{mode:"cors"}).then(function(r){
   if(!r.ok)throw new Error("http");
   return cacheOpen(C_MUSHAF).then(function(c){return c.put(url,r.clone())});
  }).then(function(){
   var s=mushafSet();s[p]=1;lsSet("noor_mushaf_pages",s);done++;
  }).catch(function(){failed++}).then(function(){
   window.mushafAllProgress&&window.mushafAllProgress(done,todo.length,failed);
   setTimeout(step,failed>10?400:60);
  });
 }
 window.mushafAllProgress&&window.mushafAllProgress(0,todo.length,0);
 step();
};

/* ---------------- التفسير ---------------- */
N.tfRead=function(){return ""};
N.tfCount=function(k){return Object.keys(tfSet(k)).length};
N.tfReadAsync=function(k,s,cb){
 var url=tfUrl(k,s),set=tfSet(k);
 if(set[s]&&hasCache){
  caches.match(url).then(function(r){return r?r.text():null}).then(function(t){cb(t||"")}).catch(function(){cb("")});
  return;
 }
 fetch(url,{mode:"cors"}).then(function(r){
  if(!r.ok)throw new Error("http"+r.status);
  return r.text().then(function(t){
   var ss=tfSet(k);ss[s]=1;lsSet("noor_tf_"+k,ss);
   if(hasCache)cacheOpen(C_TF).then(function(c){c.put(url,new Response(t,{headers:{"Content-Type":"application/json"}}))}).catch(function(){});
   return t;
  });
 }).then(function(t){cb(t)}).catch(function(){cb("")});
};
N.tfDownload=function(k){
 var done=N.tfCount(k),failed=0,i=1,set=tfSet(k);
 function step(){
  if(i>114){window.tfDone&&window.tfDone(k,done,failed);return}
  var s=i++,url=tfUrl(k,s);
  if(set[s]){window.tfProgress&&window.tfProgress(k,done,failed);step();return}
  fetch(url,{mode:"cors"}).then(function(r){
   if(!r.ok)throw new Error("http");
   return r.text().then(function(t){
    var ss=tfSet(k);ss[s]=1;lsSet("noor_tf_"+k,ss);
    if(hasCache)cacheOpen(C_TF).then(function(c){c.put(url,new Response(t,{headers:{"Content-Type":"application/json"}}))}).catch(function(){});
   });
  }).then(function(){done++}).catch(function(){failed++}).then(function(){
   window.tfProgress&&window.tfProgress(k,done,failed);
   setTimeout(step,failed>10?500:80);
  });
 }
 step();
};
N.tfClear=function(k){
 lsSet("noor_tf_"+k,{});
 if(hasCache)caches.open(C_TF).then(function(c){c.keys().then(function(reqs){reqs.forEach(function(r){if(r.url.indexOf("/"+tfEdition(k)+"/")>=0)c.delete(r)})})});
};

/* ---------------- متابعة الصلوات ---------------- */
N.markPrayed=function(date,k,on){
 var p=lsGet("noor_pray",{});p[date]=p[date]||{};
 if(on)p[date][k]=1;else delete p[date][k];
 lsSet("noor_pray",p);
};
N.getPrayed=function(){return JSON.stringify(lsGet("noor_pray",{}))};

/* ---------------- إشعارات النظام ---------------- */
N.canNotify=function(){return ("Notification" in window)&&Notification.permission==="granted"};
N.askNotify=function(){
 if(!("Notification" in window)){toastW("الإشعارات مش مدعومة في المتصفح ده");return}
 if(Notification.permission==="granted")return;
 if(Notification.permission==="denied"){toastW("الإشعارات مرفوضة. فعّلها من إعدادات المتصفح أو الآيفون");return}
 Notification.requestPermission().then(function(r){
  if(r==="granted"){toastW("تم تفعيل الإشعارات");notify("نور","الإشعارات اتفعّلت","welcome")}
  else toastW("الإشعارات مرفوضة");
 });
};
N.canExact=function(){return false};
N.ignoringBattery=function(){return false};

/* ---------------- إعدادات النظام (مالهاش مقابل في المتصفح) ---------------- */
N.openAppSettings=function(){toastW("الإعدادات من قائمة المتصفح أو من إعدادات الآيفون")};
N.openLocationSettings=function(){toastW("فعّل الموقع من إعدادات المتصفح أو الآيفون")};
N.openNotifSettings=function(){N.askNotify()};
N.openExactSettings=function(){toastW("الويب مالوش تذكير دقيق زي الأندرويد")};
N.askIgnoreBattery=function(){toastW("مفيش قيود بطارية في الويب")};

N.openUrl=function(u){try{window.open(u,"_blank","noopener")}catch(e){location.href=u}};
N.openMap=function(la,lo,nm){
 var q=(nm?encodeURIComponent(nm):"")+"";
 window.open("https://www.google.com/maps/dir/?api=1&destination="+la+","+lo,"_blank","noopener");
};
N.vibrate=function(ms){try{if(navigator.vibrate)navigator.vibrate(ms)}catch(e){}};

/* الأذان الصوتي غير مرفق بالنسخة العامة، فمفيش صوت هنا. */
N.playAdhan=function(){toastW("صوت الأذان مش متوفر في نسخة الويب")};
N.stopAdhan=function(){};
N.stopAdhanPlayback=function(){};
N.testAdhan=function(){toastW("صوت الأذان مش متوفر في نسخة الويب، لكن الإشعار بييجي في وقته والتطبيق مفتوح")};
N.testDhikr=function(t){notify("ذكر",t||"سبحان الله وبحمده","test-dhikr")};

/* ---------------- تذكير محلي (والتطبيق مفتوح) ---------------- */
var tickTimer=null;
function tick(){
 if(!CFG)return;
 var now=Date.now(),d=new Date(),mins=d.getHours()*60+d.getMinutes();
 var dk=CFG.dhikr;
 if(dk&&dk.on&&dk.pool&&dk.pool.length&&mins>=dk.startMin&&mins<=dk.endMin){
  var last=lsGet("noor_last_dhikr",0);
  if(!last||now-last>=dk.intervalMin*60000){
   lsSet("noor_last_dhikr",now);
   var i=(lsGet("noor_dhikr_i",0))%dk.pool.length;lsSet("noor_dhikr_i",i+1);
   notify("ذكر",dk.pool[i],"dhikr-"+now);
  }
 }
 (CFG.adhanTimes||[]).forEach(function(x){
  var k="adhan_"+x.t;
  if(now>=x.t&&now-x.t<900000&&!lsGet(k,false)){lsSet(k,true);notify("حان وقت صلاة "+x.name,"افتح نور لمتابعة الصلاة والذكر","adhan-"+x.t)}
 });
 (CFG.trackTimes||[]).forEach(function(x){
  var k="track_"+x.d+"_"+x.k;
  if(now>=x.t&&now-x.t<900000&&!lsGet(k,false)){lsSet(k,true);notify("صليت "+x.n+"؟","افتح نور وعلّم الصلاة من «متابعة الصلوات»","track-"+x.t)}
 });
}
function startTicker(){
 if(tickTimer)return;
 tickTimer=setInterval(tick,30000);
 tick();
 document.addEventListener("visibilitychange",function(){if(!document.hidden)tick()});
}
function toastW(t){
 var d=document.createElement("div");d.className="toast";d.textContent=t;document.body.appendChild(d);
 setTimeout(function(){d.remove()},2600);
}

/* ---------------- الأذكار: تُجلب من مصدرها وقت التشغيل وتُخزَّن ---------------- */
function buildAdhkar(raw){
 var cats=raw.map(function(c){
  return {name:c.category||"أذكار",items:(c.array||[]).map(function(it){return {t:it.text,c:+it.count>0?+it.count:1}})};
 }).filter(function(c){return c.items.length});
 var more=window.MORE_ADHKAR||[];
 window.ADHKAR=cats.concat(more);
 window.MORE_START=cats.length;
 return cats.length;
}
function loadAdhkar(done){
 var cached=lsGet(ADHKAR_KEY,null);
 if(cached&&cached.length){
  try{buildAdhkar(cached);done(true);return}catch(e){}
 }
 var to=setTimeout(function(){done(false)},7000);
 fetch(ADHKAR_URL,{mode:"cors"}).then(function(r){
  if(!r.ok)throw new Error("http"+r.status);
  return r.json();
 }).then(function(j){
  clearTimeout(to);
  try{lsSet(ADHKAR_KEY,j);buildAdhkar(j);done(true)}catch(e){done(false)}
 }).catch(function(){clearTimeout(to);done(false)});
}

/* ---------------- تشغيل التطبيق ---------------- */
function injectApp(){
 var s=document.createElement("script");
 s.src="app.js";
 s.onload=function(){afterBoot()};
 s.onerror=function(){};
 document.body.appendChild(s);
}
function clickTab(v){var b=document.querySelector('nav button[data-t="'+v+'"]');if(b){b.click();return true}return false}
function clickA(sel){var b=document.querySelector(sel);if(b){b.click();return true}return false}
function seq(fns){
 var i=0;
 (function next(){
  if(i>=fns.length)return;
  var f=fns[i++];
  try{f()}catch(e){}
  setTimeout(next,70);
 })();
}
function route(){
 var h=(location.hash||"").replace(/^#\/?/,"");
 if(!h)return;
 var p=h.split("/"),v=p[0];
 if(v==="home"||v==="adhkar"||v==="quran"||v==="prayer"||v==="settings"){clickTab(v);return}
 if(v==="qibla"||v==="mosques"||v==="track"||v==="zakat"){seq([function(){clickTab("prayer")},function(){clickA('[data-a="open"][data-v="'+v+'"]')}]);return}
 if(v==="tasbih"||v==="custom"){seq([function(){clickTab("adhkar")},function(){clickA('[data-a="open"][data-v="'+v+'"]')}]);return}
 if(v==="dhikr"){seq([function(){clickTab("adhkar")},function(){clickA('[data-a="open"][data-v="dhikrlist"][data-id="0"]')}]);return}
 if(v==="duas"){var id=(window.MORE_START||0)+1;seq([function(){clickTab("adhkar")},function(){clickA('[data-a="open"][data-v="dhikrlist"][data-id="'+id+'"]')}]);return}
 if(v==="radio"){seq([function(){clickTab("home")},function(){clickA('[data-a="open"][data-v="radio"]')}]);return}
 if(v==="reader"){seq([function(){clickTab("quran")},function(){clickA('[data-a="read"]')}]);return}
 if(v==="tafsir"){seq([function(){clickTab("quran")},function(){clickA('[data-a="qtab"][data-tab="t"]')}]);return}
 if(v==="search"){seq([function(){clickTab("quran")},function(){clickA('[data-a="qtab"][data-tab="q"]')}]);return}
 clickTab("home");
}
var booted=false,adhkarReady=false;
function afterBoot(){
 if(booted)return;
 booted=true;
 route();
 window.addEventListener("hashchange",route);
 if(!adhkarReady){
  loadAdhkar(function(ok){
   if(!ok)return;
   adhkarReady=true;
   var cur=document.querySelector("nav button.on");
   var t=cur?cur.dataset.t:"home";
   if(t==="adhkar"||t==="home"){clickTab(t);route()}
  });
 }
 var local=location.hostname==="localhost"||location.hostname==="127.0.0.1";
 if("serviceWorker" in navigator&&(location.protocol==="https:"||local)){
  navigator.serviceWorker.register("sw.js").catch(function(){});
 }
 startTicker();
}

/* ---------------- البدء ---------------- */
loadAdhkar(function(ok){adhkarReady=ok;injectApp()});
})();
