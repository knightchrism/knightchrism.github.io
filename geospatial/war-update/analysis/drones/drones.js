/* Daily War Update - Drone production (Apache ECharts 5.6.0, self-hosted). Data: data/drones.json */
(function(){
"use strict";
var C={ru:"#a63d32",ruL:"rgba(166,61,50,.38)",ua:"#2a64a8",uaL:"rgba(42,100,168,.38)",gold:"#c9a227",ink:"#1b2433",mu:"#5b6678",line:"#e3e7ee"};
var MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var fmt=function(n){return n==null?"–":Math.round(n).toLocaleString("en-US");};
var dlabel=function(d){var p=d.split("-");return (p[2]? (+p[2])+" ":"")+(p[1]?MON[+p[1]-1]+" ":"")+p[0];};
var plabel=function(p){if(!p)return "";var a=p.split("-");if(a.length===1)return a[0];if(a.length===2)return MON[+a[1]-1]+" "+a[0];return dlabel(p);};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
var narrow=function(){return window.matchMedia("(max-width:640px)").matches;};
var charts={};
function mk(id){var el=document.getElementById(id);if(!el)return null;var c=echarts.init(el,null,{renderer:"canvas"});charts[id]=c;return c;}
window.addEventListener("resize",function(){Object.keys(charts).forEach(function(k){charts[k].resize();});});
function setText(id,t){var el=document.getElementById(id);if(el)el.textContent=t;}
var KIND={achieved:"Reported output / deliveries",delivered:"Delivered to troops",contracted:"Contracted",target:"Target",plan:"Plan",procurement:"Procurement plan",
  delivery_plan:"Planned delivery",capacity:"Capacity",rate:"Rate",growth:"Change, no count",estimate:"Estimate"};
var CAT={all:"All drones",fpv:"FPV",long_range:"Long-range",interceptor:"Interceptor",recon:"Reconnaissance"};
var PLAN={target:1,plan:1,procurement:1,delivery_plan:1};
function val(d){var v=d.low!=null?fmt(d.low)+"–"+fmt(d.high):(d.open?"> ":"")+(d.approx?"≈ ":"")+fmt(d.value);
  if(d.unit==="per_month")v+=" / month"; if(d.unit==="per_day")v+=" / day"; return v;}
function tip(d){return "<b>"+esc(d.label)+"</b><br>"+esc(val(d))+" · "+esc(KIND[d.kind]||d.kind)+"<br><span style='color:#5b6678'>"+esc(d.speaker)+(d.published?" · "+dlabel(d.published):"")+"</span><br><span style='color:#5b6678'>"+esc(d.source)+" · tier "+esc(d.tier)+"</span>"+(d.note?"<br><span style='color:#5b6678'>"+esc(d.note)+"</span>":"");}
function base(){return {animation:false,textStyle:{fontFamily:"Inter, system-ui, sans-serif",color:C.ink},
  grid:{left:narrow()?50:66,right:narrow()?12:24,top:34,bottom:narrow()?70:60},
  tooltip:{trigger:"item",confine:true,backgroundColor:"#fff",borderColor:C.line,textStyle:{color:C.ink,fontSize:12},extraCssText:"max-width:330px;white-space:normal;box-shadow:0 2px 8px rgba(11,31,58,.15)"}};}
var axisNum={type:"value",axisLabel:{color:C.mu,formatter:function(v){return v>=1e6?(v/1e6)+"M":v>=1e3?(v/1e3)+"k":v;}},splitLine:{lineStyle:{color:C.line}}};
function byId(P,id){return P.filter(function(d){return d.id===id;})[0];}
function shortv(d){var n=d.low!=null?d.high:d.value;var t=n>=1e6?(Math.round(n/1e5)/10)+"M":n>=1e3?Math.round(n/1e3)+"k":String(n);
  if(d.low!=null)t=(Math.round(d.low/1e3))+"\u2013"+t; return (d.open?">":"")+(d.approx?"\u2248":"")+t;}
function shift(d,gi){var t=Date.parse(pdate(d)+"T00:00:00Z");var span=(d.period||"").length===4?26:8;return t+(gi-(groups_n-1)/2)*span*864e5;}
var groups_n=1;
function pdate(d){var p=d.period||d.date;if(p.length===4)return p+"-07-01";if(p.length===7)return p+"-15";return p;}
function style(d){var col=d.side==="RU"?C.ru:C.ua;
  if(PLAN[d.kind]) return {color:"#fff",borderColor:col,borderType:"dashed",borderWidth:2};
  if(d.kind==="capacity"||d.kind==="rate") return {color:d.side==="RU"?C.ruL:C.uaL,borderColor:col,borderWidth:1.5,borderType:"dotted"};
  if(d.tier==="B") return {color:d.side==="RU"?C.ruL:C.uaL,borderColor:col,borderWidth:1.5};
  return {color:col};}

/* ---------- yearly side-by-side ---------- */
function yearChart(P){var c=mk("c-year");if(!c)return;
  var years=["2022","2023","2024","2025","2026"];
  var groups=[
   {name:"Ukraine – official output / deliveries",ids:["ua-kse-2022x","ua-fpv-2024-smetanin","ua-fpv-2024-umerov","ua-all-2024-shmyhal","ua-2025-fpv-shmyhal"]},
   {name:"Ukraine – independent / media estimate",ids:["ua-kse-2022","ua-kse-2023","ua-media-2023","ua-2025-all-media"]},
   {name:"Ukraine – target / procurement plan",ids:["ua-t-2024","ua-t-2025","ua-t-2025-fpv-proc","ua-t-2026"]},
   {name:"Russia – official deliveries",ids:["ru-all-2024-putin"]},
   {name:"Russia – plan (Ukrainian intelligence)",ids:["ru-fpv-2025-plan"]}];
  var o=base();o.grid.top=narrow()?96:64;o.grid.bottom=36;
  o.legend={top:0,itemWidth:12,itemHeight:10,textStyle:{fontSize:narrow()?10:12,color:C.ink},width:"96%"};
  o.xAxis={type:"category",data:years,axisLabel:{color:C.mu}};o.yAxis=axisNum;
  o.tooltip.formatter=function(p){return p.data&&p.data.pt?tip(p.data.pt):"";};
  o.series=groups.map(function(g){var pts=g.ids.map(function(i){return byId(P,i);}).filter(Boolean);
    return {name:g.name,type:"bar",barMaxWidth:26,barGap:"15%",
      data:pts.map(function(d){var v=d.low!=null?d.high:(d.value);return {value:[d.period,v],pt:d,itemStyle:style(d),
        label:{show:!narrow(),position:"top",fontSize:10,color:d.side==="RU"?C.ru:C.ua,formatter:function(q){return shortv(d);}}};})};});
  // KSE 2022 range as error bar
  o.series.forEach(function(sr){sr.labelLayout={hideOverlap:true};});
  c.setOption(o,true);}

function capChart(P){var c=mk("c-cap");if(!c)return;
  var ids=["ua-cap-2023","ua-cap-2024","ua-cap-2025-10m","ua-rate-2026-zel","ua-cap-2026-hvozdiar"];
  var pts=ids.map(function(i){return byId(P,i);}).filter(Boolean);
  var o=base();o.grid.bottom=36;o.grid.top=20;
  var CAPL={"ua-cap-2023":"2023 capacity","ua-cap-2024":"2024 capacity","ua-cap-2025-10m":"2025 capacity (FPV)","ua-rate-2026-zel":"2026 annual rate","ua-cap-2026-hvozdiar":"2026 capacity"};
  o.xAxis={type:"category",data:pts.map(function(d){return CAPL[d.id]||d.period;}),axisLabel:{color:C.mu,interval:0,fontSize:narrow()?9:12,rotate:narrow()?30:0}};o.yAxis=axisNum;
  o.tooltip.formatter=function(p){return p.data&&p.data.pt?tip(p.data.pt):"";};
  o.series=[{type:"bar",barMaxWidth:48,data:pts.map(function(d){return {value:d.value,pt:d,itemStyle:style(d),
     label:{show:true,position:"top",fontSize:narrow()?9:11,color:C.ink,formatter:(d.open?"> ":"")+fmt(d.value)}};})}];
  c.setOption(o,true);}

/* ---------- dated points ---------- */
function pointsChart(id,groups,opts){opts=opts||{};var c=mk(id);if(!c)return;var o=base();
  o.tooltip.formatter=function(p){var d=p.data&&p.data.pt;return d?tip(d):"";};
  o.legend={bottom:0,itemWidth:12,itemHeight:10,textStyle:{fontSize:narrow()?10:12,color:C.ink}};
  o.grid.bottom=narrow()?(24+20*groups.length):58;
  o.xAxis={type:"time",min:opts.min,max:opts.max,axisLabel:{color:C.mu}};o.yAxis=axisNum;
  if(opts.yname){o.yAxis=Object.assign({},axisNum,{name:opts.yname,nameTextStyle:{color:C.mu}});}
  o.series=[];
  groups_n=groups.length;
  groups.forEach(function(g,gi){var pts=g.ids.map(function(i){return byId(window.__P,i);}).filter(Boolean);
    o.series.push({name:g.name,type:"scatter",symbol:g.symbol||"circle",symbolSize:g.size||13,
      itemStyle:{color:g.hollow?"#fff":g.color,borderColor:g.color,borderWidth:g.hollow?2:1},
      data:pts.map(function(d){return {value:[shift(d,gi),d.low!=null?d.high:d.value],pt:d};}),
      label:{show:!narrow()&&!opts.nolabels,position:g.labelPos||"top",fontSize:10,color:g.color,formatter:function(p){return val(p.data.pt);}},labelLayout:{hideOverlap:true},z:3});
    var rng=pts.filter(function(d){return d.low!=null;});
    if(rng.length)o.series.push({name:g.name,type:"custom",silent:true,renderItem:function(params,api){var x=api.coord([api.value(0),api.value(1)]),y2=api.coord([api.value(0),api.value(2)]);
        return {type:"line",shape:{x1:x[0],y1:x[1],x2:x[0],y2:y2[1]},style:{stroke:g.color,lineWidth:2}};},
      encode:{x:0,y:[1,2]},data:rng.map(function(d){return {value:[pdate(d),d.low,d.high]};}),z:2});
  });
  c.setOption(o,true);}

/* ---------- launches proxy ---------- */
function launchChart(D){var c=mk("c-launch");if(!c)return;var L=D.launches,ms=L.monthly;
  var isis={};L.isis_monthly.forEach(function(m){isis[m.month]=m.value;});
  var o=base();o.tooltip.trigger="axis";o.grid.top=40;o.grid.bottom=narrow()?84:70;
  o.legend={top:0,itemWidth:12,itemHeight:10,textStyle:{fontSize:narrow()?10:12,color:C.ink},data:["Shahed/Geran-type launched (UA AirDefense Tracker)","ISIS monthly count (cross-check)"]};
  if(narrow()){o.grid.top=58;o.legend.width="95%";}
  o.xAxis={type:"category",data:ms.map(function(m){return plabel(m.month)+(m.partial?"*":"");}),axisLabel:{color:C.mu}};
  o.yAxis=axisNum;
  var s=ms.length>24?Math.round(100*(1-(narrow()?14:30)/ms.length)):0;
  o.dataZoom=[{type:"inside",start:s,end:100},{type:"slider",start:s,end:100,height:18,bottom:8,borderColor:C.line,fillerColor:"rgba(201,162,39,.18)",handleStyle:{color:C.gold}}];
  o.tooltip.formatter=function(p){var m=ms[p[0].dataIndex];var t="<b>"+plabel(m.month)+"</b>"+(m.partial?" (partial: data to "+dlabel(m.to)+")":"")+"<br>Launched: <b>"+fmt(m.value)+"</b>";
    if(m.jet_rows)t+="<br><span style='color:#5b6678'>of which rows labelled Geran-4/5: "+fmt(m.jet_rows)+"</span>";
    if(isis[m.month]!=null)t+="<br>ISIS monthly count: "+fmt(isis[m.month]);
    return t+"<br><span style='color:#5b6678'>Launches reported by Ukraine's Air Force. Not production.</span>";};
  o.series=[{name:"Shahed/Geran-type launched (UA AirDefense Tracker)",type:"bar",barMaxWidth:18,
     data:ms.map(function(m){return {value:m.value,itemStyle:{color:m.partial?C.ruL:C.ru,borderColor:m.partial?C.ru:null,borderType:"dashed",borderWidth:m.partial?1:0}};})},
   {name:"ISIS monthly count (cross-check)",type:"line",showSymbol:true,symbolSize:5,connectNulls:false,lineStyle:{color:C.gold,width:2},itemStyle:{color:C.gold},
     data:ms.map(function(m){return isis[m.month]!=null?isis[m.month]:null;})}];
  c.setOption(o,true);
  var pm=ms.filter(function(m){return m.partial;}).map(function(m){return plabel(m.month)+" (to "+dlabel(m.to)+")";});
  setText("launch-note","* Partial months: "+(pm.join("; ")||"none")+". Data snapshot ends "+dlabel(L.snapshot_last_date)+". The tracker dataset stops in early November 2026, so later months are not shown.");
}
function launchYear(D){var c=mk("c-launch-year");if(!c)return;var A=D.launches.annual_full_years;
  var ys=Object.keys(A).sort();var o=base();o.grid.bottom=36;o.grid.top=24;
  o.xAxis={type:"category",data:ys.map(function(y){return y==="2026"?y+"*":y;}),axisLabel:{color:C.mu}};o.yAxis=axisNum;
  o.tooltip.formatter=function(p){var y=ys[p.dataIndex];return "<b>"+y+"</b><br>Shahed/Geran-type launched: <b>"+fmt(A[y])+"</b>"+(y==="2026"?"<br><span style='color:#5b6678'>January to October only (partial year)</span>":"")+"<br><span style='color:#5b6678'>Launches, not production.</span>";};
  o.series=[{type:"bar",barMaxWidth:56,data:ys.map(function(y){return {value:A[y],itemStyle:{color:y==="2026"?C.ruL:C.ru,borderColor:y==="2026"?C.ru:null,borderType:"dashed",borderWidth:y==="2026"?1:0},
     label:{show:true,position:"top",formatter:fmt(A[y]),color:C.ink,fontSize:11}};})}];
  c.setOption(o,true);
  setText("launch-year-note","* 2026 covers January to October; November 2026 is incomplete in the snapshot. 2022 is left out because the series starts in late September 2022.");
}

/* ---------- tables ---------- */
function cell(d,extra){if(!d)return "<span class='muted small'>No figure found</span>";
  return "<b>"+esc(val(d))+"</b><br><span class='muted small'>"+esc(KIND[d.kind]||d.kind)+" · "+esc(d.published?dlabel(d.published):"")+" · <a href='"+esc(d.url)+"' rel='noopener' target='_blank'>"+esc(d.source)+"</a></span>"+(extra?"<br><span class='muted small'>"+extra+"</span>":"");}
function multi(P,ids,extra){var a=ids.map(function(i){return byId(P,i);}).filter(Boolean);if(!a.length)return "<span class='muted small'>No figure found</span>";
  return a.map(function(d,i){return cell(d,i===a.length-1?extra:null);}).join("<hr class='vsep'>");}
function vsTable(P){var tb=document.getElementById("vs-rows");if(!tb)return;
  var rows=[
   ["All drones / FPV: latest yearly output or deliveries","ua","<td>"+multi(P,["ua-2025-fpv-shmyhal"],"2024: "+multi(P,["ua-fpv-2024-smetanin"]))+"</td>","<td>"+multi(P,["ru-all-2024-putin"],"No yearly total found for 2025 or 2026.")+"</td>"],
   ["Target for 2026","",   "<td>"+multi(P,["ua-t-2026"])+"</td>","<td>"+multi(P,["ru-lr-2026-plan-strike","ru-lr-2026-plan-decoy"],"Long-range and decoy drones only; no all-drone target from Russia found.")+"</td>"],
   ["Long-range strike drones: monthly rate","", "<td>"+multi(P,["ua-lr-2026-fp1","ua-lr-2025-fp1"],"Fire Point only, not a national total.")+"</td>","<td>"+multi(P,["ru-lr-diu-2026-10-jet","ru-lr-diu-2026-10-geran2"])+"</td>"],
   ["Long-range plan","", "<td>"+multi(P,["ua-lr-2025-target"])+"</td>","<td>"+multi(P,["ru-lr-2025-plan-geran","ru-lr-2025-plan-decoy"],"2025 plan.")+"</td>"],
   ["Interceptor drones","", "<td>"+multi(P,["ua-int-2025"])+"</td>","<td>"+multi(P,["ru-int-sokol"])+"</td>"],
   ["Reconnaissance drones","", "<td><span class='muted small'>No figure found</span></td>","<td><span class='muted small'>No unit count found (Supercam maker: +20% in 2025)</span></td>"]];
  rows.forEach(function(r){var tr=document.createElement("tr");tr.innerHTML="<th scope='row'>"+esc(r[0])+"</th>"+r[2]+r[3];tb.appendChild(tr);});
}
function intTable(P){var tb=document.getElementById("int-rows");if(!tb)return;
  P.filter(function(d){return d.category==="interceptor";}).sort(function(a,b){return a.published<b.published?-1:1;}).forEach(function(d){
    var tr=document.createElement("tr");tr.innerHTML="<td>"+esc(dlabel(d.published))+"</td><td>"+(d.side==="RU"?"Russia":"Ukraine")+"</td><td>"+esc(KIND[d.kind]||d.kind)+"</td><td>"+(d.value!=null||d.low!=null?esc(val(d)):"–")+"</td><td>"+esc(d.speaker)+"</td><td><a href='"+esc(d.url)+"' rel='noopener' target='_blank'>"+esc(d.source)+"</a><br><span class='muted small'>"+esc(d.label)+"</span>"+(d.note?"<br><span class='muted small'>"+esc(d.note)+"</span>":"")+"</td>";
    tb.appendChild(tr);});}
function sources(P){var tb=document.getElementById("src-rows");if(!tb)return;
  P.slice().sort(function(a,b){return a.published<b.published?1:-1;}).forEach(function(d){var tr=document.createElement("tr");
    tr.innerHTML="<td>"+esc(plabel(d.period)||"–")+"</td><td>"+(d.side==="RU"?"Russia":"Ukraine")+"</td><td>"+esc(CAT[d.category]||d.category)+"</td><td>"+esc(KIND[d.kind]||d.kind)+"</td><td class='num'>"+(d.value!=null||d.low!=null?esc(val(d)):"–")+"</td><td>"+esc(d.tier)+"</td><td>"+esc(d.speaker)+"</td><td><a href='"+esc(d.url)+"' rel='noopener' target='_blank'>"+esc(d.source)+"</a><br><span class='muted small'>"+esc(d.label)+"</span>"+(d.note?"<br><span class='muted small'>"+esc(d.note)+"</span>":"")+"</td>";
    tb.appendChild(tr);});}

fetch("data/drones.json",{cache:"no-cache"}).then(function(r){return r.json();}).then(function(D){
  var P=D.points;window.__P=P;
  setText("gen",(D.generated||"").replace("T"," "));
  yearChart(P);capChart(P);
  pointsChart("c-fpv-year",[
    {name:"Ukraine – official output / deliveries",color:C.ua,ids:["ua-fpv-2024-smetanin","ua-fpv-2024-umerov","ua-all-2024-shmyhal","ua-2025-fpv-shmyhal"]},
    {name:"Ukraine – independent / media estimate",color:"#5b8fc9",ids:["ua-kse-2022","ua-kse-2023","ua-media-2023","ua-2025-all-media"]},
    {name:"Ukraine – contracted (Army of Drones, 2023)",color:"#174477",symbol:"rect",ids:["ua-2023-contracted-fedorov"]},
    {name:"Ukraine – target / procurement plan",color:C.ua,symbol:"diamond",hollow:true,ids:["ua-t-2024","ua-t-2025","ua-t-2025-fpv-proc","ua-t-2026"]},
    {name:"Russia – official deliveries",color:C.ru,symbol:"triangle",ids:["ru-all-2024-putin"]},
    {name:"Russia – FPV plan (Ukrainian intelligence)",color:C.ru,symbol:"diamond",hollow:true,ids:["ru-fpv-2025-plan"]}
  ],{nolabels:true,min:"2021-10-01",max:"2027-02-01"});
  pointsChart("c-fpv-rate",[
    {name:"Ukraine – FPV per month (Kamyshin)",color:C.ua,ids:["ua-fpv-2023-12-rate"]},
    {name:"Russia – one fibre-optic model per month (manufacturer)",color:"#7a2e26",symbol:"rect",ids:["ru-fpv-2025-vandal"]}
  ],{min:"2023-06-01",max:"2026-06-01"});
  pointsChart("c-lr-rate",[
    {name:"Russia – Geran-2 / Shahed-136 per month",color:C.ru,ids:["ru-lr-isis-2023","ru-lr-isis-2024","ru-lr-diu-2025-05-geran","ru-lr-diu-2026-10-geran2"]},
    {name:"Russia – Geran-4/5 jet per month",color:"#7a2e26",symbol:"triangle",ids:["ru-lr-diu-2026-10-jet"]},
    {name:"Russia – decoys (Gerbera etc.) per month",color:"#c98a2e",symbol:"rect",ids:["ru-lr-diu-2025-05-decoy"]},
    {name:"Russia – all UAVs per month (incl. recon, decoys)",color:"#4c5666",symbol:"diamond",ids:["ru-all-diu-2026-10"]},
    {name:"Ukraine – Fire Point FP-1/FP-2 per month (one maker)",color:C.ua,ids:["ua-lr-2025-fp1","ua-lr-2026-fp1"]}
  ],{min:"2023-04-01",max:"2027-01-01",yname:"per month"});
  pointsChart("c-lr-plan",[
    {name:"Ukraine – long-range target",color:C.ua,symbol:"diamond",hollow:true,size:15,ids:["ua-lr-2025-target"]},
    {name:"Russia – Geran-2 / strike plan",color:C.ru,symbol:"diamond",hollow:true,size:15,ids:["ru-lr-2025-plan-geran","ru-lr-2026-plan-strike"]},
    {name:"Russia – decoy plan",color:"#c98a2e",symbol:"diamond",hollow:true,size:15,ids:["ru-lr-2025-plan-decoy","ru-lr-2026-plan-decoy"]}
  ],{min:"2024-06-01",max:"2027-01-01"});
  var g=byId(P,"ua-lr-2024-growth");if(g)setText("lr-growth",g.label+" ("+g.speaker+", "+dlabel(g.published)+").");
  launchChart(D);launchYear(D);
  vsTable(P);intTable(P);sources(P);
  var k=function(id,vid,did){var d=byId(P,id);if(!d)return;setText(vid,val(d));setText(did,d.speaker.split(",")[0]+" · "+dlabel(d.published));};
  k("ua-fpv-2024-smetanin","k-ua24","k-ua24-d");k("ua-2025-fpv-shmyhal","k-ua25","k-ua25-d");k("ru-all-2024-putin","k-ru24","k-ru24-d");
  var lm=D.launches.monthly.filter(function(m){return !m.partial;}).pop();
  if(lm){setText("k-launch",fmt(lm.value));setText("k-launch-d",plabel(lm.month)+" · launches, not production");}
}).catch(function(e){var el=document.getElementById("loaderr");if(el){el.hidden=false;}console.error(e);});
})();
