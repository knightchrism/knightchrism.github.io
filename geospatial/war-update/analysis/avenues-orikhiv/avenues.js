/* Daily War Update - Avenues of approach: Orikhiv–Stepnohirsk. Leaflet 1.9.4 + Apache ECharts 5.6.0, both self-hosted. Data: data/*.json */
(function(){
"use strict";
var C={ru:"#a63d32",ua:"#2a64a8",gold:"#c9a227",ink:"#1b2433",mu:"#5b6678",line:"#e3e7ee"};
var AVC={A1:"#d7263d",A2:"#1b998b",A3:"#2e86ab",A4:"#f46036",A5:"#7b2cbf",A6:"#222222"};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
var pct=function(v){return v==null?"–":Math.round(v*100)+"%";};
var narrow=function(){return window.matchMedia("(max-width:640px)").matches;};
var charts={};
function mk(id){var el=document.getElementById(id);if(!el)return null;var c=echarts.init(el,null,{renderer:"canvas"});charts[id]=c;return c;}
window.addEventListener("resize",function(){Object.keys(charts).forEach(function(k){charts[k].resize();});});
function setText(id,t){var el=document.getElementById(id);if(el)el.textContent=t;}
function setHTML(id,t){var el=document.getElementById(id);if(el)el.innerHTML=t;}
function J(u){return fetch(u,{cache:"no-cache"}).then(function(r){if(!r.ok)throw new Error(u+" "+r.status);return r.json();});}
var DIR="n2s", A=null, MAP=null, SEGL=null, CUR="A4";
function col(v){return v<35?"#2f9e44":v<55?"#f2c12e":v<75?"#f08c00":"#d6336c";}
function fmtDate(d){if(!d)return "";var M=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];var p=d.split("-");return (p[2]?(+p[2])+" ":"")+(p[1]?M[+p[1]-1]+" ":"")+p[0];}

Promise.all([J("data/avenues.json"),J("data/sources.json"),J("data/weather.json"),J("data/s2_crops.json"),J("data/bands.geojson"),J("data/front.geojson"),J("data/crossings.geojson"),J("data/settlements.geojson"),J("data/segments.geojson"),J("data/reservoir_2021.geojson")])
.then(function(R){
  A=R[0]; var S=R[1], W=R[2], X=R[3], G={bands:R[4],front:R[5],cross:R[6],sett:R[7],segs:R[8],res:R[9]};
  var m=A.meta;
  setText("k-front","Front line as of "+fmtDate(m.front_line_as_of));
  setText("m-asof",fmtDate(m.front_line_as_of)); setText("m-ids",m.front_line_ids.join(", "));
  setText("formula",m.model.formula);
  var bl=function(b){return b.hi_km==null?"beyond "+b.lo_km+" km":b.lo_km+"–"+b.hi_km+" km";};
  setText("bandw",m.model.bands.map(function(b){return bl(b)+": "+b.weight;}).join("; "));
  setText("bandtxt",m.model.bands.map(function(b){return bl(b)+" × "+b.weight;}).join(", "));
  setText("obsn",m.model.observer.n_per_side[0]+" found on the Ukrainian-held side, "+m.model.observer.n_per_side[1]+" on the Russian-held side");
  var sens=m.model.sensitivity, sk=Object.keys(sens);
  setText("sens","Scores N→S / S→N under each weighting: "+sk.map(function(k){return k+": "+Object.keys(sens[k]).map(function(id){return id+" "+sens[k][id].n2s+"/"+sens[k][id].s2n;}).join(", ");}).join(" · ")+".");
  var ns=A.avenues.filter(function(a){return a.axis==="ns";});
  var best=function(k){return ns.slice().sort(function(a,b){return a.summary[k]-b.summary[k];})[0];};
  var b1=best("de_n2s"), b2=best("de_s2n");
  setText("k-n2s",b1.id+" · "+b1.summary.de_n2s); setText("k-n2s-d",b1.short);
  setText("k-s2n",b2.id+" · "+b2.summary.de_s2n); setText("k-s2n-d",b2.short);
  var a2=A.avenues.filter(function(a){return a.id==="A2";})[0]; if(a2)setText("k-bed",pct(1-a2.summary.open_share));
  // avenue meta lines
  A.avenues.forEach(function(a){
    var el=document.querySelector('.avmeta[data-id="'+a.id+'"]'); if(!el)return; var s=a.summary;
    var roads=Object.keys(a.roads||{}).filter(function(k){return a.roads[k]&&a.roads[k]>=1;}).join(", ");
    el.innerHTML="<b>"+s.length_km+" km</b>"+(roads?" on "+esc(roads):a.mode==="free"?" cross-country":"")+" · open ground "+pct(s.open_share)+" · seen from S "+pct(s.seen_from_south)+", from N "+pct(s.seen_from_north)+" · "+s.crossings+" crossings · elevation "+s.z_min+"–"+s.z_max+" m · <b>index N→S "+s.de_n2s+", S→N "+s.de_s2n+"</b>"+(a.axis==="ew"?" (lateral)":"");
  });
  // table
  setHTML("av-rows",A.avenues.map(function(a){var s=a.summary;return "<tr><th><span class=\"avdot\" style=\"background:"+AVC[a.id]+"\"></span>"+a.id+" "+esc(a.short)+"</th><td>"+s.length_km+" km</td><td>"+pct(s.open_share)+"</td><td>"+pct(s.seen_from_south)+"</td><td>"+pct(s.seen_from_north)+"</td><td>"+s.crossings+"</td><td>"+pct(s.low_ground_share)+"</td><td>"+s.z_min+"–"+s.z_max+" m</td><td><b>"+s.de_n2s+"</b>"+(a.id==="A2"?"<br><small id=\"a2-n2s\"></small>":"")+"</td><td><b>"+s.de_s2n+"</b>"+(a.id==="A2"?"<br><small id=\"a2-s2n\"></small>":"")+"</td></tr>";}).join(""));
  a2Rescore();
  // sources
  setHTML("data-rows",S.data.map(function(d){return "<tr id=\"src-"+d.id+"\"><td>"+esc(d.claim)+"</td><td><a href=\""+esc(d.url)+"\" rel=\"noopener\" target=\"_blank\">"+esc(d.publisher)+"</a></td><td>"+esc(d.licence||"")+"</td></tr>";}).join(""));
  setHTML("src-rows",S.research.map(function(d){return "<tr id=\"src-"+d.id+"\"><td>"+d.id+"</td><td>"+esc(d.topic)+"</td><td>"+esc(d.claim)+"</td><td>"+esc(d.type)+"</td><td><a href=\""+esc(d.url)+"\" rel=\"noopener\" target=\"_blank\">"+esc(d.publisher)+"</a>"+(d.author?", "+esc(d.author):"")+(d.date?", "+fmtDate(d.date):"")+"</td><td class=\"q\">&ldquo;"+esc(d.quote)+"&rdquo;</td></tr>";}).join(""));
  buildMap(G,m); expChart(); buildPicker(); profChart(); wxChart(W); s2Grid(X);
}).catch(function(e){console.error(e);var el=document.getElementById("loaderr");if(el)el.hidden=false;});

function a2Rescore(){
  J("a2/data/a2.json").then(function(X){var r={};Object.keys(X.rescore).forEach(function(k){var v=X.rescore[k];r[k]=typeof v==="number"?v.toFixed(1):v;});
    setText("a2-n2s","on foot "+r.foot_n2s+" · vehicles "+r.veh_n2s); setText("a2-s2n","on foot "+r.foot_s2n+" · vehicles "+r.veh_s2n);
    setText("a2-rescore","Dismounted (infantry under thicket cover): "+r.foot_n2s+" north to south, "+r.foot_s2n+" south to north. Mounted (vehicles): "+r.veh_n2s+" and "+r.veh_s2n+". The single index above treats the bed as open water seen from both shores.");
  }).catch(function(e){console.error(e);});
}

function buildMap(G,m){
  var b=m.bounds, bb=L.latLngBounds([b.south,b.west],[b.north,b.east]);
  MAP=L.map("avmap",{zoomSnap:0.25,minZoom:9,maxZoom:14,maxBounds:bb.pad(0.15),attributionControl:true,scrollWheelZoom:!narrow()});
  MAP.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener" target="_blank">Leaflet</a>');
  MAP.fitBounds(bb);
  var base={terrain:L.imageOverlay("img/basemap_terrain.jpg",bb,{attribution:"© OpenStreetMap contributors (ODbL) · Copernicus DEM GLO-30"}),
            s2:L.imageOverlay("img/basemap_s2_2026-08.jpg",bb,{attribution:"Contains modified Copernicus Sentinel data 2026"})};
  base.terrain.addTo(MAP);
  var LY={};
  LY.seenS=L.imageOverlay("img/seen_from_south.png",bb,{opacity:.85});
  LY.seenN=L.imageOverlay("img/seen_from_north.png",bb,{opacity:.85});
  LY.lowhigh=L.imageOverlay("img/low_high_ground.png",bb,{opacity:.9});
  LY.bands=L.geoJSON(G.bands,{interactive:false,style:function(f){var p=f.properties,ru=p.side.indexOf("RU")===0;return {color:ru?C.ru:C.ua,weight:.6,fillColor:ru?C.ru:C.ua,fillOpacity:p.lo_km===0?.14:p.lo_km===10?.07:.03,dashArray:"3 3"};}});
  LY.res2021=L.geoJSON(G.res,{interactive:false,style:{color:"#2b6cb0",weight:1.4,fill:false,dashArray:"6 4"}});
  LY.front=L.geoJSON(G.front,{style:{color:"#111",weight:4,opacity:.9}}).bindTooltip("Front line (GeoKnight, "+m.front_line_as_of+")",{sticky:true});
  var frontTop=L.geoJSON(G.front,{interactive:false,style:{color:"#ffd400",weight:2,dashArray:"6 4"}});
  LY.front=L.layerGroup([LY.front,frontTop]);
  LY.cross=L.geoJSON(G.cross,{pointToLayer:function(f,ll){return L.circleMarker(ll,{radius:4,color:"#111",weight:1,fillColor:"#ffd400",fillOpacity:1});},
    onEachFeature:function(f,l){var p=f.properties;l.bindTooltip(esc(p.id)+" km "+p.km+": "+esc(p.kind)+(p.name?" ("+esc(p.name)+")":""));}});
  var sc={"UA-held":C.ua,"RU-held":C.ru,contested:"#e8a000",infiltrated:"#b5651d"};
  LY.sett=L.geoJSON(G.sett,{pointToLayer:function(f,ll){return L.circleMarker(ll,{radius:3.5,color:"#fff",weight:1,fillColor:sc[f.properties.status]||"#777",fillOpacity:1});},
    onEachFeature:function(f,l){var p=f.properties;l.bindTooltip(esc(p.name)+": "+esc(p.status)+" (confidence "+esc(p.confidence)+(p.date?", "+esc(p.date):"")+")");}});
  SEGL=L.geoJSON(G.segs,{style:segStyle,onEachFeature:function(f,l){l.on("click",function(e){var p=f.properties;
      L.popup().setLatLng(e.latlng).setContent("<b>"+esc(p.id)+" · km "+p.km0+"–"+(Math.round(p.km1*10)/10)+"</b><br>Index N→S <b>"+p.de_n2s+"</b> · S→N <b>"+p.de_s2n+"</b><br>Open ground "+pct(p.open)+"<br>Seen from S "+pct(p.seen_from_south)+", from N "+pct(p.seen_from_north)+"<br>Crossing in segment: "+(p.crossing?"yes":"no")+"<br>"+p.dfront_km+" km from the line ("+esc(p.side)+" side) · band weight "+p.band_w+"<br><span class=\"small\">Analytical model, not a measurement</span>").openOn(MAP);});}});
  var halo=L.geoJSON({type:"FeatureCollection",features:A.avenues.map(function(a){return {type:"Feature",geometry:a.geometry,properties:{id:a.id}};})},{interactive:false,style:function(f){return {color:"#fff",weight:9,opacity:.9};}});
  var lab=L.layerGroup(A.avenues.map(function(a){var c=a.geometry.coordinates,i=Math.floor(c.length*(a.id==="A6"?.5:.2));return L.marker([c[i][1],c[i][0]],{interactive:false,icon:L.divIcon({className:"avlab",html:"<span style=\"background:"+AVC[a.id]+"\">"+a.id+"</span>",iconSize:[30,20]})});}));
  ["bands","res2021","front"].forEach(function(k){LY[k].addTo(MAP);});
  halo.addTo(MAP); SEGL.addTo(MAP); LY.cross.addTo(MAP); LY.sett.addTo(MAP); lab.addTo(MAP);
  L.control.scale({imperial:false}).addTo(MAP);
  document.querySelectorAll("#avlayers input").forEach(function(cb){cb.addEventListener("change",function(){var l=LY[cb.getAttribute("data-l")];if(!l)return;if(cb.checked){l.addTo(MAP);if(cb.getAttribute("data-l")!=="front"){SEGL.bringToFront();}}else MAP.removeLayer(l);});});
  document.querySelectorAll("[data-base]").forEach(function(btn){btn.addEventListener("click",function(){var k=btn.getAttribute("data-base");Object.keys(base).forEach(function(n){MAP.removeLayer(base[n]);});base[k].addTo(MAP);base[k].bringToBack();document.querySelectorAll("[data-base]").forEach(function(o){o.classList.toggle("on",o===btn);});});});
  document.querySelectorAll("[data-dir]").forEach(function(btn){btn.addEventListener("click",function(){DIR=btn.getAttribute("data-dir");document.querySelectorAll("[data-dir]").forEach(function(o){o.classList.toggle("on",o===btn);});SEGL.setStyle(segStyle);profChart();});});
}
function segStyle(f){var v=f.properties[DIR==="n2s"?"de_n2s":"de_s2n"];return {color:col(v),weight:5,opacity:1,lineCap:"round"};}

function expChart(){
  var c=mk("c-exp"); if(!c)return; var av=A.avenues;
  c.setOption({animation:false,grid:{left:narrow()?40:220,right:30,top:narrow()?60:30,bottom:30},legend:{top:0,orient:narrow()?"vertical":"horizontal",data:["North → South (serves Ukraine)","South → North (serves Russia)"]},
    tooltip:{trigger:"axis",axisPointer:{type:"shadow"}},
    xAxis:{type:"value",min:0,max:100,name:"index",nameLocation:"end"},
    yAxis:{type:"category",inverse:true,data:av.map(function(a){return a.id+" "+(narrow()?"":a.short);}),axisLabel:{fontSize:11}},
    series:[{name:"North → South (serves Ukraine)",type:"bar",data:av.map(function(a){return a.summary.de_n2s;}),itemStyle:{color:C.ua},label:{show:true,position:"right",fontSize:10}},
            {name:"South → North (serves Russia)",type:"bar",data:av.map(function(a){return a.summary.de_s2n;}),itemStyle:{color:C.ru},label:{show:true,position:"right",fontSize:10}}]});
}
function buildPicker(){
  var el=document.getElementById("avpick"); if(!el)return;
  el.innerHTML=A.avenues.map(function(a){return "<button type=\"button\" data-av=\""+a.id+"\""+(a.id===CUR?" class=\"on\"":"")+">"+a.id+"</button>";}).join("");
  el.querySelectorAll("button").forEach(function(b){b.addEventListener("click",function(){CUR=b.getAttribute("data-av");el.querySelectorAll("button").forEach(function(o){o.classList.toggle("on",o===b);});profChart();});});
}
function profChart(){
  var c=charts["c-prof"]||mk("c-prof"); if(!c)return;
  var a=A.avenues.filter(function(x){return x.id===CUR;})[0]; var key=DIR==="n2s"?"de_n2s":"de_s2n";
  var segs=a.segments; var cross=segs.map(function(s){return s.side;});
  var mk1=null; for(var i=1;i<segs.length;i++){if(segs[i].side!==segs[i-1].side){mk1=segs[i].km0;break;}}
  c.setOption({animation:false,title:{show:!narrow(),text:a.id+" "+a.name,textStyle:{fontSize:12,fontWeight:600},left:0,top:0},
    grid:{left:45,right:45,top:narrow()?80:50,bottom:40},tooltip:{trigger:"axis"},legend:{top:narrow()?0:22,data:["Elevation (m)","Exposure index ("+(DIR==="n2s"?"N→S":"S→N")+")","Cover"]},
    xAxis:{type:"value",min:0,max:Math.ceil(a.summary.length_km),name:"km",nameLocation:"end"},
    yAxis:[{type:"value",name:"m",min:0},{type:"value",name:"index",min:0,max:100,splitLine:{show:false}}],
    series:[{name:"Elevation (m)",type:"line",showSymbol:false,data:a.profile.map(function(p){return [p.km,p.z];}),lineStyle:{color:"#6b5b3e"},areaStyle:{color:"rgba(160,130,90,.18)"},
             markArea:mk1==null?undefined:{silent:true,itemStyle:{color:"rgba(255,212,0,.25)"},data:[[{xAxis:mk1-0.5},{xAxis:mk1+0.5}]]}},
            {name:"Cover",type:"scatter",symbolSize:4,data:a.profile.filter(function(p){return p.cov;}).map(function(p){return [p.km,p.z];}),itemStyle:{color:"#2f7d32"}},
            {name:"Exposure index ("+(DIR==="n2s"?"N→S":"S→N")+")",type:"bar",yAxisIndex:1,barWidth:"60%",data:segs.map(function(s){return {value:[s.km0+0.5,s[key]],itemStyle:{color:col(s[key])}};})}]},true);
}
function wxChart(W){
  var c=mk("c-wx"); if(!c)return; var M=W.months;
  c.setOption({animation:false,grid:{left:45,right:45,top:narrow()?110:50,bottom:30},tooltip:{trigger:"axis"},legend:{top:0},
    xAxis:{type:"category",data:M.map(function(m){return m.name;})},
    yAxis:[{type:"value",name:"%",min:0,max:100},{type:"value",name:"hours",min:0,max:24,splitLine:{show:false}}],
    series:[{name:"Low ceiling < 300 m (% of reports)",type:"bar",data:M.map(function(m){return m.low_ceiling_pct;}),itemStyle:{color:"#8a99ad"}},
            {name:"Fog, visibility < 1 km (% of reports)",type:"bar",data:M.map(function(m){return m.fog_pct;}),itemStyle:{color:"#4b5d78"}},
            {name:"Cloud amount (%)",type:"line",data:M.map(function(m){return m.cloud_pct;}),lineStyle:{type:"dashed",color:"#9c7a2b"},itemStyle:{color:"#9c7a2b"}},
            {name:"Night, civil dusk to dawn (h)",type:"line",yAxisIndex:1,data:M.map(function(m){return m.night_h;}),lineStyle:{width:3,color:"#0b1f3a"},itemStyle:{color:"#0b1f3a"}}]});
  setText("wx-note","Station: "+W.station.name+", WMO "+W.station.wmo+", "+W.station.years[0]+"–"+W.station.years[W.station.years.length-1]+". "+W.station.note+" Cloud amount: NASA POWER, "+(W.power.period||"")+".");
}
function s2Grid(X){
  var el=document.getElementById("s2grid"); if(!el)return;
  el.innerHTML=Object.keys(X.crops).map(function(k){var cp=X.crops[k];return "<figure class=\"s2row\"><figcaption><b>"+esc(cp.label)+"</b> ("+cp.bbox[0]+"–"+cp.bbox[2]+"°E, "+cp.bbox[1]+"–"+cp.bbox[3]+"°N)</figcaption><div class=\"s2imgs\">"+
    X.dates.map(function(d){var f="img/s2_"+k+"_"+d.date.slice(0,4)+".jpg";return "<a href=\""+f+"\"><img src=\""+f+"\" loading=\"lazy\" alt=\"Sentinel-2 true colour, "+esc(cp.label)+", "+esc(d.label)+"\"></a>";}).join("")+"</div></figure>";}).join("");
}
})();
