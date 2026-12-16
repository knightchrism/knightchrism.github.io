/* Daily War Update - A2 deep dive: the former Kakhovka reservoir bed. Leaflet 1.9.4 + Apache ECharts 5.6.0, both self-hosted. Data: data/a2.json */
(function(){
"use strict";
var C={ru:"#a63d32",ua:"#2a64a8",gold:"#c9a227",ink:"#1b2433",mu:"#5b6678",line:"#e3e7ee"};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
var narrow=function(){return window.matchMedia("(max-width:640px)").matches;};
var M=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
function fmtDate(d){if(!d)return "";var p=d.split("-");return (p[2]?(+p[2])+" ":"")+(p[1]?M[+p[1]-1]+" ":"")+p[0];}
function ym(m){var p=m.split("-");return M[+p[1]-1]+" "+p[0];}
function setText(id,t){var el=document.getElementById(id);if(el)el.textContent=t;}
function setHTML(id,t){var el=document.getElementById(id);if(el)el.innerHTML=t;}
function J(u){return fetch(u,{cache:"no-cache"}).then(function(r){if(!r.ok)throw new Error(u+" "+r.status);return r.json();});}
var charts={};function mk(id){var el=document.getElementById(id);if(!el)return null;var c=echarts.init(el,null,{renderer:"canvas"});charts[id]=c;return c;}
window.addEventListener("resize",function(){Object.keys(charts).forEach(function(k){charts[k].resize();});});
var TIER={official_ua:["Ukrainian official","t1"],independent_osint:["Independent OSINT / social","t3"],media:["Media report","t2"],claim_isw:["ISW assessment (claim)","t4"]};
var CONF={"verified-opened":"Source opened; quote checked in the source text"};
var D,MAP,DIR="s2n";

Promise.all([J("data/a2.json"),J("data/bed.geojson"),J("data/rings.geojson")]).then(function(R){
  D=R[0];
  var v=D.vegetation.series, first=v[0], aug=v.filter(function(r){return r.key==="2026-08";})[0];
  setText("k-veg",Math.round(aug.dense_share*100)+"%");
  setText("k-veg-d",Math.round(aug.classes.dense)+" of "+Math.round(D.vegetation.bed_km2)+" km² dense green cover in Aug 2026, up from "+first.classes.dense.toFixed(1)+" km² in Jun 2023");
  var dr=D.water.months.filter(function(r){return r.cls==="drier";}).length;
  setText("k-pass",dr+" of "+D.water.months.length); 
  var ow=D.overwatch;
  setText("k-ow",ow.foot.none+"%");
  setText("k-ow-d","of the bed is out of ground line of sight from both banks for a person under the modelled canopy; for a vehicle it is "+ow.vehicle.none+"%");
  var rs=D.rescore;
  var f1=function(x){return Number(x).toFixed(1);};
  setText("k-sc",f1(rs.foot_s2n)+" / "+f1(rs.veh_s2n));
  setText("k-sc-d","South to north: on foot / in vehicles (main-page index "+f1(rs.main_page.de_s2n)+"). North to south: "+f1(rs.foot_n2s)+" / "+f1(rs.veh_n2s)+" (main page "+f1(rs.main_page.de_n2s)+").");
  buildMap(R[1],R[2]); vegChart(); waterChart(); calendar(); scoreChart(); monthChart(); tables();
}).catch(function(e){console.error(e);var el=document.getElementById("loaderr");if(el)el.hidden=false;});


function iconSVG(type,conf,id){
  var fill={official:"#1b5e20",social:"#1565c0",news:"#ef6c00",analyst:"#6a1b9a"}[type]||"#555";
  var st={"c-high":'stroke="#ffffff" stroke-width="2.5"',"c-med":'stroke="#ffffff" stroke-width="2" stroke-dasharray="4 2"',"c-claim":'stroke="#ffeb3b" stroke-width="2.5" stroke-dasharray="2 2"'}[conf]||'stroke="#fff" stroke-width="2"';
  var glyph={
    official:'<path d="M15 6.5l6 2.2v4.6c0 4-2.6 7.3-6 8.7-3.4-1.4-6-4.7-6-8.7V8.7z" fill="#fff"/><rect x="13" y="11" width="4" height="3" rx="1" fill="'+fill+'"/>',
    social:'<path d="M8 9.5h14a1.5 1.5 0 0 1 1.5 1.5v6a1.5 1.5 0 0 1-1.5 1.5h-7l-4 3.2v-3.2H8A1.5 1.5 0 0 1 6.5 17v-6A1.5 1.5 0 0 1 8 9.5z" fill="#fff"/>',
    news:'<rect x="8" y="8.5" width="14" height="13" rx="1" fill="#fff"/><rect x="10" y="10.5" width="6" height="4" fill="'+fill+'"/><rect x="17.5" y="10.5" width="2.8" height="1.2" fill="'+fill+'"/><rect x="17.5" y="13" width="2.8" height="1.2" fill="'+fill+'"/><rect x="10" y="16.2" width="10.3" height="1.2" fill="'+fill+'"/><rect x="10" y="18.6" width="10.3" height="1.2" fill="'+fill+'"/>',
    analyst:'<path d="M15 6.5l8.5 8.5-8.5 8.5-8.5-8.5z" fill="#fff"/><text x="15" y="18.6" text-anchor="middle" font-size="10" font-weight="700" fill="'+fill+'">?</text>'}[type]||"";
  return '<svg class="rep-svg '+conf+'" viewBox="0 0 30 30" width="30" height="30" aria-hidden="true" focusable="false"><circle cx="15" cy="15" r="13" fill="'+fill+'" '+st+'/>'+glyph+"</svg>";
}
function popupHTML(it){
  return '<div class="repop"><b>'+esc(it.id)+" · "+esc(fmtDate(it.date))+'</b><br><span class="reptype t-'+esc(it.type)+'">'+esc(it.type_label)+"</span>"+
    "<p>"+esc(it.summary)+"</p>"+
    "<small><b>Placed at:</b> "+esc(it.anchor_name)+" · dashed ring ≈ "+it.ring_km+" km (approximate area, not an event location)</small><br>"+
    "<small><b>Confidence:</b> "+esc(it.conf_label)+"; source opened and quote checked</small><br>"+
    '<a href="'+esc(it.url)+'" rel="noopener" target="_blank">Original source: '+esc(it.publisher)+"</a>"+(it.alt_url?' · <a href="'+esc(it.alt_url)+'" rel="noopener" target="_blank">alt.</a>':"")+
    (it.basis==="a2_evidence"?' · <a href="#ev-'+esc(it.id)+'">table</a>':"")+"</div>";
}
function buildMap(bed,rings){
  var a=D.meta.aoi, bb=L.latLngBounds([a.S,a.W],[a.N,a.E]);
  MAP=L.map("a2map",{zoomSnap:0.25,minZoom:9,maxZoom:14,attributionControl:true,scrollWheelZoom:!narrow()});
  MAP.attributionControl.setPrefix('<a href="https://leafletjs.com" rel="noopener" target="_blank">Leaflet</a>');
  MAP.fitBounds(bb);
  var base={terrain:L.imageOverlay("img/base_terrain.jpg",bb,{attribution:"Copernicus DEM GLO-30"}),s2:L.imageOverlay("img/base_s2_2026-08.jpg",bb,{attribution:"Contains modified Copernicus Sentinel data 2026"})};
  base.s2.addTo(MAP);
  var LY={};
  LY.veg=L.imageOverlay("img/veg_2026-08.png",bb,{opacity:.85,attribution:"Contains modified Copernicus Sentinel data 2023–2026"});
  LY.wfreq=L.imageOverlay("img/water_freq.png",bb,{opacity:.9,attribution:"Sentinel-1 RTC via Microsoft Planetary Computer"});
  LY.s1apr=L.imageOverlay("img/s1_2026-04.png",bb,{opacity:.9});
  LY.s1aug=L.imageOverlay("img/s1_2026-08.png",bb,{opacity:.9});
  LY.ams=L.imageOverlay("img/ams_1950s.png",bb,{opacity:.85,attribution:"U.S. Army Map Service NL 36-3 (UT Austin PCL)"});
  LY.wnow=L.imageOverlay("img/water_2026-12.png",bb,{opacity:1});
  LY.owfoot=L.imageOverlay("img/overwatch_foot.png",bb,{opacity:.8});
  LY.owveh=L.imageOverlay("img/overwatch_veh.png",bb,{opacity:.8});
  LY.rings=L.geoJSON(rings,{style:function(f){var ua=f.properties.side.indexOf("UA")===0;return {color:ua?C.ua:C.ru,weight:f.properties.km===10?2:1.5,dashArray:f.properties.km===10?null:"6 5",fill:false};},
    onEachFeature:function(f,l){l.bindTooltip(f.properties.km+" km from the "+f.properties.side+" shore",{sticky:true});}});
  LY.bed=L.geoJSON(bed,{style:{color:"#0b3d91",weight:1.2,fill:false,dashArray:"3 3"}});
  LY.route=L.layerGroup([L.geoJSON(D.route,{style:{color:"#ffffff",weight:7,opacity:.9}}),L.geoJSON(D.route,{style:{color:"#1b998b",weight:4}})]);
  var cx=[];D.crossings.old.forEach(function(c){cx.push(L.circleMarker([c.lonlat[1],c.lonlat[0]],{radius:6,color:"#0d47a1",weight:2,fillColor:"#fff",fillOpacity:1}).bindPopup("<b>Pre-1956 channel (AMS sheet)</b><br>km "+c.km+" of A2 · "+(c.water_today?"open water today":"no open water on 1 Dec 2026")));});
  D.crossings.wet_stretches.forEach(function(c){cx.push(L.circleMarker([c.lonlat[1],c.lonlat[0]],{radius:6,color:"#e65100",weight:2,fillColor:"#ffcc80",fillOpacity:1}).bindPopup("<b>Often wet stretch</b><br>km "+c.km0+"–"+c.km1+" · water or wet in up to "+c.max_months+" of "+D.water.n_months+" months (Sentinel-1)"));});
  D.crossings.today.forEach(function(c){cx.push(L.circleMarker([c.lonlat[1],c.lonlat[0]],{radius:6,color:"#01579b",weight:2,fillColor:"#4fc3f7",fillOpacity:1}).bindPopup("<b>Open-water crossing</b><br>~"+c.width_m+" m wide"));});
  LY.cross=L.layerGroup(cx);
  LY.ev=L.layerGroup(D.evidence.places.map(function(p){return L.circleMarker([p.lonlat[1],p.lonlat[0]],{radius:7,color:"#111",weight:1.5,fillColor:C.gold,fillOpacity:.95})
    .bindPopup("<b>"+esc(p.name)+"</b><br>Named in "+p.items.map(function(i){return '<a href="#ev-'+i+'">'+i+"</a>";}).join(", ")+"<br><small>Place named in the source text. No source gives coordinates, so nothing here is a geolocated event.</small>");}));
  // reported activity: one marker per evidence item, placed at the village/area it names (approximate; dashed ring)
  var REP=D.reported||{items:[]};
  var ringsG=[], marksG=[];
  // symbols are drawn with a fixed pixel offset around the named place so they never overlap at any zoom; the ring stays on the place
  var grp={};REP.items.forEach(function(it){(grp[it.anchor_name]=grp[it.anchor_name]||[]).push(it);});
  var OFF={};Object.keys(grp).forEach(function(g){var n=grp[g].length;grp[g].forEach(function(it,k){if(n<2){OFF[it.id]=[0,0];return;}var a=(90-360*k/n)*Math.PI/180,R=n<=4?26:34;OFF[it.id]=[Math.round(R*Math.cos(a)),Math.round(-R*Math.sin(a))];});});
  var leaders=[];
  function drawLeaders(){leaders.forEach(function(l){MAP.removeLayer(l);});leaders=[];if(!MAP.hasLayer(LY.reported))return;
    REP.items.forEach(function(it){var o=OFF[it.id];if(!o[0]&&!o[1])return;var p0=MAP.latLngToLayerPoint([it.anchor_lonlat[1],it.anchor_lonlat[0]]);var p1=L.point(p0.x+o[0],p0.y+o[1]);
      leaders.push(L.polyline([p0,p1].map(function(q){return MAP.layerPointToLatLng(q);}),{color:"#263238",weight:1.2,opacity:.8,interactive:false}).addTo(MAP));});}
  REP.items.forEach(function(it){
    var ll=[it.anchor_lonlat[1],it.anchor_lonlat[0]], o=OFF[it.id];
    ringsG.push(L.circle(ll,{radius:it.ring_km*1000,color:"#263238",weight:1.6,dashArray:"6 5",opacity:.85,fill:true,fillColor:"#263238",fillOpacity:.05,interactive:false,className:"rep-ring "+it.conf_class}));
    var m=L.marker(ll,{icon:L.divIcon({className:"rep-ico",html:iconSVG(it.type,it.conf_class,it.id),iconSize:[30,30],iconAnchor:[15-o[0],15-o[1]],popupAnchor:[o[0],o[1]-14]}),title:it.id+" · "+it.type_label,alt:it.id+" "+it.type_label,keyboard:true,riseOnHover:true,zIndexOffset:500});
    m.bindPopup(popupHTML(it),{maxHeight:narrow()?190:300,maxWidth:narrow()?240:320,minWidth:narrow()?210:260,autoPanPaddingTopLeft:[8,8],autoPanPaddingBottomRight:[16,8]});
    m.bindTooltip(esc(it.id)+" · "+esc(fmtDate(it.date)),{direction:"top",offset:[0,-14]});
    m.on("add",function(){var el=m.getElement();if(el){el.setAttribute("data-rep",it.id);el.setAttribute("aria-label",it.id+" "+it.type_label);}});
    marksG.push(m);
  });
  LY.reported=L.layerGroup(ringsG.concat(marksG));
  MAP.on("zoomend moveend",drawLeaders); LY.reported.on("add remove",function(){setTimeout(drawLeaders,0);});
  LY.repleg=L.control({position:"bottomleft"});
  LY.repleg.onAdd=function(){var d=L.DomUtil.create("div","repleg");d.setAttribute("aria-label","Reported activity legend");
    d.innerHTML='<b>Reported activity</b>'+[["official","Official (HUR)"],["social","Social media (X, Telegram)"],["news","News report"],["analyst","Analyst / claim only"]].map(function(t){return '<span><i class="lgico">'+iconSVG(t[0],"c-med","")+"</i>"+t[1]+"</span>";}).join("")+
      '<span class="conf"><i class="sw c-high"></i>official statement</span><span class="conf"><i class="sw c-med"></i>media / OSINT</span><span class="conf"><i class="sw c-claim"></i>analyst / claim</span><small>Dashed ring = approximate area, not an event location</small>';
    L.DomEvent.disableClickPropagation(d);return d;};
  LY.front=L.layerGroup([L.geoJSON(D.front,{style:{color:"#111",weight:4}}),L.geoJSON(D.front,{style:{color:"#ffd400",weight:2,dashArray:"6 4"}})]);
  var on=["veg","bed","route","cross","reported","repleg","front"];
  on.forEach(function(k){LY[k].addTo(MAP);});
  document.querySelectorAll("#a2layers input[data-l]").forEach(function(cb){cb.addEventListener("change",function(){var l=LY[cb.getAttribute("data-l")];if(!l)return;if(cb.checked)l.addTo(MAP);else MAP.removeLayer(l);if(cb.getAttribute("data-l")==="reported"){if(cb.checked)LY.repleg.addTo(MAP);else MAP.removeControl(LY.repleg);}order();});});
  function order(){["route","cross","ev","reported","front"].forEach(function(k){if(MAP.hasLayer(LY[k])){MAP.removeLayer(LY[k]);LY[k].addTo(MAP);}});}
  document.querySelectorAll("[data-base]").forEach(function(b){b.addEventListener("click",function(){var k=b.getAttribute("data-base");Object.keys(base).forEach(function(x){MAP.removeLayer(base[x]);});base[k].addTo(MAP);base[k].bringToBack();document.querySelectorAll("[data-base]").forEach(function(o){o.classList.toggle("on",o===b);});});});
  var vs=document.getElementById("vegdate");
  if(vs){vs.innerHTML=D.vegetation.series.map(function(r){return '<button type="button" data-veg="'+r.key+'"'+(r.key==="2026-08"?' class="on"':"")+">"+esc(r.label.replace(/ \(.*\)/,""))+"</button>";}).join("");
    vs.querySelectorAll("button").forEach(function(b){b.addEventListener("click",function(){LY.veg.setUrl("img/veg_"+b.getAttribute("data-veg")+".png");vs.querySelectorAll("button").forEach(function(o){o.classList.toggle("on",o===b);});var cb=document.querySelector('#a2layers input[data-l="veg"]');if(cb&&!cb.checked){cb.checked=true;LY.veg.addTo(MAP);order();}});});}
}

function vegChart(){
  var c=mk("c-veg");if(!c)return;var S=D.vegetation.series, K=D.vegetation.classes;
  var nm={water:"Water / very wet (NDVI < 0.02)",bare:"Bare sand, mud, shell (0.02–0.25)",sparse:"Sparse or low vegetation (0.25–0.5)",dense:"Dense green cover: thicket, reed (≥ 0.5)"};
  c.setOption({animation:false,grid:{left:52,right:12,top:narrow()?92:56,bottom:58},tooltip:{trigger:"axis",axisPointer:{type:"shadow"},valueFormatter:function(v){return v+" km²";}},
    legend:{top:0,textStyle:{fontSize:11},itemWidth:14},
    xAxis:{type:"category",data:S.map(function(r){return r.label.replace(/ \(/,"\n(");}),axisLabel:{fontSize:10,interval:0}},
    yAxis:{type:"value",name:"km²",nameTextStyle:{fontSize:11}},
    series:K.map(function(k){return {name:nm[k.key],type:"bar",stack:"a",itemStyle:{color:k.color},data:S.map(function(r){return r.classes[k.key];})};})});
}
function waterChart(){
  var c=mk("c-water");if(!c)return;var W=D.water.months;
  c.setOption({animation:false,grid:{left:46,right:34,top:narrow()?80:48,bottom:40},tooltip:{trigger:"axis",valueFormatter:function(v){return v+"%";}},legend:{top:0,textStyle:{fontSize:11}},
    xAxis:{type:"category",data:W.map(function(r){return ym(r.month);}),axisLabel:{fontSize:10}},yAxis:{type:"value",name:"% of bed",nameTextStyle:{fontSize:11}},
    series:[{name:"Seasonal open water",type:"bar",stack:"w",itemStyle:{color:"#1565c0"},data:W.map(function(r){return r.seasonal_water_pct;})},
            {name:"Wet / smooth ground",type:"bar",stack:"w",itemStyle:{color:"#ffb74d"},data:W.map(function(r){return r.wet_pct;})},
            {name:"Indicator (water + ½ wet)",type:"line",symbolSize:5,itemStyle:{color:C.ink},data:W.map(function(r){return r.index_pct;}),
             markLine:{silent:true,symbol:"none",lineStyle:{type:"dashed",color:C.mu},label:{fontSize:10,formatter:"{c}%"},data:[{yAxis:D.water.thresholds.pass_pct[0]},{yAxis:D.water.thresholds.pass_pct[1]}]}}]});
}
function calendar(){
  var lab={drier:"Drier",mixed:"Mixed",wetter:"Wetter"};
  setHTML("cal-rows",D.water.cal.map(function(c){
    var cells=["2025","2026"].map(function(y){var r=c.rows.filter(function(x){return x.month.slice(0,4)===y;})[0];
      return r?'<td><span class="pchip '+r.cls+'">'+lab[r.cls]+"</span> <small>"+r.index_pct+"% · route "+r.route_wet_or_water_pct+"%</small></td>":'<td class="muted">no scene</td>';});
    return "<tr><th>"+M[c.cm-1]+"</th>"+cells.join("")+"</tr>";}).join(""));
}
function scoreChart(){
  var c=mk("c-score");if(!c)return;var S=D.rescore.segments;
  function draw(){c.setOption({animation:false,grid:{left:40,right:12,top:narrow()?64:40,bottom:40},tooltip:{trigger:"axis"},legend:{top:0,textStyle:{fontSize:11}},
    xAxis:{type:"category",name:"km from Vasylivka end",nameLocation:"middle",nameGap:26,data:S.map(function(s){return s.km0;})},yAxis:{type:"value",max:100,min:0},
    series:[{name:"Dismounted",type:"bar",itemStyle:{color:"#2f9e44"},data:S.map(function(s){return s["foot_"+DIR];})},{name:"Mounted",type:"bar",itemStyle:{color:"#a63d32"},data:S.map(function(s){return s["veh_"+DIR];})}]},true);}
  draw();
  document.querySelectorAll("[data-dir]").forEach(function(b){b.addEventListener("click",function(){DIR=b.getAttribute("data-dir");document.querySelectorAll("[data-dir]").forEach(function(o){o.classList.toggle("on",o===b);});draw();});});
}
function monthChart(){
  var c=mk("c-month");if(!c)return;var X=D.rescore.monthly_veh_s2n;
  c.setOption({animation:false,grid:{left:40,right:12,top:20,bottom:40},tooltip:{trigger:"axis"},xAxis:{type:"category",data:X.map(function(r){return ym(r.month);}),axisLabel:{fontSize:10}},
    yAxis:{type:"value",min:50,max:75},series:[{name:"Mounted, S→N",type:"line",symbolSize:5,itemStyle:{color:"#a63d32"},data:X.map(function(r){return r.veh_s2n;})}]});
}
function tables(){
  var o=D.overwatch;
  setHTML("ow-rows",[["Person on foot ("+o.foot.target_m+" m), under the modelled "+o.foot.canopy_m+" m canopy",o.foot],["Vehicle ("+o.vehicle.target_m+" m), bare ground",o.vehicle]].map(function(r){var x=r[1];
    return "<tr><th>"+esc(r[0])+"</th><td>"+x.ua+"%<br><small>right bank "+x.ua_right+"% · left bank "+x.ua_left+"%</small></td><td>"+x.ru+"%</td><td>"+x.both+"%</td><td>"+x.none+"%</td></tr>";}).join(""));
  var g=o.rings;
  setHTML("ring-rows",[["UA-held shores (right bank + left bank north of the line)",g.ua],["Right bank only (Nikopol–Marhanets)",g.ua_right],["Russian-held left bank (Kamianka-Dniprovska–Vasylivka)",g.ru]].map(function(r){return "<tr><th>"+esc(r[0])+"</th><td>"+r[1].le10+"%</td><td>"+r[1].b10_20+"%</td><td>"+r[1].gt20+"%</td></tr>";}).join(""));
  setHTML("veg-rows",D.vegetation.series.map(function(r){return "<tr><th>"+esc(r.label)+"</th><td>"+r.classes.water+"</td><td>"+r.classes.bare+"</td><td>"+r.classes.sparse+"</td><td><b>"+r.classes.dense+"</b> ("+Math.round(r.dense_share*100)+"%)</td><td>"+Math.round(r.corridor_dense_share*100)+"%</td><td><small>"+r.items.map(function(i){return esc(i.id)+" ("+i.cloud+"% cloud)";}).join("<br>")+"</small></td></tr>";}).join(""));
  setHTML("s1-rows",D.water.months.map(function(r){return "<tr><th>"+ym(r.month)+"</th><td>"+fmtDate(r.date)+"</td><td>"+r.orbit+"</td><td>"+r.water_pct+"%</td><td>"+r.seasonal_water_pct+"%</td><td>"+r.wet_pct+"%</td><td>"+r.index_pct+"%</td><td>"+r.route_wet_or_water_pct+"%</td></tr>";}).join(""));
  var X=D.crossings, rows=[];
  X.old.forEach(function(c){rows.push("<tr><td>km "+c.km+"</td><td>Pre-1956 channel line (AMS sheet)</td><td>"+c.lonlat[1]+", "+c.lonlat[0]+"</td><td>"+(c.water_today?"Open water":"No open water")+" on 1 Dec 2026</td></tr>");});
  X.wet_stretches.forEach(function(c){rows.push("<tr><td>km "+c.km0+"–"+c.km1+"</td><td>Often wet ("+c.along_m+" m along the route)</td><td>"+c.lonlat[1]+", "+c.lonlat[0]+"</td><td>Water or wet ground in up to "+c.max_months+" of "+D.water.n_months+" months</td></tr>");});
  X.today.forEach(function(c){rows.push("<tr><td>km "+c.km+"</td><td>Open-water channel, ~"+c.width_m+" m</td><td>"+c.lonlat[1]+", "+c.lonlat[0]+"</td><td>water in "+c.s1_water_months+" of "+D.water.n_months+" months</td></tr>");});
  if(!X.today.length)rows.push('<tr><td colspan="4">No open-water channel wide enough for 20 m pixels (roughly 40 m or more) crosses the A2 line on 1 Dec 2026. The main page counts '+X.route_osm_crossings+" narrower OSM-mapped streams and channel mouths on this line.</td></tr>");
  setHTML("x-rows",rows.join(""));
  var w=D.channels.widths;
  setText("w-main",w.main_median+" m (10th–90th percentile "+w.main_p10+"–"+w.main_p90+" m)"); setText("w-other",w.other_median+" m (90th percentile "+w.other_p90+" m)");
  setHTML("ev-rows",D.evidence.items.map(function(e){var t=TIER[e.tier]||[e.tier,"t3"];
    return '<tr id="ev-'+esc(e.id)+'"><td>'+esc(e.id)+'</td><td><span class="ktier '+t[1]+'">'+esc(t[0])+"</span></td><td>"+fmtDate(e.date)+'</td><td><a href="'+esc(e.url)+'" rel="noopener" target="_blank">'+esc(e.publisher)+"</a>"+(e.alt_url?' · <a href="'+esc(e.alt_url)+'" rel="noopener" target="_blank">alt.</a>':"")+'</td><td class="q">&ldquo;'+esc(e.quote_en||e.quote)+"&rdquo;</td><td>"+esc(e.reports)+(e.notes?"<br><small>"+esc(e.notes)+"</small>":"")+"</td><td>"+esc(CONF[e.confirmation]||e.confirmation)+"<br><small>Location: "+esc(e.geolocation||"none")+(e.places.length?" · places named: "+esc(e.places.join(", ")):"")+"</small></td></tr>";}).join(""));
  setText("asof",fmtDate(D.front.properties.as_of)); setText("gen",D.meta.generated.replace("T"," ").replace("Z"," UTC"));
}
})();
