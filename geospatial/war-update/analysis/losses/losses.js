/* Daily War Update - Manpower losses (Apache ECharts 5.6.0, self-hosted). Data: data/manpower.json */
(function(){
"use strict";
var C={ru:"#a63d32",ruL:"rgba(166,61,50,.38)",ua:"#2a64a8",uaL:"rgba(42,100,168,.38)",gold:"#c9a227",ink:"#1b2433",mu:"#5b6678",line:"#e3e7ee"};
var MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var fmt=function(n){return n==null?"–":Math.round(n).toLocaleString("en-US");};
var mlabel=function(m){var p=m.split("-");return MON[+p[1]-1]+" "+p[0];};
var dlabel=function(d){var p=d.split("-");return (+p[2])+" "+MON[+p[1]-1]+" "+p[0];};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
var narrow=function(){return window.matchMedia("(max-width:640px)").matches;};
var charts={};
function mk(id){var el=document.getElementById(id);if(!el)return null;var c=echarts.init(el,null,{renderer:"canvas"});charts[id]=c;return c;}
window.addEventListener("resize",function(){Object.keys(charts).forEach(function(k){charts[k].resize();});});
function base(){return {animation:false,textStyle:{fontFamily:"Inter, system-ui, sans-serif",color:C.ink},
  grid:{left:narrow()?48:64,right:narrow()?12:24,top:28,bottom:narrow()?78:70,containLabel:false},
  tooltip:{trigger:"axis",confine:true,backgroundColor:"#fff",borderColor:C.line,textStyle:{color:C.ink,fontSize:12},extraCssText:"max-width:320px;white-space:normal;box-shadow:0 2px 8px rgba(11,31,58,.15)"}};}
var axisNum={type:"value",axisLabel:{color:C.mu,formatter:function(v){return v>=1e6?(v/1e6)+"M":v>=1e3?(v/1e3)+"k":v;}},splitLine:{lineStyle:{color:C.line}}};
function zoom(n,total){var s=total>n?Math.round(100*(1-n/total)):0;return [{type:"inside",start:s,end:100},{type:"slider",start:s,end:100,height:18,bottom:8,borderColor:C.line,fillerColor:"rgba(201,162,39,.18)",handleStyle:{color:C.gold}}];}

function seg(group,fn){var g=document.querySelector('[data-seg="'+group+'"]');if(!g)return;g.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;
  g.querySelectorAll("button").forEach(function(x){x.classList.toggle("on",x===b);x.setAttribute("aria-pressed",x===b?"true":"false");});fn(b.getAttribute("data-mode"));});}

function partialNote(m){ if(!m.partial) return ""; return m.current?" (partial: month in progress, to "+dlabel(m.to||"")+")":" (partial)"; }

/* ---------- Tier 2a: General Staff ---------- */
function gs(D){var c=mk("c-gs");if(!c)return;var G=D.genstaff;
  function monthly(){var ms=G.monthly;var o=base();
    o.xAxis={type:"category",data:ms.map(function(m){return mlabel(m.month)+(m.partial?"*":"");}),axisLabel:{color:C.mu}};
    o.yAxis=axisNum;o.dataZoom=zoom(narrow()?18:36,ms.length);
    o.tooltip.formatter=function(p){var m=ms[p[0].dataIndex];return "<b>"+mlabel(m.month)+"</b>"+esc(partialNote(m))+"<br>Claimed Russian casualties added: <b>"+fmt(m.value)+"</b><br><span style='color:#5b6678'>"+dlabel(m.from)+" → "+dlabel(m.to)+" ("+m.days+" days) · running total "+fmt(m.cum_end)+"</span><br><span style='color:#5b6678'>Ukrainian General Staff claim, unverified</span>";};
    o.series=[{type:"bar",name:"Claimed per month",data:ms.map(function(m){return {value:m.value,itemStyle:{color:m.partial?C.ruL:C.ru,borderColor:m.partial?C.ru:null,borderType:"dashed",borderWidth:m.partial?1:0}};}),barMaxWidth:26}];
    return o;}
  function cum(){var o=base();o.xAxis={type:"time",axisLabel:{color:C.mu}};o.yAxis=axisNum;o.dataZoom=zoom(1e9,1);
    o.tooltip.formatter=function(p){return "<b>"+dlabel(p[0].value[0])+"</b><br>Claimed cumulative Russian casualties: <b>"+fmt(p[0].value[1])+"</b>";};
    o.series=[{type:"line",showSymbol:false,data:G.daily,lineStyle:{color:C.ru,width:2},areaStyle:{color:"rgba(166,61,50,.08)"}}];return o;}
  function r7(){var o=base();o.xAxis={type:"time",axisLabel:{color:C.mu}};o.yAxis=axisNum;o.dataZoom=zoom(1e9,1);
    o.tooltip.formatter=function(p){return "<b>"+dlabel(p[0].value[0])+"</b><br>7-day average, claimed per day: <b>"+fmt(p[0].value[1])+"</b>";};
    o.series=[{type:"line",showSymbol:false,data:G.rolling7,lineStyle:{color:C.ru,width:1.5}}];return o;}
  var modes={monthly:monthly,cumulative:cum,rolling:r7};
  c.setOption(monthly(),true);seg("gs",function(m){c.setOption(modes[m](),true);});
  var L=G.latest, lm=G.monthly[G.monthly.length-1], pm=G.monthly[G.monthly.length-2];
  setText("gs-latest",fmt(L.cum)+" claimed (cumulative) as of "+dlabel(L.date)+". Last full month ("+mlabel(pm.month)+"): "+fmt(pm.value)+". "+mlabel(lm.month)+" so far: "+fmt(lm.value)+" in "+lm.days+" days.");
  var src=G.sources&&G.sources[L.date]; if(src){var a=document.getElementById("gs-src");if(a){a.href=src;a.hidden=false;}}
}
/* ---------- Tier 2b: Russian MoD ---------- */
function mod(D){var c=mk("c-mod");if(!c)return;var M=D.mod;
  function monthly(){var ms=M.monthly;var o=base();o.xAxis={type:"category",data:ms.map(function(m){return mlabel(m.month)+(m.partial?"*":"");}),axisLabel:{color:C.mu}};o.yAxis=axisNum;
    o.tooltip.formatter=function(p){var m=ms[p[0].dataIndex];return "<b>"+mlabel(m.month)+"</b>"+(m.partial?(m.current?" (partial: month in progress)":" (partial)"):"")+"<br>Sum of weekly MoD claims: <b>"+fmt(m.value)+"</b><br><span style='color:#5b6678'>"+m.weeks_found+" of "+m.weeks_expected+" weekly reports found"+(m.current?" so far":"")+"</span><br><span style='color:#5b6678'>Russian MoD claim, unverified</span>";};
    o.series=[{type:"bar",data:ms.map(function(m){return {value:m.value,itemStyle:{color:m.partial?C.uaL:C.ua,borderColor:m.partial?C.ua:null,borderType:"dashed",borderWidth:m.partial?1:0}};}),barMaxWidth:30}];return o;}
  function weekly(){var ws=M.weekly;var o=base();o.xAxis={type:"category",data:ws.map(function(w){return w.end.slice(5);}),axisLabel:{color:C.mu}};o.yAxis=axisNum;
    o.tooltip.formatter=function(p){var w=ws[p[0].dataIndex];return "<b>Week "+dlabel(w.start)+" – "+dlabel(w.end)+"</b><br>"+(w.value==null?"No report found (gap, not zero)":"Claimed: <b>"+fmt(w.value)+"</b>");};
    o.series=[{type:"bar",data:ws.map(function(w){return w.value;}),itemStyle:{color:C.ua},barMaxWidth:14}];return o;}
  var modes={monthly:monthly,weekly:weekly};c.setOption(monthly(),true);seg("mod",function(m){c.setOption(modes[m](),true);});
  var found=M.weekly.filter(function(w){return w.value!=null;});var lw=found[found.length-1];
  setText("mod-latest","Latest weekly claim: "+fmt(lw.value)+" for "+dlabel(lw.start)+" – "+dlabel(lw.end)+". "+found.length+" of "+M.weekly.length+" weekly reports in 2026 found so far.");
  var a=document.getElementById("mod-src");if(a&&lw.url){a.href=lw.url;a.hidden=false;}
}
/* ---------- dated points with optional ranges ---------- */
function pointsChart(id,groups,opts){var c=mk(id);if(!c)return;var o=base();o.tooltip={trigger:"item",confine:true,backgroundColor:"#fff",borderColor:C.line,textStyle:{color:C.ink,fontSize:12},extraCssText:"max-width:320px;white-space:normal",
  formatter:function(p){var d=p.data&&p.data.pt;if(!d)return "";var v=d.low!=null?fmt(d.low)+" – "+fmt(d.high)+(d.high_open?"+":""):fmt(d.value);
   return "<b>"+esc(d.label)+"</b><br>"+v+(d.measure==="casualties"?" (killed + wounded"+(d.id.indexOf("csis")===0?" + missing":"")+")":d.measure==="killed"?" killed":"")+"<br><span style='color:#5b6678'>"+(d.published&&d.published!==d.date?"as of "+dlabel(d.date)+", published "+dlabel(d.published):dlabel(d.date))+"</span>"+(p.data.delta?"<br><span style='color:#5b6678'>"+esc(p.data.delta)+"</span>":"")+"<br><span style='color:#5b6678'>"+esc(d.source)+"</span>";}};
  o.legend={bottom:narrow()?30:28,itemWidth:12,itemHeight:10,textStyle:{fontSize:narrow()?10:12,color:C.ink},type:"plain"};
  o.grid.bottom=narrow()?(40+22*groups.length):70; if(narrow()){o.legend.bottom=4;}
  o.xAxis={type:"time",min:opts.min||"2022-02-01",max:opts.max||"2027-01-31",axisLabel:{color:C.mu}};o.yAxis=axisNum;
  o.series=[];
  groups.forEach(function(g){var data=g.pts.map(function(d,i){var x={value:[d.date,d.value],pt:d};
      if(g.deltas&&i>0){var pr=g.pts[i-1];var days=(Date.parse(d.date)-Date.parse(pr.date))/864e5;x.delta="+"+fmt(d.value-pr.value)+" names since "+dlabel(pr.date)+" (≈"+fmt((d.value-pr.value)/(days/30.44))+" per month on average; not a monthly count)";}
      return x;});
    o.series.push({name:g.name,type:"scatter",symbol:g.symbol||"circle",symbolSize:g.size||11,itemStyle:{color:g.color,borderColor:"#fff",borderWidth:1},data:data,z:3,
      label:{show:!narrow()&&g.labels,position:g.labelPos||"top",formatter:function(p){return fmt(p.data.pt.value)+(p.data.pt.high_open?"+":"");},fontSize:10,color:g.color}});
    var rng=g.pts.filter(function(d){return d.low!=null;});
    if(rng.length) o.series.push({name:g.name,type:"custom",renderItem:function(params,api){var x=api.coord([api.value(0),api.value(1)]),y2=api.coord([api.value(0),api.value(2)]);var w=6;
        return {type:"group",children:[{type:"line",shape:{x1:x[0],y1:x[1],x2:x[0],y2:y2[1]},style:{stroke:g.color,lineWidth:2}},{type:"line",shape:{x1:x[0]-w,y1:x[1],x2:x[0]+w,y2:x[1]},style:{stroke:g.color,lineWidth:2}},{type:"line",shape:{x1:x[0]-w,y1:y2[1],x2:x[0]+w,y2:y2[1]},style:{stroke:g.color,lineWidth:2}}]};},
      encode:{x:0,y:[1,2]},data:rng.map(function(d){return {value:[d.date,d.low,d.high],pt:d};}),z:2,tooltip:{show:true}});
  });
  c.setOption(o,true);}

/* ---------- Primary: side-by-side monthly claims, 2026 ---------- */
function sbs(D){var c=mk("c-sbs");if(!c)return;var yr="2026";
  var gm={};D.genstaff.monthly.forEach(function(m){if(m.month.slice(0,4)===yr)gm[m.month]=m;});
  var mm={};D.mod.monthly.forEach(function(m){if(m.month.slice(0,4)===yr)mm[m.month]=m;});
  var months=[];for(var i=1;i<=12;i++){months.push(yr+"-"+(i<10?"0":"")+i);}
  var anyP=function(k){return (gm[k]&&gm[k].partial)||(mm[k]&&mm[k].partial);};
  var o=base();o.grid.top=40;
  o.legend={top:0,left:"center",itemWidth:12,itemHeight:10,textStyle:{fontSize:narrow()?10:12,color:C.ink},
    data:["Russian casualties claimed by Ukraine's General Staff","Ukrainian casualties claimed by Russia's MoD"]};
  if(narrow()){o.grid.top=58;o.legend.width="95%";}
  o.xAxis={type:"category",data:months.map(function(k){var p=k.split("-");return MON[+p[1]-1]+(anyP(k)?"*":"");}),axisLabel:{color:C.mu,interval:0,fontSize:narrow()?10:12,rotate:narrow()?50:0}};
  o.yAxis=axisNum;o.grid.bottom=narrow()?52:40;
  o.tooltip.formatter=function(p){var k=months[p[0].dataIndex];var g=gm[k],m=mm[k];var s="<b>"+mlabel(k)+"</b>";
    s+="<br><span style='color:"+C.ru+"'>&#9632;</span> Russian casualties claimed by Ukraine&#39;s General Staff: <b>"+(g?fmt(g.value):"no data")+"</b>";
    if(g)s+="<br><span style='color:#5b6678'>"+(g.partial?"Partial: ":"")+g.days+" of "+new Date(Date.UTC(+k.slice(0,4),+k.slice(5),0)).getUTCDate()+" days covered (to "+dlabel(g.to)+")</span>";
    s+="<br><span style='color:"+C.ua+"'>&#9632;</span> Ukrainian casualties claimed by Russia&#39;s MoD: <b>"+(m&&m.weeks_found?fmt(m.value):"no data")+"</b>";
    if(m)s+="<br><span style='color:#5b6678'>"+(m.partial?"Partial: ":"")+m.weeks_found+" of "+m.weeks_expected+" weekly reports"+(m.current?" (month in progress)":m.partial?" (missing weeks are left out, not filled)":"")+"</span>";
    return s+"<br><span style='color:#5b6678'>Each side&#39;s claim about the enemy, killed + wounded, unverified.</span>";};
  var bar=function(v,partial,col,colL){return v==null?null:{value:v,itemStyle:{color:partial?colL:col,borderColor:partial?col:null,borderType:"dashed",borderWidth:partial?1:0}};};
  o.series=[
    {name:"Russian casualties claimed by Ukraine's General Staff",type:"bar",barGap:"8%",barMaxWidth:24,itemStyle:{color:C.ru},
     data:months.map(function(k){var g=gm[k];return g?bar(g.value,g.partial,C.ru,C.ruL):null;})},
    {name:"Ukrainian casualties claimed by Russia's MoD",type:"bar",barMaxWidth:24,itemStyle:{color:C.ua},
     data:months.map(function(k){var m=mm[k];return m&&m.weeks_found?bar(m.value,m.partial,C.ua,C.uaL):null;})}];
  c.setOption(o,true);
  var pl=months.filter(anyP).map(function(k){var g=gm[k],m=mm[k],bits=[];
    if(g&&g.partial)bits.push("General Staff "+g.days+" days");
    if(m&&m.partial)bits.push("MoD "+m.weeks_found+"/"+m.weeks_expected+" weeks");
    return MON[+k.slice(5)-1]+" ("+bits.join(", ")+")";});
  setText("sbs-partial","* Partial months: "+pl.join("; ")+".");
}
function vsTable(P){var tb=document.getElementById("vs-rows");if(!tb)return;
  var g=function(id){return P.filter(function(d){return d.id===id;})[0];};
  var val=function(d){return d?(d.low!=null?fmt(d.low)+"–"+fmt(d.high):fmt(d.value)):"–";};
  var cell=function(d){return d?"<b>"+esc(val(d))+"</b><br><span class='muted small'>"+esc(dlabel(d.date))+" · <a href='"+esc(d.url)+"' rel='noopener' target='_blank'>"+esc(d.source.split(" (")[0])+"</a></span>":"<span class='muted small'>No comparable figure</span>";};
  var rows=[["Named military dead (confirmed minimum)","Killed",g("ual-2026-12"),g("mz-2026-12")],
    ["CSIS estimate (to June 2026)","Killed",g("csis-2026-06-uk"),g("csis-2026-06-rk")],
    ["Own government's stated total","Killed",g("zel-2026-02"),null],
    ["CSIS estimate (to June 2026)","Casualties (killed + wounded + missing)",g("csis-2026-06-uc"),g("csis-2026-06-rc")]];
  rows.forEach(function(r){var tr=document.createElement("tr");tr.innerHTML="<th scope='row'>"+esc(r[0])+"<br><span class='muted small'>"+esc(r[1])+"</span></th><td>"+cell(r[2])+"</td><td>"+cell(r[3])+"</td>";tb.appendChild(tr);});
}
function setText(id,t){var el=document.getElementById(id);if(el)el.textContent=t;}
function by(P,f){return P.filter(f).sort(function(a,b){return a.date<b.date?-1:1;});}

function sources(P){var tb=document.getElementById("src-rows");if(!tb)return;var TL={floor:"Named deaths (floor)",estimate_excess:"Statistical estimate",own_statement:"Own-side official statement",western:"Independent / Western estimate",enemy_claim:"Claim about the other side"};
  var MS={killed:"Killed",casualties:"Casualties (killed + wounded"+"…)",unspecified:"Unspecified 'losses'"};
  by(P,function(){return true;}).reverse().forEach(function(d){var tr=document.createElement("tr");
    var v=d.low!=null?fmt(d.low)+"–"+fmt(d.high)+(d.high_open?"+":""):fmt(d.value);
    tr.innerHTML="<td>"+esc(dlabel(d.date))+"</td><td>"+(d.side==="RU"?"Russia":"Ukraine")+"</td><td>"+esc(MS[d.measure]||d.measure)+"</td><td class='num'>"+esc(v)+"</td><td>"+esc(TL[d.tier]||d.tier)+"</td><td><a href='"+esc(d.url)+"' rel='noopener' target='_blank'>"+esc(d.source)+"</a>"+(d.note?"<br><span class='muted small'>"+esc(d.note)+"</span>":"")+"</td>";
    tb.appendChild(tr);});}

fetch("data/manpower.json",{cache:"no-cache"}).then(function(r){return r.json();}).then(function(D){
  var P=D.points;
  setText("gen",(D.generated||"").replace("T"," "));
  sbs(D);vsTable(P);
  gs(D);mod(D);
  pointsChart("c-floor",[
    {name:"Russia – named dead (Mediazona/BBC)",color:C.ru,pts:by(P,function(d){return d.tier==="floor"&&d.side==="RU";}),deltas:true,labels:true},
    {name:"Ukraine – named dead (UALosses)",color:C.ua,pts:by(P,function(d){return d.tier==="floor"&&d.side==="UA";}),labels:true,labelPos:"bottom"},
    {name:"Russia – probate/registry estimate (Mediazona/Meduza)",color:"#7a2e26",symbol:"diamond",size:13,pts:by(P,function(d){return d.tier==="estimate_excess";}),labels:true,labelPos:"right"}
  ],{min:"2025-06-01"});
  pointsChart("c-killed",[
    {name:"Russia – independent / Western estimates",color:C.ru,symbol:"triangle",pts:by(P,function(d){return d.tier==="western"&&d.side==="RU"&&d.measure==="killed";}),labels:true,labelPos:"left"},
    {name:"Ukraine – independent estimate (CSIS)",color:C.ua,symbol:"triangle",pts:by(P,function(d){return d.tier==="western"&&d.side==="UA"&&d.measure==="killed";}),labels:true,labelPos:"right"},
    {name:"Ukraine – President Zelensky's stated total",color:"#174477",symbol:"rect",size:10,pts:by(P,function(d){return d.tier==="own_statement"&&d.side==="UA";}),labels:true},
    {name:"Russia – Defence Minister Shoigu (2022)",color:"#7a2e26",symbol:"rect",size:10,pts:by(P,function(d){return d.tier==="own_statement"&&d.side==="RU";}),labels:true}
  ],{});
  pointsChart("c-cas",[
    {name:"Russia – independent / Western estimates",color:C.ru,symbol:"triangle",pts:by(P,function(d){return d.tier==="western"&&d.side==="RU"&&d.measure==="casualties";}),labels:true},
    {name:"Ukraine – independent estimate (CSIS)",color:C.ua,symbol:"triangle",pts:by(P,function(d){return d.tier==="western"&&d.side==="UA"&&d.measure==="casualties";}),labels:true,labelPos:"right"}
  ],{min:"2025-10-01"});
  var cl=document.getElementById("claims-totals");if(cl){by(P,function(d){return d.tier==="enemy_claim";}).forEach(function(d){var li=document.createElement("li");
    li.innerHTML="<b>"+esc(fmt(d.value))+"</b> – "+esc(d.label)+(d.period?" ("+esc(d.period)+")":"")+", "+esc(dlabel(d.published||d.date))+". <a href='"+esc(d.url)+"' rel='noopener' target='_blank'>"+esc(d.source)+"</a>"+(d.note?" <span class='muted'>"+esc(d.note)+"</span>":"");cl.appendChild(li);});}
  sources(P);
  // headline cards
  var f=function(t,s,m){return by(P,function(d){return d.tier===t&&d.side===s&&(!m||d.measure===m);}).pop();};
  var mz=f("floor","RU"),ul=f("floor","UA");
  setText("k-mz",fmt(mz.value));setText("k-mz-d","as of "+dlabel(mz.date));
  setText("k-ul",fmt(ul.value));setText("k-ul-d","read "+dlabel(ul.date));
  setText("k-gs",fmt(D.genstaff.latest.cum));setText("k-gs-d","as of "+dlabel(D.genstaff.latest.date));
  var lw=D.mod.weekly.filter(function(w){return w.value!=null;}).pop();setText("k-mod",fmt(lw.value));setText("k-mod-d","week to "+dlabel(lw.end));
}).catch(function(e){var el=document.getElementById("loaderr");if(el){el.hidden=false;}console.error(e);});
})();
