/* Analysis hub: headline numbers from the manpower losses data (same-origin). */
(function(){"use strict";
var fmt=function(n){return n==null?"\u2013":Math.round(n).toLocaleString("en-US");};
var set=function(id,t){var e=document.getElementById(id);if(e)e.textContent=t;};
fetch("losses/data/manpower.json",{cache:"no-cache"}).then(function(r){return r.json();}).then(function(D){
  var P=D.points||[];
  var last=function(f){return P.filter(f).sort(function(a,b){return a.date<b.date?-1:1;}).pop();};
  var mz=last(function(d){return d.tier==="floor"&&d.side==="RU";});
  var ul=last(function(d){return d.tier==="floor"&&d.side==="UA";});
  if(mz)set("a-mz",fmt(mz.value)); if(ul)set("a-ul",fmt(ul.value));
  if(D.genstaff&&D.genstaff.latest)set("a-gs",fmt(D.genstaff.latest.cum));
  var w=(D.mod&&D.mod.weekly||[]).filter(function(x){return x.value!=null;}).pop(); if(w)set("a-mod",fmt(w.value));
}).catch(function(e){console.error(e);});
fetch("drones/data/drones.json",{cache:"no-cache"}).then(function(r){return r.json();}).then(function(D){
  var P=D.points||[];var MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  var g=function(id){return P.filter(function(d){return d.id===id;})[0];};
  var v=function(d){return d?(d.open?"> ":"")+(d.approx?"\u2248 ":"")+Math.round(d.value).toLocaleString("en-US"):"\u2013";};
  set("d-ua24",v(g("ua-fpv-2024-smetanin")));set("d-ua25",v(g("ua-2025-fpv-shmyhal")));set("d-ru24",v(g("ru-all-2024-putin")));
  var lm=((D.launches&&D.launches.monthly)||[]).filter(function(m){return !m.partial;}).pop();
  if(lm){var e=document.getElementById("d-launch");if(e){e.textContent=Math.round(lm.value).toLocaleString("en-US");e.title=MON[+lm.month.slice(5)-1]+" "+lm.month.slice(0,4);}}
}).catch(function(e){console.error(e);});
fetch("avenues-orikhiv/data/avenues.json",{cache:"no-cache"}).then(function(r){return r.json();}).then(function(D){
  var av=D.avenues||[];var ns=av.filter(function(a){return a.axis==="ns";});
  var best=function(k){return ns.slice().sort(function(a,b){return a.summary[k]-b.summary[k];})[0];};
  set("v-n",String(av.length));var b1=best("de_n2s"),b2=best("de_s2n");
  if(b1)set("v-n2s",b1.id+" \u00b7 "+b1.summary.de_n2s);if(b2)set("v-s2n",b2.id+" \u00b7 "+b2.summary.de_s2n);
  var a2=av.filter(function(a){return a.id==="A2";})[0];if(a2)set("v-bed",Math.round((1-a2.summary.open_share)*100)+"%");
}).catch(function(e){console.error(e);});
fetch("air-launches/data.json",{cache:"no-cache"}).then(function(r){return r.json();}).then(function(D){
  var d=D.daily||[],u=null,r=null;for(var i=d.length-1;i>=0;i--){if(!u&&d[i].ua)u=d[i].ua;if(!r&&d[i].ru)r=d[i].ru;if(u&&r)break;}
  if(u&&u.drones_launched!=null)set("l-ua",fmt(u.drones_launched+(u.missiles_launched_known_min||0))+(u.partial_missiles?"+":""));
  if(r)set("l-ru",fmt(r.uav_claimed));var S=D.summary||{};
  if(S.ua_avg7_drones!=null)set("l-avg",(Math.round((S.ua_avg7_drones+(S.ua_avg7_missiles_known||0))*10)/10).toLocaleString("en-US"));
  if(S.ua_total_drones!=null)set("l-tot",fmt(S.ua_total_drones));
}).catch(function(e){console.error(e);});
fetch("front-timelapse/data/changes.json",{cache:"no-cache"}).then(function(r){return r.json();}).then(function(D){
  var S=D.snapshots||[];var MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  set("t-n",String(S.length));
  if(S.length){var d=S[S.length-1].date;set("t-latest",MON[+d.slice(5,7)-1]+" "+(+d.slice(8))+", "+d.slice(0,4));}
  var c=(D.changes||{})[D.default_start+"_"+D.default_end];
  if(c){set("t-ru",c.totals_km2.ru_gain.toFixed(2));set("t-ua",c.totals_km2.ua_gain.toFixed(2));}
}).catch(function(e){console.error(e);});
})();
