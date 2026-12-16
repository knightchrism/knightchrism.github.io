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
})();
