(function(){"use strict";
var D=window.FOGDATA,S=D.stats,MN=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"],H=S.hours;
var st={m:0,h:1,cov:"fog"};
var q=new URLSearchParams(location.search);if(q.has("m"))st.m=+q.get("m");if(q.has("h"))st.h=+q.get("h");if(q.has("cov"))st.cov=q.get("cov");
["wind","night","bands","cov","mil","sett"].forEach(function(k){if(q.has("l_"+k)){var e=document.getElementById("t-"+k);if(e)e.checked=q.get("l_"+k)==="1";}});
document.getElementById("mon").value=st.m;document.getElementById("hr").value=st.h;
document.querySelector('input[name=cov][value='+st.cov+']').checked=true;
var off=function(m){return (m>=3&&m<=9)?3:2;};
var p2=function(n){return (n<10?"0":"")+n;};
var B=D.bounds,bb=L.latLngBounds([B.south,B.west],[B.north,B.east]);
var narrow=window.matchMedia("(max-width:760px)").matches;
var map=L.map("map",{zoomSnap:.25,scrollWheelZoom:!narrow,attributionControl:true});
map.fitBounds(narrow?bb:L.latLngBounds([B.south,B.west],[47.9,B.east]),{padding:[6,6]});
L.imageOverlay("img/basemap_terrain.jpg",bb,{attribution:"© OpenStreetMap contributors (ODbL) · Copernicus DEM GLO-30 · NOAA ISD · NASA POWER"}).addTo(map);
var covL=L.imageOverlay("img/fog_terrain_tendency.png",bb,{opacity:.5}).addTo(map);
var nightL=L.rectangle(bb.pad(2),{stroke:false,fillColor:"#1f2a52",fillOpacity:0,interactive:false}).addTo(map);
var res=L.geoJSON(D.res,{interactive:false,style:{color:"#4a90c2",weight:.6,fillColor:"#4a90c2",fillOpacity:.08}});
var bands=L.geoJSON(D.bands,{interactive:false,style:function(f){var p=f.properties,ru=p.side.indexOf("RU")===0;return {color:ru?"#a63d32":"#2a64a8",weight:.6,fillColor:ru?"#a63d32":"#2a64a8",fillOpacity:p.lo_km===0?.14:p.lo_km===10?.07:.03,dashArray:"3 3"};}});
var AVC={A1:"#d7263d",A2:"#1b998b",A3:"#2e86ab",A4:"#f46036",A5:"#7b2cbf",A6:"#222"};
var segs=L.geoJSON(D.segs,{interactive:false,style:function(f){return {color:AVC[f.properties.id]||"#333",weight:3,opacity:.9};}});
var front=L.geoJSON(D.front,{interactive:false,style:{color:"#a63d32",weight:3.2,dashArray:"8 4"}});
var mil=L.layerGroup([res,segs,front]);
var sc={"RU-held":"#a63d32","UA-held":"#2a64a8"};
var settLbl=[];
var sett=L.geoJSON(D.sett,{pointToLayer:function(f,ll){var m=L.circleMarker(ll,{radius:3.5,color:"#fff",weight:1,fillColor:sc[f.properties.status]||"#777",fillOpacity:1});
  var NM=f.properties.name;
  if(["Orikhiv","Stepnohirsk","Robotyne","Kamianske","Mala Tokmachka","Prymorske","Vasylivka","Mahdalynivka"].indexOf(NM)>=0){
   var MDIR={Prymorske:["left",[-4,0]],Stepnohirsk:["right",[4,0]],Kamianske:["bottom",[0,6]],Mahdalynivka:["top",[0,-6]],Orikhiv:["top",[0,-6]],"Mala Tokmachka":["left",[-4,0]],Robotyne:["left",[-4,0]]};
   var md=narrow&&MDIR[NM]?MDIR[NM]:["right",[4,0]];
   m.bindTooltip(NM,{permanent:true,direction:md[0],className:"stLbl",offset:md[1]});settLbl.push({m:m,name:NM});}
  else m.bindTooltip(f.properties.name);return m;}});
// station marker
var stn=L.circleMarker([47.867,35.316],{radius:7,color:"#1b2433",weight:2,fillColor:"#fff",fillOpacity:1}).addTo(map)
 .bindTooltip("Zaporizhzhia airport (UKDE)<br>the only fog/cloud station",{permanent:true,direction:"right",offset:[8,0]});
// wind cells
var windG=L.layerGroup().addTo(map),cells=S.power_cells.map(function(c){
  var r=L.rectangle(c.bounds,{color:"#7a1f00",weight:1,dashArray:"4 3",fillColor:"#d9480f",fillOpacity:0,interactive:false});
  var cb=L.latLngBounds(c.bounds),vb=cb.intersects(bb)&&c.name!=="Airport cell"?L.latLngBounds([Math.max(cb.getSouth(),B.south),Math.max(cb.getWest(),B.west)],[Math.min(cb.getNorth(),B.north),Math.min(cb.getEast(),B.east)]):cb;
  var at=c.name==="Airport cell"?[47.82,35.62]:c.name==="East cell"?[47.6,35.93]:[47.62,vb.getCenter().lng];
  var wdir=c.name==="East cell"?"left":"center";
  if(narrow){if(c.name==="Airport cell"){at=[47.775,35.8];wdir="center";}else if(c.name==="Centre cell"){at=[47.4,35.62];wdir="center";}else if(c.name==="East cell"){at=[47.395,35.9];wdir="center";}else if(c.name==="West cell"){at=[47.69,35.2];wdir="center";}}
  var t=L.tooltip({permanent:true,direction:wdir,className:"cellLbl"}).setLatLng(at);
  windG.addLayer(r);windG.addLayer(t);return {c:c,r:r,t:t};});
// legend
var lg=L.control({position:"bottomleft"});lg.onAdd=function(){var d=L.DomUtil.create("div","lg");d.id="lg";return d;};lg.addTo(map);
function setLayers(){
  var g=function(id){return document.getElementById(id).checked;};
  [[g("t-mil"),mil],[g("t-bands"),bands],[g("t-sett"),sett],[g("t-wind"),windG],[g("t-cov"),covL]].forEach(function(a){if(a[0])map.addLayer(a[1]);else map.removeLayer(a[1]);});
  if(g("t-bands"))bands.bringToBack();
}
function update(){
  var m=st.m,i=st.h,hu=H[i],lt=(hu+off(m))%24;
  var fog=S.fog[m][i],cig=S.cig[m][i],alt=S.sun_alt[m][hu];
  var c=S.power_cells[1],w=c.share[m][hu];
  document.getElementById("tread").innerHTML=MN[m]+" · "+p2(hu)+":00 UTC <small>= "+p2(lt)+":00 Kyiv time (UTC+"+off(m)+")</small>";
  var v=st.cov==="fog"?fog:cig,sc=st.cov==="fog"?20:45;
  covL.setOpacity(Math.min(1,v/sc)*.95);
  var dark=alt<-6?.42:alt<0?.22:0;nightL.setStyle({fillOpacity:document.getElementById("t-night").checked?dark:0});
  cells.forEach(function(o){var s=o.c.share[m][hu];o.r.setStyle({fillOpacity:Math.min(.4,s/35*.4)});o.t.setContent(o.c.name.replace(" cell","")+" "+s.toFixed(0)+"%");});
  var light=alt<-6?"Dark (sun "+alt.toFixed(0)+"°)":alt<0?"Twilight (sun "+alt.toFixed(0)+"°)":"Daylight (sun "+alt.toFixed(0)+"°)";
  document.getElementById("read").innerHTML=
   "<span>Fog, vis &lt;1 km</span><b>"+fog.toFixed(1)+"% of reports</b>"+
   "<span>Low ceiling &lt;300 m</span><b>"+cig.toFixed(1)+"% of reports</b>"+
   "<span>Light</span><b>"+light+" · night "+S.night_h[m]+" h</b>"+
   "<span>Wind ≥ 8 m/s</span><b>"+w.toFixed(1)+"% of hours (centre cell)</b>"+
   "<span>Mean wind, month</span><b>"+c.mean[m].toFixed(1)+" m/s</b>"+
   "<span>Reports used</span><b>"+S.nrep[m][i]+" (airport, this month and hour)</b>";
  document.getElementById("lg").innerHTML="<b>"+MN[m]+" "+p2(hu)+" UTC</b><br>"+
   "<span style='display:inline-block;width:12px;height:12px;background:#e9eef5;border:1px solid #9aa'></span> "+(st.cov==="fog"?"Fog":"Low ceiling")+" at airport: <b>"+v.toFixed(1)+"%</b><br><i>pale shading = low ground where fog tends to pool (terrain tendency, not measured); stronger shading = more frequent at the airport</i><br>"+
   "<span style='display:inline-block;width:12px;height:12px;background:#d9480f88;border:1px dashed #7a1f00'></span> Wind ≥ 8 m/s share by model cell (NASA POWER). 8 m/s is a comparison line, not a drone cutoff.<br>"+
   (dark?"<span style='display:inline-block;width:12px;height:12px;background:#1f2a52'></span> "+(dark>.3?"Dark":"Twilight")+" at this hour":"Daylight at this hour");
  hChart();mChart();
}
function svgEl(t,a,p){var e=document.createElementNS("http://www.w3.org/2000/svg",t);for(var k in a)e.setAttribute(k,a[k]);if(p)p.appendChild(e);return e;}
function txt(p,x,y,s,a){var t=svgEl("text",Object.assign({x:x,y:y},a||{}),p);t.textContent=s;return t;}
function hChart(){
  var s=document.getElementById("hchart");s.innerHTML="";var m=st.m,X0=30,X1=342,Y0=140,Y1=12,ym=50;
  var x=function(h){return X0+(X1-X0)*h/24;},y=function(v){return Y0-(Y0-Y1)*Math.min(v,ym)/ym;};
  for(var h=0;h<24;h++){var a=S.sun_alt[m][h];if(a<0)svgEl("rect",{x:x(h-.5<0?0:h-.5),y:Y1,width:x(1)-x(0),height:Y0-Y1,fill:"#1f2a52",opacity:a<-6?.18:.08},s);}
  [0,10,20,30,40,50].forEach(function(v){svgEl("line",{x1:X0,x2:X1,y1:y(v),y2:y(v),stroke:"#e3e7ee"},s);txt(s,X0-4,y(v)+3,v+"%",{"text-anchor":"end"});});
  H.forEach(function(hu,i){var bw=6;svgEl("rect",{x:x(hu)-bw-1,y:y(S.cig[m][i]),width:bw,height:Y0-y(S.cig[m][i]),fill:"#b8c4d3"},s);svgEl("rect",{x:x(hu)+1,y:y(S.fog[m][i]),width:bw,height:Y0-y(S.fog[m][i]),fill:"#5f7590"},s);
    txt(s,x(hu),Y0+12,p2(hu),{"text-anchor":"middle"});});
  var d="";for(h=0;h<24;h++)d+=(h?"L":"M")+x(h).toFixed(1)+","+y(S.power_cells[1].share[m][h]).toFixed(1);svgEl("path",{d:d,fill:"none",stroke:"#d9480f","stroke-width":2},s);
  var hu=H[st.h];svgEl("line",{x1:x(hu),x2:x(hu),y1:Y1-4,y2:Y0,stroke:"#c9a227","stroke-width":2,"stroke-dasharray":"3 2"},s);
  txt(s,(X0+X1)/2,Y0+25,"hour UTC (Kyiv = +"+off(m)+")",{"text-anchor":"middle"});
  var L2=[["#b8c4d3","low ceiling"],["#5f7590","fog"],["#d9480f","wind ≥8 m/s"]];L2.forEach(function(l,j){svgEl("rect",{x:X0+6+j*92,y:2,width:9,height:8,fill:l[0]},s);txt(s,X0+18+j*92,10,l[1]);});
}
function mChart(){
  var s=document.getElementById("mchart");s.innerHTML="";var X0=30,X1=336,Y0=145,Y1=16,ym=40;
  var bwid=(X1-X0)/12,x=function(i){return X0+bwid*(i+.5);},y=function(v){return Y0-(Y0-Y1)*v/ym;},yn=function(h){return Y0-(Y0-Y1)*(h-6)/12;};
  svgEl("rect",{x:X0+bwid*st.m,y:Y1-6,width:bwid,height:Y0-Y1+6,fill:"#c9a22733"},s);
  [0,10,20,30,40].forEach(function(v){svgEl("line",{x1:X0,x2:X1,y1:y(v),y2:y(v),stroke:"#e3e7ee"},s);txt(s,X0-4,y(v)+3,v+"%",{"text-anchor":"end"});});
  [6,10,14,18].forEach(function(h){txt(s,X1+4,yn(h)+3,h+"h",{fill:"#1f2a52"});});
  for(var i=0;i<12;i++){svgEl("rect",{x:x(i)-9,y:y(S.cig_month[i]),width:8,height:Y0-y(S.cig_month[i]),fill:"#b8c4d3"},s);svgEl("rect",{x:x(i)+1,y:y(S.fog_month[i]),width:8,height:Y0-y(S.fog_month[i]),fill:"#5f7590"},s);txt(s,x(i),Y0+12,MN[i][0],{"text-anchor":"middle"});}
  var dn="",dw="";for(i=0;i<12;i++){dn+=(i?"L":"M")+x(i).toFixed(1)+","+yn(S.night_h[i]).toFixed(1);dw+=(i?"L":"M")+x(i).toFixed(1)+","+y(S.power_cells[1].share_m[i]).toFixed(1);}
  svgEl("path",{d:dn,fill:"none",stroke:"#1f2a52","stroke-width":2},s);svgEl("path",{d:dw,fill:"none",stroke:"#d9480f","stroke-width":2},s);
  [["#b8c4d3","low ceiling"],["#5f7590","fog"],["#1f2a52","night h"],["#d9480f","wind ≥8"]].forEach(function(l,j){svgEl("rect",{x:X0+4+j*76,y:2,width:9,height:8,fill:l[0]},s);txt(s,X0+16+j*76,10,l[1]);});
}
document.getElementById("mon").addEventListener("input",function(e){st.m=+e.target.value;if(e.isTrusted)stopPlay();update();});
document.getElementById("hr").addEventListener("input",function(e){st.h=+e.target.value;if(e.isTrusted)stopPlay();update();});
["pointerdown","keydown"].forEach(function(ev){["mon","hr"].forEach(function(id){document.getElementById(id).addEventListener(ev,function(){stopPlay();});});});
document.querySelectorAll("input[name=cov]").forEach(function(r){r.addEventListener("change",function(e){st.cov=e.target.value;update();});});
document.querySelectorAll(".tg input[type=checkbox]").forEach(function(c){c.addEventListener("change",function(){setLayers();update();});});
// Playback: "all" steps through the 3-hourly slots and moves to the next month after 21 UTC;
// "mon" cycles months at the chosen hour; "hr" cycles hours within the chosen month.
var playMode=null,playTimer=null,STEP_MS=900;
function syncPlayUI(){
  var ab=document.getElementById("autoplay"),on=!!playMode;
  ab.textContent=on?"\u275a\u275a Pause":"\u25b6 Play (auto)";
  ab.setAttribute("aria-pressed",on?"true":"false");
  ab.classList.toggle("on",on);
  document.querySelectorAll("button.play").forEach(function(b){var k=b.dataset.k;b.textContent=(playMode===k)?"\u275a\u275a":"\u25b6";b.setAttribute("aria-pressed",playMode===k?"true":"false");});
}
function stopPlay(){if(playTimer){clearInterval(playTimer);playTimer=null;}playMode=null;syncPlayUI();}
function stepPlay(){
  if(playMode==="all"){if(st.h>=7){st.h=0;st.m=(st.m+1)%12;}else st.h=st.h+1;}
  else if(playMode==="mon"){st.m=(st.m+1)%12;}
  else if(playMode==="hr"){st.h=(st.h+1)%8;}
  document.getElementById("mon").value=st.m;document.getElementById("hr").value=st.h;update();
}
function startPlay(mode){if(playTimer)clearInterval(playTimer);playMode=mode;syncPlayUI();playTimer=setInterval(stepPlay,STEP_MS);}
document.querySelectorAll("button.play").forEach(function(b){b.addEventListener("click",function(){var k=b.dataset.k;if(playMode===k)stopPlay();else startPlay(k);});});
document.getElementById("autoplay").addEventListener("click",function(){if(playMode)stopPlay();else startPlay("all");});
// Narrow screens: hide lower-priority permanent labels that would overlap, so no labels collide.
var LPRI={"Orikhiv":1,"Prymorske":2,"Kamianske":3,"Mala Tokmachka":4,"Robotyne":5,"Stepnohirsk":6,"Mahdalynivka":7};
function declutter(){
  if(!narrow)return;
  var items=settLbl.map(function(o){return {el:o.m.getTooltip()&&o.m.getTooltip().getElement(),p:LPRI[o.name]||9};}).filter(function(o){return o.el;});
  var st_=stn.getTooltip()&&stn.getTooltip().getElement();if(st_)items.push({el:st_,p:0});
  cells.forEach(function(o){var e=o.t.getElement();if(e)items.push({el:e,p:0});});
  items.forEach(function(o){o.el.style.visibility="";});
  items.sort(function(a,b){return a.p-b.p;});
  var kept=[];
  items.forEach(function(o){
    if(getComputedStyle(o.el).display==="none")return;
    var r=o.el.getBoundingClientRect(),hit=false;
    for(var k=0;k<kept.length;k++){var q=kept[k];if(r.left<q.right+2&&q.left<r.right+2&&r.top<q.bottom+2&&q.top<r.bottom+2){hit=true;break;}}
    if(hit)o.el.style.visibility="hidden";else kept.push(r);});
}
map.on("zoomend moveend",declutter);
setLayers();update();declutter();
// Auto-play on load (default on); ?autoplay=0 turns the automatic start off.
syncPlayUI();
if(q.get("autoplay")!=="0")startPlay("all");
window.addEventListener("resize",function(){setTimeout(declutter,150);});
})();