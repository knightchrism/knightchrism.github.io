/* Daily War Update - Daily drone & missile launches (Apache ECharts 5.6.0, self-hosted). Data: data.json */
(function(){
"use strict";
var C={dr:"#a63d32",ms:"#e08a3c",avg:"#1b2433",neut:"#2f7d4f",rate:"#2f7d4f",ru:"#a63d32",ua:"#2a64a8",ua2:"#8fb3de",
  mb:"#7a1f1a",mc:"#d0643b",mg:"#e3b23c",mo:"#8c8f99",wh:"#7a4a0c",ink:"#1b2433",mu:"#5b6678",line:"#e3e7ee",gold:"#c9a227"};
var MON=["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
var fmt=function(n){return n==null?"\u2013":Math.round(n).toLocaleString("en-US");};
var fmt1=function(n){return n==null?"\u2013":(Math.round(n*10)/10).toLocaleString("en-US");};
var dlabel=function(d){var p=d.split("-");return (+p[2])+" "+MON[+p[1]-1]+" "+p[0];};
var dshort=function(d){var p=d.split("-");return (+p[2])+" "+MON[+p[1]-1];};
var mlabel=function(m){var p=m.split("-");return MON[+p[1]-1]+" "+p[0];};
var esc=function(s){return String(s==null?"":s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});};
var narrow=function(){return window.matchMedia("(max-width:640px)").matches;};
var setText=function(id,t){var e=document.getElementById(id);if(e)e.textContent=t;};
var setHTML=function(id,h){var e=document.getElementById(id);if(e)e.innerHTML=h;};
var charts={};
function mk(id){var el=document.getElementById(id);if(!el)return null;var c=echarts.init(el,null,{renderer:"canvas"});charts[id]=c;return c;}
var rz;window.addEventListener("resize",function(){clearTimeout(rz);rz=setTimeout(function(){Object.keys(charts).forEach(function(k){charts[k].resize();});redrawAll();},150);});
var redraws=[];function redrawAll(){redraws.forEach(function(f){f();});}
function base(){var n=narrow();return {animation:false,textStyle:{fontFamily:"Inter, system-ui, sans-serif",color:C.ink},
  grid:{left:n?42:58,right:n?12:24,top:n?58:48,bottom:n?54:58,containLabel:false},
  legend:{top:0,left:0,type:"plain",itemGap:n?8:12,itemWidth:14,itemHeight:10,textStyle:{fontSize:n?11:12,color:C.ink}},
  tooltip:{trigger:"axis",confine:true,backgroundColor:"#fff",borderColor:C.line,textStyle:{color:C.ink,fontSize:12},extraCssText:"max-width:300px;white-space:normal;box-shadow:0 2px 8px rgba(11,31,58,.15)"}};}
function axisNum(name){return {type:"value",name:name||"",nameTextStyle:{color:C.mu,fontSize:11,align:"left"},axisLabel:{color:C.mu,fontSize:narrow()?10:11,formatter:function(v){return v>=1e3?(v/1e3)+"k":v;}},splitLine:{lineStyle:{color:C.line}}};}
function catAxis(labels){return {type:"category",data:labels,axisLabel:{color:C.mu,fontSize:narrow()?10:11,hideOverlap:true},axisTick:{alignWithLabel:true}};}
function zoomIn(){return [{type:"inside",start:0,end:100}];}
function seg(group,fn){var g=document.querySelector('[data-seg="'+group+'"]');if(!g)return;g.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;
  g.querySelectorAll("button").forEach(function(x){x.classList.toggle("on",x===b);x.setAttribute("aria-pressed",x===b?"true":"false");});fn(b.getAttribute("data-mode"));});}
function sliceRange(arr,mode){if(mode==="all")return arr;var n=+mode;return arr.slice(Math.max(0,arr.length-n));}
function uaTotal(u){if(!u||u.drones_launched==null)return null;return u.drones_launched+(u.missiles_launched_known_min||0);}
function roll7(vals){var out=[];for(var i=0;i<vals.length;i++){var s=0,k=0;for(var j=Math.max(0,i-6);j<=i;j++){if(vals[j]!=null){s+=vals[j];k++;}}out.push(k>=4?Math.round(s/k*10)/10:null);}return out;}
function srcLine(t){return "<br><span style='color:#5b6678'>"+t+"</span>";}

var D;
fetch("/geospatial/war-update/analysis/air-launches/data.json",{cache:"no-cache"}).then(function(r){if(!r.ok)throw new Error(r.status);return r.json();}).then(function(d){D=d;init();}).catch(function(e){console.error(e);var el=document.getElementById("loaderr");if(el)el.hidden=false;});

function init(){
  var g=new Date(D.generated_at);
  setText("gen",g.toLocaleString("en-US",{timeZone:"America/New_York",year:"numeric",month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}));
  kpis();chartDaily();chartMiss();chartSbs();chartMonth();logTable();coverage();deepStrike();
}

function kpis(){
  var S=D.summary,days=D.daily;
  var lu=null,lr=null;for(var i=days.length-1;i>=0;i--){if(!lu&&days[i].ua)lu=days[i];if(!lr&&days[i].ru)lr=days[i];if(lu&&lr)break;}
  if(lu){var u=lu.ua;var t=uaTotal(u);setText("k-ua-last",fmt(t)+(u.partial_missiles?"+":""));
    setHTML("k-ua-last-d","Night to "+esc(dlabel(lu.date))+": "+fmt(u.drones_launched)+" drones, "+(u.partial_missiles?"at least "+fmt(u.missiles_launched_known_min)+" missiles (some counts withheld)":fmt(u.missiles_launched)+" missiles")+"; "+fmt((u.drones_neutralized||0)+(u.missiles_neutralized||0))+" shot down or suppressed. <a href='"+esc(u.url)+"' rel='noopener' target='_blank'>Source</a>");}
  if(lr){var r=lr.ru;setText("k-ru-last",fmt(r.uav_claimed));
    setHTML("k-ru-last-d",esc(dlabel(lr.date))+", sum of "+r.urls.length+" post"+(r.urls.length>1?"s":"")+". <a href='"+esc(r.url)+"' rel='noopener' target='_blank'>Source</a>");}
  setText("k-ua-avg",fmt1(S.ua_avg7_drones+S.ua_avg7_missiles_known));
  setText("k-ua-avg-d",fmt1(S.ua_avg7_drones)+" drones + "+fmt1(S.ua_avg7_missiles_known)+" missiles (known counts) per night");
  setText("k-ru-avg",fmt1(S.ru_avg7_uav_claimed));setText("k-ru-avg-d","Claimed interceptions per day, not launches");
  var c=D.coverage.ua;setText("k-ua-tot",fmt(S.ua_total_drones));
  setText("k-ua-tot-d",dlabel(c.first)+" \u2013 "+dlabel(c.last)+" ("+c.days+" nights). Missiles: at least "+fmt(S.ua_total_missiles_known)+". Russian MoD claimed "+fmt(S.ru_total_uav_claimed)+" interceptions in the same period.");
  if(S.ua_peak){setText("k-ua-peak",fmt(S.ua_peak.drones+(S.ua_peak.missiles_known||0)));
    setHTML("k-ua-peak-d","Night to "+esc(dlabel(S.ua_peak.date))+": "+fmt(S.ua_peak.drones)+" drones + "+fmt(S.ua_peak.missiles_known)+" missiles. <a href='"+esc(S.ua_peak.url)+"' rel='noopener' target='_blank'>Source</a>"+(S.ru_peak?" Russian MoD&rsquo;s largest claimed day: "+fmt(S.ru_peak.uav_claimed)+" ("+esc(dlabel(S.ru_peak.date))+").":""));}
}

/* ---------- Graph 1: daily launches (UA AF) ---------- */
function chartDaily(){var c=mk("c-daily");if(!c)return;var range="90",ov="none";
  var all=D.daily;var avgAll=roll7(all.map(function(d){return uaTotal(d.ua);}));
  function draw(){var idx=[];for(var i=0;i<all.length;i++)idx.push(i);idx=sliceRange(idx,range);
    var rows=idx.map(function(i){return all[i];});var o=base();var n=narrow();
    o.xAxis=catAxis(rows.map(function(d){return dshort(d.date);}));
    o.yAxis=[axisNum("launched per night")];
    var series=[
      {name:"Strike drones",type:"bar",stack:"l",data:rows.map(function(d){return d.ua?d.ua.drones_launched:null;}),itemStyle:{color:C.dr},barMaxWidth:14,barCategoryGap:"20%"},
      {name:"Missiles (known counts)",type:"bar",stack:"l",data:rows.map(function(d){return d.ua?d.ua.missiles_launched_known_min:null;}),itemStyle:{color:C.ms},barMaxWidth:14},
      {name:"7-night average",type:"line",data:idx.map(function(i){return avgAll[i];}),showSymbol:false,lineStyle:{color:C.avg,width:2},itemStyle:{color:C.avg},connectNulls:false,z:5}];
    if(ov==="neut"){series.push({name:"Shot down / suppressed",type:"line",data:rows.map(function(d){return d.ua&&d.ua.drones_neutralized!=null?d.ua.drones_neutralized+(d.ua.missiles_neutralized||0):null;}),showSymbol:false,lineStyle:{color:C.neut,width:1.6,type:"dashed"},itemStyle:{color:C.neut},z:6});}
    if(ov==="rate"){o.yAxis.push({type:"value",min:0,max:100,name:n?"":"% shot down",nameTextStyle:{color:C.mu,fontSize:11},axisLabel:{color:C.mu,fontSize:n?10:11,formatter:"{value}%"},splitLine:{show:false}});o.grid.right=n?40:52;
      series.push({name:"Drones shot down / suppressed (%)",type:"line",yAxisIndex:1,data:rows.map(function(d){return d.ua&&d.ua.drones_launched&&d.ua.drones_neutralized!=null?Math.round(1000*d.ua.drones_neutralized/d.ua.drones_launched)/10:null;}),showSymbol:false,lineStyle:{color:C.rate,width:1.6},itemStyle:{color:C.rate},z:6});}
    o.series=series;o.dataZoom=zoomIn();if(n)o.grid.top=ov==="none"?72:86;
    o.tooltip.formatter=function(p){var d=rows[p[0].dataIndex];var u=d.ua;var h="<b>Night to "+dlabel(d.date)+"</b>";
      if(!u)return h+"<br>No Ukrainian Air Force summary found (gap, not zero).";
      h+="<br>Strike drones launched: <b>"+fmt(u.drones_launched)+"</b>"+(u.jet_drones!=null?" ("+fmt(u.jet_drones)+" jet)":"");
      h+="<br>Missiles launched: <b>"+(u.partial_missiles?"at least "+fmt(u.missiles_launched_known_min)+"</b> (some counts withheld)":fmt(u.missiles_launched)+"</b>");
      h+="<br>Shot down / suppressed: "+fmt(u.drones_neutralized)+" drones, "+fmt(u.missiles_neutralized)+" missiles";
      var a=avgAll[all.indexOf(d)];if(a!=null)h+="<br>7-night average: "+fmt1(a);
      return h+srcLine("Ukrainian Air Force report \u00b7 click a bar to open the post");};
    c.setOption(o,true);
  }
  c.on("click",function(p){var idx=[];for(var i=0;i<all.length;i++)idx.push(i);idx=sliceRange(idx,range);var d=all[idx[p.dataIndex]];if(d&&d.ua)window.open(d.ua.url,"_blank","noopener");});
  seg("r1",function(m){range=m;draw();});seg("o1",function(m){ov=m;draw();});draw();redraws.push(draw);
  var miss=D.coverage.ua.missing_dates;setText("daily-note",miss.length?"No Ukrainian Air Force summary was found for "+miss.map(dlabel).join(", ")+"; those nights are gaps, not zeros.":"");
}

/* ---------- Graph 2: missiles by class ---------- */
function isoWeek(ds){var d=new Date(ds+"T12:00:00Z");var day=(d.getUTCDay()+6)%7;d.setUTCDate(d.getUTCDate()-day);return d.toISOString().slice(0,10);}
function chartMiss(){var c=mk("c-miss");if(!c)return;var mode="week";var K=["ballistic","cruise","guided_air","other"];
  var NM={ballistic:"Ballistic",cruise:"Cruise",guided_air:"Guided air-launched",other:"Other"};var CL={ballistic:C.mb,cruise:C.mc,guided_air:C.mg,other:C.mo};
  var pr=D.partial_reporting_from;
  function groups(){var rows=D.daily;if(mode==="day")return rows.map(function(d){return {key:d.date,label:dshort(d.date),rows:[d]};});
    var m={},order=[];rows.forEach(function(d){var k=mode==="week"?isoWeek(d.date):d.date.slice(0,7);if(!m[k]){m[k]={key:k,label:mode==="week"?dshort(k):mlabel(k),rows:[]};order.push(k);}m[k].rows.push(d);});return order.map(function(k){return m[k];});}
  function draw(){var G=groups();var o=base();o.xAxis=catAxis(G.map(function(g){return g.label;}));o.yAxis=axisNum(mode==="day"?"missiles per night":mode==="week"?"missiles per week":"missiles per month");
    var withheld=G.map(function(g){var w=[];g.rows.forEach(function(d){if(d.ua&&d.ua.partial_missiles){K.forEach(function(k){if(d.ua[k]==null&&w.indexOf(k)<0)w.push(k);});}});return w;});
    var wn=G.map(function(g){return g.rows.filter(function(d){return d.ua&&d.ua.partial_missiles;}).length;});
    o.series=K.map(function(k){return {name:NM[k],type:"bar",stack:"m",barGap:"-100%",barWidth:"62%",barMaxWidth:mode==="day"?10:24,itemStyle:{color:CL[k]},
      data:G.map(function(g,gi){var s=0,any=false,allNull=true;g.rows.forEach(function(d){if(d.ua){if(d.ua[k]!=null){s+=d.ua[k];any=true;allNull=false;}}});if(mode==="day"&&allNull)return null;return any?s:(mode==="day"?null:0);})};});
    o.series.push({name:"Count withheld",type:"scatter",symbol:"circle",symbolSize:narrow()?7:9,itemStyle:{color:"rgba(0,0,0,0)",borderColor:C.wh,borderWidth:2},
      data:G.map(function(g,gi){if(!wn[gi])return null;var s=0;g.rows.forEach(function(d){if(d.ua)s+=d.ua.missiles_launched_known_min||0;});return s+(mode==="day"?1.5:mode==="week"?3:6);}),z:6});
    var startIdx=-1;for(var i=0;i<G.length;i++){var lastDate=G[i].rows[G[i].rows.length-1].date;if(lastDate>=pr){startIdx=i;break;}}
    if(startIdx>=0){var tot=G.map(function(g){var t=0;g.rows.forEach(function(d){if(d.ua)t+=d.ua.missiles_launched_known_min||0;});return t;});var ymax=Math.max.apply(null,tot)*1.12+2;
      o.series.unshift({name:"Counts withheld period",type:"bar",silent:true,barGap:"-100%",barWidth:"100%",z:0,itemStyle:{color:"rgba(201,162,39,.13)"},tooltip:{show:false},
        data:G.map(function(g,i){return i>=startIdx?ymax:null;}),
        markPoint:narrow()?undefined:{silent:true,symbol:"rect",symbolSize:1,label:{show:true,color:C.wh,fontSize:11,formatter:"Some counts withheld from Aug 2026"},data:[{coord:[Math.round((startIdx+G.length-1)/2),ymax*0.95]}]}});
      o.legend.data=K.map(function(k){return NM[k];}).concat(["Count withheld"]);}
    o.dataZoom=zoomIn();if(narrow())o.grid.top=80;
    o.tooltip.formatter=function(p){p=p.filter(function(x){return x.seriesName!=="Counts withheld period";});if(!p.length)return "";var gi=p[0].dataIndex;var g=G[gi];var h="<b>"+(mode==="day"?"Night to "+dlabel(g.key):mode==="week"?"Week of "+dlabel(g.key):mlabel(g.key))+"</b>";
      var nights=g.rows.filter(function(d){return d.ua;}).length;
      K.forEach(function(k){var s=0,nul=0;g.rows.forEach(function(d){if(d.ua){if(d.ua[k]==null)nul++;else s+=d.ua[k];}});h+="<br><span style='color:"+CL[k]+"'>\u25A0</span> "+NM[k]+": <b>"+(nul&&mode==="day"?"unreported":fmt(s))+"</b>"+(nul&&mode!=="day"?" + unreported on "+nul+" night"+(nul>1?"s":""):"");});
      if(wn[gi])h+="<br><span style='color:#7a4a0c'>Counts withheld on "+wn[gi]+" night"+(wn[gi]>1?"s":"")+": totals are lower bounds.</span>";
      if(mode!=="day")h+=srcLine(nights+" nightly reports in this "+(mode==="week"?"week":"month"));
      return h+srcLine("Ukrainian Air Force report");};
    c.setOption(o,true);}
  c.on("click",function(p){if(mode!=="day")return;var d=D.daily[p.dataIndex];if(d&&d.ua)window.open(d.ua.url,"_blank","noopener");});
  seg("g2",function(m){mode=m;draw();});draw();redraws.push(draw);
}

/* ---------- Graph 3: side by side ---------- */
function chartSbs(){var c=mk("c-sbs");if(!c)return;var range="90",val="day";
  var all=D.daily;var uaV=all.map(function(d){return uaTotal(d.ua);});var ruV=all.map(function(d){return d.ru?(d.ru.uav_claimed||0)+(d.ru.missiles_claimed||0):null;});
  var uaA=roll7(uaV),ruA=roll7(ruV);
  function draw(){var idx=[];for(var i=0;i<all.length;i++)idx.push(i);idx=sliceRange(idx,range);var o=base();
    var N1=narrow()?"UA Air Force: Russian launches (reported)":"Ukrainian Air Force: Russian launches (reported)",N2=narrow()?"RU MoD: Ukrainian drones intercepted (claimed)":"Russian MoD: Ukrainian drones/missiles intercepted (claimed)";
    o.xAxis=catAxis(idx.map(function(i){return dshort(all[i].date);}));o.yAxis=axisNum(val==="day"?"per day":"7-day average per day");
    if(val==="day"){o.series=[{name:N1,type:"bar",data:idx.map(function(i){return uaV[i];}),itemStyle:{color:C.ru},barMaxWidth:10,barGap:"10%"},
      {name:N2,type:"bar",data:idx.map(function(i){return ruV[i];}),itemStyle:{color:C.ua},barMaxWidth:10}];}
    else{o.series=[{name:N1,type:"line",data:idx.map(function(i){return uaA[i];}),showSymbol:false,lineStyle:{color:C.ru,width:2.2},itemStyle:{color:C.ru}},
      {name:N2,type:"line",data:idx.map(function(i){return ruA[i];}),showSymbol:false,lineStyle:{color:C.ua,width:2.2},itemStyle:{color:C.ua}}];}
    o.dataZoom=zoomIn();if(narrow())o.grid.top=78;
    o.tooltip.formatter=function(p){var i=idx[p[0].dataIndex];var d=all[i];var h="<b>"+dlabel(d.date)+"</b>";
      if(val==="day"){h+="<br><span style='color:"+C.ru+"'>\u25A0</span> Russian launches reported by Ukraine: <b>"+(d.ua?fmt(uaV[i])+(d.ua.partial_missiles?"+":""):"no report")+"</b>";
        h+="<br><span style='color:"+C.ua+"'>\u25A0</span> Interceptions claimed by Russia: <b>"+(d.ru?fmt(ruV[i]):"no report")+"</b>"+(d.ru&&d.ru.missiles_claimed?" (incl. "+fmt(d.ru.missiles_claimed)+" missiles)":"");}
      else{h+="<br>7-day average, reported Russian launches: <b>"+fmt1(uaA[i])+"</b><br>7-day average, claimed interceptions: <b>"+fmt1(ruA[i])+"</b>";}
      return h+srcLine("Different measures: reported launches vs claimed interceptions. Not comparable one-to-one.");};
    c.setOption(o,true);}
  seg("r3",function(m){range=m;draw();});seg("v3",function(m){val=m;draw();});draw();redraws.push(draw);
}

/* ---------- Graph 4: monthly ---------- */
function chartMonth(){var c=mk("c-month");if(!c)return;var M=D.monthly;
  function draw(){var o=base();o.xAxis=catAxis(M.map(function(m){return mlabel(m.month).replace(" 20"," \u2019")+(m.in_progress?"*":"");}));o.yAxis=axisNum("per month");
    o.series=[{name:"Drones launched (UA AF, reported)",type:"bar",stack:"ua",data:M.map(function(m){return m.ua_drones_launched;}),itemStyle:{color:C.dr},barMaxWidth:26},
      {name:"Missiles launched (UA AF, known counts)",type:"bar",stack:"ua",data:M.map(function(m){return m.ua_missiles_launched_known;}),itemStyle:{color:C.ms},barMaxWidth:26},
      {name:"Drones intercepted (RU MoD, claimed)",type:"bar",stack:"ru",data:M.map(function(m){return m.ru_uav_claimed;}),itemStyle:{color:C.ua},barMaxWidth:26},
      {name:"Missiles intercepted (RU MoD, claimed)",type:"bar",stack:"ru",data:M.map(function(m){return m.ru_missiles_claimed;}),itemStyle:{color:C.ua2},barMaxWidth:26}];
    o.tooltip.formatter=function(p){var m=M[p[0].dataIndex];var h="<b>"+mlabel(m.month)+"</b>"+(m.in_progress?" (month in progress)":"");
      h+="<br><b>Ukrainian Air Force, reported launches</b> ("+m.ua_days+" of "+m.days_in_month+" nights)<br>Drones: <b>"+fmt(m.ua_drones_launched)+"</b> \u00b7 Missiles: <b>"+(m.ua_partial_days?"at least ":"")+fmt(m.ua_missiles_launched_known)+"</b>";
      if(m.ua_partial_days)h+="<br><span style='color:#7a4a0c'>Missile counts withheld on "+m.ua_partial_days+" night"+(m.ua_partial_days>1?"s":"")+"</span>";
      h+="<br><b>Russian MoD, claimed interceptions</b> ("+m.ru_days+" of "+m.days_in_month+" days)<br>Drones: <b>"+fmt(m.ru_uav_claimed)+"</b>"+(m.ru_missiles_claimed?" \u00b7 Missiles: <b>"+fmt(m.ru_missiles_claimed)+"</b>":"");
      return h;};
    o.grid.bottom=narrow()?40:44;if(narrow())o.grid.top=110;c.setOption(o,true);}
  draw();redraws.push(draw);
  var last=M[M.length-1];setText("month-note",(last&&last.in_progress?"* "+mlabel(last.month)+" is still in progress. ":"")+"Missile totals for months from August 2026 are lower bounds, because some counts were withheld.");
}

/* ---------- Source log ---------- */
function logTable(){var tb=document.getElementById("log-rows");if(!tb)return;var PAGE=60,shown=PAGE;
  var rows=[];D.daily.slice().reverse().forEach(function(d){if(d.ua)rows.push({date:d.date,side:"ua",d:d.ua});if(d.ru)rows.push({date:d.date,side:"ru",d:d.ru});});
  var ms={};rows.forEach(function(r){ms[r.date.slice(0,7)]=1;});var fm=document.getElementById("f-month");
  Object.keys(ms).sort().reverse().forEach(function(m){var op=document.createElement("option");op.value=m;op.textContent=mlabel(m);fm.appendChild(op);});
  var NM={ballistic:"ballistic",cruise:"cruise",guided_air:"guided air",other:"other"};
  function rowHTML(r){var d=r.d;var link,drones,miss,note;
    if(r.side==="ua"){drones=fmt(d.drones_launched)+" <span class='muted'>/ "+fmt(d.drones_neutralized)+"</span>";
      miss=(d.partial_missiles?"\u2265 "+fmt(d.missiles_launched_known_min):fmt(d.missiles_launched))+" <span class='muted'>/ "+fmt(d.missiles_neutralized)+"</span>";
      var parts=[];["ballistic","cruise","guided_air","other"].forEach(function(k){if(d[k]==null)parts.push("<span class='wh'>"+NM[k]+": unreported</span>");else if(d[k])parts.push(NM[k]+" "+d[k]);});
      note=(parts.join(", ")||"no missiles reported");
      link="<a href='"+esc(d.url)+"' rel='noopener' target='_blank'>"+esc(d.url.replace("https://",""))+"</a>";}
    else{drones=fmt(d.uav_claimed)+" <span class='muted'>claimed</span>";miss=d.missiles_claimed==null?"<span class='muted'>not stated</span>":fmt(d.missiles_claimed)+" <span class='muted'>claimed</span>";
      var md=d.missile_detail||{};var mp=Object.keys(md).map(function(k){return k.replace(/_/g," ")+" "+md[k];});
      note=d.communiques.map(function(c){return (c[0]==="night"?"night":c[0]==="day"?"day":(c[1]?c[1].replace("-","\u2013")+" MSK":"update"))+" "+fmt(c[2]);}).join(" + ")+(mp.length?"; "+mp.join(", "):"")+"; over "+d.regions_n+" named regions";
      link=d.urls.map(function(u){return "<a href='"+esc(u)+"' rel='noopener' target='_blank'>"+esc(u.replace("https://",""))+"</a>";}).join("<br>");}
    return "<tr><td class='src'>"+esc(r.date)+"</td><td><span class='tag "+r.side+"'>"+(r.side==="ua"?"UA Air Force \u00b7 reported":"RU MoD \u00b7 claimed")+"</span></td><td class='num'>"+drones+"</td><td class='num'>"+miss+"</td><td class='note'>"+note+"</td><td>"+link+"</td></tr>";}
  function filt(){var s=document.getElementById("f-side").value,m=fm.value,q=document.getElementById("f-q").value.trim(),p=document.getElementById("f-partial").checked;
    return rows.filter(function(r){if(s!=="all"&&r.side!==s)return false;if(m!=="all"&&r.date.slice(0,7)!==m)return false;if(q&&r.date.indexOf(q)<0&&dlabel(r.date).toLowerCase().indexOf(q.toLowerCase())<0)return false;if(p&&!(r.side==="ua"&&r.d.partial_missiles))return false;return true;});}
  function draw(){var f=filt();tb.innerHTML=f.slice(0,shown).map(rowHTML).join("")||"<tr><td colspan='6'>No rows match.</td></tr>";
    setText("log-count","Showing "+Math.min(shown,f.length)+" of "+f.length+" rows. Drones and missiles for the Ukrainian Air Force are launched / shot down or suppressed; for the Russian MoD, claimed interceptions.");
    var b=document.getElementById("log-more");b.hidden=f.length<=shown;}
  ["f-side","f-month","f-partial"].forEach(function(id){document.getElementById(id).addEventListener("change",function(){shown=PAGE;draw();});});
  document.getElementById("f-q").addEventListener("input",function(){shown=PAGE;draw();});
  document.getElementById("log-more").addEventListener("click",function(){shown+=PAGE;draw();});
  draw();
}
function coverage(){var u=D.coverage.ua,r=D.coverage.ru;
  setText("cov-note","Coverage: Ukrainian Air Force "+dlabel(u.first)+" \u2013 "+dlabel(u.last)+", "+u.days+" nights"+(u.missing_dates.length?" (no summary found: "+u.missing_dates.map(dlabel).join(", ")+")":"")+". Russian MoD "+dlabel(r.first)+" \u2013 "+dlabel(r.last)+", "+r.days+" days"+(r.missing_dates.length?" (no duty air-defence post found: "+r.missing_dates.map(dlabel).join(", ")+")":"")+".");}

/* ---------- Episodic: Ukrainian deep-strike missile events ---------- */
var DSC=["#5b3f8c","#2f7d6e","#b0782a","#3d6fb0","#9c3d6b","#6b7a2a","#7d8694","#2b3547"];
function dsColor(sys){var S=D.deep_strike.systems;var i=S.indexOf(sys);return DSC[(i<0?S.length:i)%DSC.length];}
function deepStrike(){var X=D.deep_strike;if(!X||!X.events||!X.events.length){var s=document.getElementById("ua-missiles");if(s)s.hidden=true;return;}
  var E=X.events;setText("ds-n",fmt(E.length));
  setText("ds-n-d",dlabel(X.first)+" \u2013 "+dlabel(X.last)+"; "+X.systems.length+" missile system"+(X.systems.length>1?"s":"")+" named");
  var top=X.systems[0];setText("ds-top",top);setText("ds-top-l",fmt(X.by_system[top])+" of "+fmt(E.length)+" events");
  setText("ds-top-d",X.systems.map(function(s){return s+" "+X.by_system[s];}).join(" \u00b7 "));
  var L=E[E.length-1];setText("ds-last",dshort(L.event_date));setText("ds-last-l",L.weapon_system+" \u00b7 "+L.claimant);
  setHTML("ds-last-d",esc(L.target_description||L.target_region||"")+". <a href='"+esc(L.source_url)+"' rel='noopener' target='_blank'>Source</a>");
  dsMonth();dsTime();dsTable();redraws.push(function(){dsMonth();dsTime();});}
function dsMonth(){var c=charts["c-ds-month"]||mk("c-ds-month");if(!c)return;var X=D.deep_strike,n=narrow();
  var months=[];var a=X.by_month.length?X.by_month[0].month:null;var BM={};X.by_month.forEach(function(r){BM[r.month]=r;});
  if(a){var y=+a.slice(0,4),m=+a.slice(5,7),last=X.by_month[X.by_month.length-1].month;while(true){var k=y+"-"+(m<10?"0":"")+m;months.push(k);if(k>=last)break;m++;if(m>12){m=1;y++;}}}
  var o=base();o.grid.top=n?(X.systems.length>3?78:58):48;o.legend.data=X.systems;
  o.tooltip.trigger="axis";o.tooltip.axisPointer={type:"shadow"};
  o.tooltip.formatter=function(ps){var t=0;ps.forEach(function(p){t+=p.value||0;});return "<b>"+esc(ps[0].axisValueLabel)+"</b>: "+t+" event"+(t===1?"":"s")+"<br>"+ps.filter(function(p){return p.value;}).map(function(p){return p.marker+esc(p.seriesName)+": "+p.value;}).join("<br>");};
  o.xAxis={type:"category",data:months.map(mlabel),axisLabel:{color:C.mu,fontSize:n?10:11,interval:n?1:0,formatter:function(v){return v.split(" ")[0];}},axisLine:{lineStyle:{color:C.line}},axisTick:{show:false}};
  o.yAxis=axisNum("Events");o.yAxis.minInterval=1;
  o.series=X.systems.map(function(s){return {name:s,type:"bar",stack:"ds",barMaxWidth:34,itemStyle:{color:dsColor(s)},data:months.map(function(k){return BM[k]?BM[k][s]||0:0;}),emphasis:{focus:"series"}};});
  c.setOption(o,true);}
function dsTime(){var c=charts["c-ds-time"]||mk("c-ds-time");if(!c)return;var X=D.deep_strike,n=narrow();var S=X.systems;
  var o=base();o.legend.show=false;o.grid.left=n?96:130;o.grid.top=12;o.grid.bottom=n?40:44;o.grid.right=n?14:28;
  o.tooltip={trigger:"item",confine:true,backgroundColor:"#fff",borderColor:C.line,textStyle:{color:C.ink,fontSize:12},extraCssText:"max-width:300px;white-space:normal;box-shadow:0 2px 8px rgba(11,31,58,.15)",
    formatter:function(p){var e=p.data.e;return "<b>"+esc(dlabel(e.event_date))+"</b> \u00b7 "+esc(e.weapon_system)+(e.reported_count!=null?" \u00d7 "+e.reported_count:"")+"<br>"+esc(e.target_description||"")+(e.target_region?" ("+esc(e.target_region)+")":"")+"<br><span style='color:#5b6678'>Claimant: "+esc(e.claimant)+"</span>";}};
  var y0=new Date(X.first.slice(0,4)+"-01-01T00:00:00Z").getTime();var y1=new Date(X.last.slice(0,7)+"-01T00:00:00Z");y1.setUTCMonth(y1.getUTCMonth()+1);
  o.xAxis={type:"time",min:y0,max:y1.getTime(),axisLabel:{color:C.mu,fontSize:n?10:11,formatter:function(v){var d=new Date(v);return MON[d.getUTCMonth()];}},splitNumber:n?6:12,splitLine:{show:true,lineStyle:{color:C.line}},axisLine:{lineStyle:{color:C.line}}};
  o.yAxis={type:"category",data:S,inverse:true,axisLabel:{color:C.ink,fontSize:n?10:12,width:n?88:120,overflow:"break"},axisTick:{show:false},axisLine:{lineStyle:{color:C.line}}};
  var cnt={};
  o.series=[{type:"scatter",data:X.events.map(function(e){var key=e.weapon_system+e.event_date;cnt[key]=(cnt[key]||0)+1;
      return {value:[new Date(e.event_date+"T12:00:00Z").getTime(),e.weapon_system],e:e,symbolSize:e.reported_count!=null?Math.min(22,10+Math.sqrt(e.reported_count)*3):9,
        itemStyle:{color:dsColor(e.weapon_system),opacity:.8,borderColor:"#fff",borderWidth:1}};}),
    emphasis:{scale:1.4}}];
  c.setOption(o,true);
  if(!c.__dsClick){c.__dsClick=1;c.on("click",function(p){if(p.data&&p.data.e)window.open(p.data.e.source_url,"_blank","noopener");});}}
function dsTable(){var tb=document.getElementById("ds-rows");if(!tb)return;var DPAGE=20,dshown=DPAGE;var more=document.getElementById("ds-more");var E=D.deep_strike.events.slice().reverse();
  var fs=document.getElementById("ds-f-sys"),fc=document.getElementById("ds-f-cl"),fm=document.getElementById("ds-f-month"),fq=document.getElementById("ds-f-q");
  function opts(sel,vals,lab){vals.forEach(function(v){var op=document.createElement("option");op.value=v;op.textContent=lab?lab(v):v;sel.appendChild(op);});}
  var uniq=function(f){var o={};E.forEach(function(e){o[f(e)]=1;});return Object.keys(o);};
  opts(fs,D.deep_strike.systems);opts(fc,uniq(function(e){return e.claimant;}).sort());opts(fm,uniq(function(e){return e.event_date.slice(0,7);}).sort().reverse(),mlabel);
  function host(u){try{return new URL(u).hostname.replace(/^www\./,"");}catch(_){return "source";}}
  function row(e){return "<tr><td class='src'>"+esc(e.event_date)+"</td><td><span class='tag ds' style='border-left:4px solid "+dsColor(e.weapon_system)+"'>"+esc(e.weapon_system)+"</span></td><td class='num'>"+(e.reported_count==null?"<span class='muted'>not stated</span>":fmt(e.reported_count))+"</td><td class='note'>"+esc(e.target_description||"")+(e.target_region?"<br><span class='muted'>"+esc(e.target_region)+"</span>":"")+"</td><td class='note'>"+esc(e.claimant)+"</td><td class='note'>"+esc(e.notes||"")+"</td><td><a href='"+esc(e.source_url)+"' rel='noopener' target='_blank'>"+esc(e.source_name||host(e.source_url))+"</a></td></tr>";}
  function draw(){var s=fs.value,cl=fc.value,m=fm.value,q=fq.value.trim().toLowerCase();
    var f=E.filter(function(e){if(s!=="all"&&e.weapon_system!==s)return false;if(cl!=="all"&&e.claimant!==cl)return false;if(m!=="all"&&e.event_date.slice(0,7)!==m)return false;
      if(q&&[e.event_date,dlabel(e.event_date),e.target_region,e.target_description,e.notes,e.weapon_system].join(" ").toLowerCase().indexOf(q)<0)return false;return true;});
    tb.innerHTML=f.slice(0,dshown).map(row).join("")||"<tr><td colspan='7'>No events match.</td></tr>";
    setText("ds-count",(f.length>dshown?"Showing "+dshown+" of "+f.length+" matching":"Showing "+f.length+" of "+E.length)+" reported events.");if(more){more.hidden=f.length<=dshown;more.style.display=more.hidden?"none":"";}}
  [fs,fc,fm].forEach(function(x){x.addEventListener("change",function(){dshown=DPAGE;draw();});});fq.addEventListener("input",function(){dshown=DPAGE;draw();});
  if(more)more.addEventListener("click",function(){dshown+=DPAGE;draw();});draw();}
})();
