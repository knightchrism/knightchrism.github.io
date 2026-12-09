/* Analytics view. Every number is computed in the browser from window.FCA (data/analytics.js),
   which is built from the pipeline's own outputs. Nothing here is typed in by hand. */
(function(){
var FCA,C,M,charts={},built=false,loading=false;
var CO={'Duval':'#0b1f3a','St. Johns':'#c9a227','Flagler':'#1e5aa8','Volusia':'#8a94a6'};
var RED='#c8102e',PINK='#e8838f',BLUE='#1e5aa8',NAVY='#0b1f3a',GOLD='#c9a227',MUTED='#5b6678';
var FONT='Inter, Arial, sans-serif';
var $=function(id){return document.getElementById(id)};
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function nf(x,d){return Number(x).toLocaleString('en-US',{maximumFractionDigits:d||0,minimumFractionDigits:d||0})}
function ac(x){ // rounded acres, approximate for big numbers
  if(x>=1000)return '~'+nf(Math.round(x/100)*100);
  if(x>=100)return '~'+nf(Math.round(x/10)*10);
  return nf(Math.round(x));
}
function pc(x,d){return nf(x,d==null?1:d)+'%'}
function sum(a,f){return a.reduce(function(s,c){return s+f(c)},0)}
function rank(a){var idx=a.map(function(v,i){return[v,i]}).sort(function(p,q){return p[0]-q[0]}),r=[];idx.forEach(function(p,k){r[p[1]]=k+1});return r}
function pearson(x,y){var n=x.length,mx=sum(x,function(v){return v})/n,my=sum(y,function(v){return v})/n,sxy=0,sxx=0,syy=0;for(var i=0;i<n;i++){sxy+=(x[i]-mx)*(y[i]-my);sxx+=(x[i]-mx)*(x[i]-mx);syy+=(y[i]-my)*(y[i]-my)}return sxy/Math.sqrt(sxx*syy)}
function take(id,html){var e=$(id);if(e)e.innerHTML=html}
function pctAna(c){return 100*c.g2b/c.ana_ac}
function pctGreen(c){return 100*c.g2b/c.green0}
function vegShare(c,k){return 100*c[k]/c.ana_ac}
function base(){return{textStyle:{fontFamily:FONT,color:NAVY},animationDuration:700,animationEasing:'cubicOut',
  tooltip:{confine:true,backgroundColor:'#fff',borderColor:NAVY,borderWidth:1.5,padding:[8,10],textStyle:{color:'#1b2433',fontFamily:FONT,fontSize:13}}}}
function mk(id,opt){var el=$(id);if(!el)return;var ch=echarts.init(el,null,{renderer:'canvas'});ch.setOption(opt);charts[id]=ch;return ch}
function seg(id,opts,def,cb){
  var el=$(id);el.innerHTML='';
  opts.forEach(function(o){var b=document.createElement('button');b.type='button';b.textContent=o[1];b.setAttribute('data-k',o[0]);
    if(o[0]===def)b.className='on';b.setAttribute('aria-pressed',o[0]===def);
    b.onclick=function(){[].forEach.call(el.children,function(x){x.className='';x.setAttribute('aria-pressed','false')});b.className='on';b.setAttribute('aria-pressed','true');cb(o[0])};el.appendChild(b)});
  cb(def);
}
function small(){return window.innerWidth<700}

/* ---------- KPI tiles ---------- */
function kpis(){
  var tot=sum(C,function(c){return c.g2b}),ana=sum(C,function(c){return c.ana_ac}),g0=sum(C,function(c){return c.green0}),
  top=C.slice().sort(function(a,b){return b.g2b-a.g2b})[0];
  var t=[[ac(tot),'acres turned from green to built or bare, 2017-18 to 2025-26'],
    [pc(100*tot/ana),'of the '+nf(Math.round(ana/1000))+'k acres analysed across '+M.n+' places'],
    [pc(100*tot/g0),'of the land that was vegetated at the start (NDVI &ge; '+M.green_ndvi.toFixed(2)+')'],
    [nf(Math.round(100*top.g2b/tot))+'%','of all that change sits in one place: '+esc(top.city)],
    [String(M.n),'places measured in '+Object.keys(CO).length+' counties; '+M.excluded.length+' more left out on purpose']];
  $('anKpis').innerHTML=t.map(function(k){return '<div class="an-kpi"><b>'+k[0]+'</b><span>'+k[1]+'</span></div>'}).join('');
}

/* ---------- 1. Ranked bars ---------- */
function ranked(){
  var defs={acres:{f:function(c){return c.g2b},lab:function(v){return ac(v)},ax:'Acres green to built/bare'},
    ana:{f:pctAna,lab:function(v){return pc(v)},ax:'% of analysed land'},
    green:{f:pctGreen,lab:function(v){return pc(v)},ax:'% of land that was vegetated in 2017-18'}};
  var ch=mk('cRank',{});
  function draw(k){
    var d=defs[k],a=C.slice().sort(function(p,q){return d.f(q)-d.f(p)});
    ch.setOption({
      grid:{left:small()?4:8,right:small()?56:70,top:8,bottom:28,containLabel:true},
      tooltip:Object.assign(base().tooltip,{trigger:'axis',axisPointer:{type:'shadow'},formatter:function(p){var c=a[p[0].dataIndex];
        return '<b>'+esc(c.city)+'</b> ('+esc(c.county)+')<br>'+ac(c.g2b)+' acres &middot; '+pc(pctAna(c),2)+' of analysed land<br>'+pc(pctGreen(c),2)+' of its start-of-period vegetated land'}}),
      xAxis:{type:'value',name:d.ax,nameLocation:'middle',nameGap:24,nameTextStyle:{color:MUTED,fontSize:12},axisLabel:{color:MUTED},splitLine:{lineStyle:{color:'#e6e9ee'}}},
      yAxis:{type:'category',inverse:true,data:a.map(function(c){return c.city}),axisTick:{show:false},axisLine:{lineStyle:{color:NAVY}},axisLabel:{color:'#1b2433',fontSize:small()?11:12.5,interval:0}},
      series:[{type:'bar',barWidth:'62%',data:a.map(function(c){return{value:d.f(c),itemStyle:{color:CO[c.county]}}}),
        label:{show:true,position:'right',color:NAVY,fontWeight:600,fontSize:12,formatter:function(p){return d.lab(p.value)}}}]
    },true);
    var r=a[0];
    var byG=C.slice().sort(function(p,q){return pctGreen(q)-pctGreen(p)});
    take('tkRank','<b>'+esc(C.slice().sort(function(p,q){return q.g2b-p.g2b})[0].city)+'</b> converted the most land by far ('+ac(C.slice().sort(function(p,q){return q.g2b-p.g2b})[0].g2b)+' acres). '+
      'Measured against the green land each place started with, <b>'+esc(byG[0].city)+'</b> ('+pc(pctGreen(byG[0]))+') and <b>'+esc(byG[1].city)+'</b> ('+pc(pctGreen(byG[1]))+') lead, followed by '+esc(byG[2].city)+' ('+pc(pctGreen(byG[2]))+').');
  }
  seg('sRank',[['acres','Acres'],['ana','% of analysed land'],['green','% of green land']],'acres',draw);
}

/* ---------- 2. Treemap ---------- */
function treemap(){
  var tot=sum(C,function(c){return c.g2b}),a=C.filter(function(c){return c.g2b>=0.5}).sort(function(p,q){return q.g2b-p.g2b});
  mk('cTree',{textStyle:base().textStyle,
    tooltip:Object.assign(base().tooltip,{formatter:function(p){return '<b>'+esc(p.name)+'</b><br>'+ac(p.value)+' acres &middot; '+pc(100*p.value/tot)+' of all change'}}),
    series:[{type:'treemap',roam:false,nodeClick:false,breadcrumb:{show:false},top:4,left:4,right:4,bottom:4,squareRatio:1.1,
      itemStyle:{borderColor:'#fff',borderWidth:2,gapWidth:1},
      label:{show:true,color:'#fff',fontFamily:FONT,fontWeight:600,fontSize:small()?11:13,overflow:'truncate',formatter:function(p){return p.name+'\n'+pc(100*p.value/tot,p.value/tot>0.02?0:1)}},
      data:a.map(function(c){return{name:c.city,value:c.g2b,itemStyle:{color:CO[c.county]},label:{color:c.county==='St. Johns'||c.county==='Volusia'?NAVY:'#fff'}}})}]});
  var s=a.map(function(c){return c.g2b/tot}),small1=a.filter(function(c){return c.g2b/tot<0.01}).length;
  take('tkTree','<b>'+esc(a[0].city)+'</b> holds '+pc(100*s[0],0)+' of the corridor total. The top three places together hold '+pc(100*(s[0]+s[1]+s[2]),0)+'; '+small1+' of '+C.length+' places each hold under 1%.');
}

/* ---------- 3. Change types ---------- */
function types(){
  var ch=mk('cTypes',{});
  function draw(k){
    var pct=k==='pct',a=C.slice().sort(function(p,q){return q.g2b-p.g2b});
    function v(c,w){var x=w==='g'?c.g2b:w==='o'?c.vl-c.g2b:-c.b2g;return pct?100*x/c.ana_ac:x}
    ch.setOption({
      legend:{top:0,left:0,itemWidth:12,itemHeight:12,textStyle:{color:'#1b2433',fontSize:12},data:['Green to built/bare','Other vegetation loss','Built/bare to green']},
      grid:{left:6,right:16,top:small()?64:40,bottom:30,containLabel:true},
      tooltip:Object.assign(base().tooltip,{trigger:'axis',axisPointer:{type:'shadow'},formatter:function(p){var c=a[p[0].dataIndex];
        return '<b>'+esc(c.city)+'</b><br><span style="color:'+RED+'">&#9632;</span> Green to built/bare: '+ac(c.g2b)+' ac<br><span style="color:'+PINK+'">&#9632;</span> Other vegetation loss: '+ac(c.vl-c.g2b)+' ac<br><span style="color:'+BLUE+'">&#9632;</span> Built/bare to green: '+ac(c.b2g)+' ac'}}),
      xAxis:{type:'value',axisLabel:{color:MUTED,formatter:function(x){return pct?Math.abs(x)+'%':nf(Math.abs(x))}},splitLine:{lineStyle:{color:'#e6e9ee'}},name:small()?(pct?'% of analysed land':'Acres'):(pct?'% of analysed land (left: regrowth, right: loss)':'Acres (left: regrowth, right: loss)'),nameLocation:'middle',nameGap:26,nameTextStyle:{color:MUTED,fontSize:12}},
      yAxis:{type:'category',inverse:true,data:a.map(function(c){return c.city}),axisTick:{show:false},axisLine:{lineStyle:{color:NAVY}},axisLabel:{color:'#1b2433',fontSize:small()?11:12,interval:0}},
      series:[{name:'Green to built/bare',type:'bar',stack:'p',barWidth:'60%',data:a.map(function(c){return v(c,'g')}),itemStyle:{color:RED}},
        {name:'Other vegetation loss',type:'bar',stack:'p',data:a.map(function(c){return v(c,'o')}),itemStyle:{color:PINK}},
        {name:'Built/bare to green',type:'bar',stack:'n',data:a.map(function(c){return v(c,'b')}),itemStyle:{color:BLUE}}]
    },true);
  }
  seg('sTypes',[['pct','% of analysed land'],['ac','Acres']],'pct',draw);
  var big=C.filter(function(c){return c.g2b>=100}),best=big.slice().sort(function(p,q){return (q.vl-q.g2b)/q.g2b-(p.vl-p.g2b)/p.g2b})[0],
    regrow=big.filter(function(c){return c.b2g>c.g2b});
  take('tkTypes','<b>Most vegetation loss is not new buildings.</b> In '+esc(best.city)+', other vegetation loss ('+ac(best.vl-best.g2b)+' acres) is '+nf((best.vl-best.g2b)/best.g2b,1)+'&times; the area that turned built or bare ('+ac(best.g2b)+'). '+
    'That pattern fits timber harvest and clearing, which the satellite cannot separate from construction.'+
    (regrow.length?' '+regrow.map(function(c){return '<b>'+esc(c.city)+'</b> regrew more ('+ac(c.b2g)+' acres) than it lost to built or bare ('+ac(c.g2b)+')'}).join('; ')+'. That is consistent with timber cycling.':''));
}

/* ---------- 4. Before / after (vegetated share) ---------- */
function dumbbell(){
  var a=C.filter(function(c){return c.ana_ac>=500}).map(function(c){return{c:c,v0:vegShare(c,'green0'),v1:vegShare(c,'green1')}});
  a.sort(function(p,q){return (p.v1-p.v0)-(q.v1-q.v0)});
  var names=a.map(function(o){return o.c.city}),lo=Math.floor(Math.min.apply(null,a.map(function(o){return Math.min(o.v0,o.v1)}))/5)*5-5;
  mk('cDumb',{textStyle:base().textStyle,
    legend:{top:0,left:0,itemWidth:12,itemHeight:12,textStyle:{color:'#1b2433',fontSize:12},data:['2017-18','2025-26']},
    grid:{left:6,right:24,top:small()?58:36,bottom:30,containLabel:true},
    tooltip:Object.assign(base().tooltip,{trigger:'axis',axisPointer:{type:'shadow'},formatter:function(p){var o=a[p[0].dataIndex],d=o.v1-o.v0;
      return '<b>'+esc(o.c.city)+'</b><br>2017-18: '+pc(o.v0)+' vegetated<br>2025-26: '+pc(o.v1)+' vegetated<br>Change: '+(d>0?'+':'')+nf(d,1)+' points'}}),
    xAxis:{type:'value',min:Math.max(0,lo),max:100,axisLabel:{color:MUTED,formatter:'{value}%'},splitLine:{lineStyle:{color:'#e6e9ee'}},name:small()?'% vegetated (NDVI \u2265 '+M.green_ndvi.toFixed(2)+')':'% of analysed land with NDVI \u2265 '+M.green_ndvi.toFixed(2),nameLocation:'middle',nameGap:26,nameTextStyle:{color:MUTED,fontSize:12}},
    yAxis:{type:'category',inverse:true,data:names,axisTick:{show:false},axisLine:{show:false},axisLabel:{color:'#1b2433',fontSize:small()?11:12,interval:0}},
    series:[{type:'bar',stack:'g',silent:true,barWidth:3,data:a.map(function(o){return{value:Math.min(o.v0,o.v1),itemStyle:{color:'rgba(0,0,0,0)'}}}),tooltip:{show:false}},
      {type:'bar',stack:'g',silent:true,barWidth:3,data:a.map(function(o){return{value:Math.abs(o.v1-o.v0),itemStyle:{color:o.v1<o.v0?RED:BLUE}}}),tooltip:{show:false}},
      {name:'2017-18',type:'scatter',symbolSize:12,z:5,itemStyle:{color:'#fff',borderColor:NAVY,borderWidth:2.5},data:a.map(function(o){return[o.v0,o.c.city]})},
      {name:'2025-26',type:'scatter',symbolSize:12,z:6,itemStyle:{color:GOLD,borderColor:NAVY,borderWidth:1.5},data:a.map(function(o){return[o.v1,o.c.city]})}]});
  var d=a.map(function(o){return o.v1-o.v0}),down=a[0],up=a[a.length-1],within=d.filter(function(x){return Math.abs(x)<3}).length;
  take('tkDumb','<b>'+esc(down.c.city)+'</b> shows the biggest drop in vegetated share ('+nf(d[0],1)+' points); <b>'+esc(up.c.city)+'</b> shows the biggest rise (+'+nf(d[d.length-1],1)+'). '+
    within+' of '+a.length+' places moved by less than 3 points - treat moves that small as a comparison between scene dates, not proof of loss.');
  $('nDumb').textContent='Places under 500 analysed acres are left out of this chart ('+(C.length-a.length)+' places). The 0.30 NDVI line is this pipeline\'s analysis choice, not an official land-cover class.';
}

/* ---------- 5. WorldCover cross-check ---------- */
function wc(){
  var a=C.filter(function(c){return c.g2b>=5}).sort(function(p,q){return q.g2b-p.g2b}),
  cls=[['tree','Tree cover','#4a7c59'],['shrub','Shrub','#8fae7e'],['grass','Grass','#c3d3a8'],['crop','Cropland','#d9c98a'],['wetland','Wetland','#7fa6b5'],['mangrove','Mangrove','#2e6f73'],['bare','Bare / sparse','#b79f84'],['built','Built-up','#0b1f3a'],['water','Water','#9db8d6']];
  cls=cls.filter(function(k){return a.some(function(c){return c.wc_mix[k[0]]>0})});
  mk('cWC',{textStyle:base().textStyle,
    legend:{top:0,left:0,itemWidth:11,itemHeight:11,itemGap:10,textStyle:{color:'#1b2433',fontSize:11.5}},
    grid:{left:6,right:16,top:small()?92:56,bottom:30,containLabel:true},
    tooltip:Object.assign(base().tooltip,{trigger:'axis',axisPointer:{type:'shadow'},formatter:function(p){var c=a[p[0].dataIndex];
      return '<b>'+esc(c.city)+'</b> ('+ac(c.g2b)+' flagged acres)<br>'+p.filter(function(s){return s.value>0}).map(function(s){return s.marker+s.seriesName+': '+nf(s.value,0)+'%'}).join('<br>')}}),
    xAxis:{type:'value',max:100,axisLabel:{color:MUTED,formatter:'{value}%'},splitLine:{lineStyle:{color:'#e6e9ee'}},name:small()?'Share of flagged pixels':'Share of flagged pixels, by ESA WorldCover 2020 class',nameLocation:'middle',nameGap:26,nameTextStyle:{color:MUTED,fontSize:12}},
    yAxis:{type:'category',inverse:true,data:a.map(function(c){return c.city}),axisTick:{show:false},axisLine:{lineStyle:{color:NAVY}},axisLabel:{color:'#1b2433',fontSize:small()?11:12,interval:0}},
    series:cls.map(function(k){return{name:k[1],type:'bar',stack:'w',barWidth:'62%',itemStyle:{color:k[2]},data:a.map(function(c){return c.wc_mix[k[0]]||0})}})});
  var W=sum(a,function(c){return c.g2b}),vegW=sum(a,function(c){return c.g2b*c.wc_veg20})/W,bW=sum(a,function(c){return c.g2b*c.wc_in_built})/W;
  take('tkWC','Weighted by acres, WorldCover (2020) labelled <b>'+pc(vegW,0)+'</b> of the flagged pixels as vegetation. In WorldCover\'s 2021 map only <b>'+pc(bW,0)+'</b> of them already read as built-up - '+
    'so these are mostly places that were vegetated and had not yet read as built-up by 2021. That fits change after that date, but WorldCover cannot confirm the end state. It is a plausibility check, not an accuracy score.');
  $('nWC').textContent='Shown for the '+a.length+' places with at least 5 flagged acres. WorldCover is a 10 m product for 2020 and 2021, made with different methods than this pipeline.';
}

/* ---------- 6. Scatter ---------- */
function scatter(){
  var cos=Object.keys(CO);
  mk('cScat',{textStyle:base().textStyle,
    legend:{top:0,left:0,itemWidth:11,itemHeight:11,textStyle:{color:'#1b2433',fontSize:12},data:cos},
    grid:{left:8,right:small()?22:34,top:small()?64:56,bottom:44,containLabel:true},
    tooltip:Object.assign(base().tooltip,{trigger:'item',formatter:function(p){var c=p.data.c;return '<b>'+esc(c.city)+'</b> ('+esc(c.county)+')<br>'+nf(c.ana_ac)+' analysed acres<br>'+pc(pctAna(c),2)+' converted ('+ac(c.g2b)+' acres)'}}),
    xAxis:{type:'log',min:100,max:1000000,name:small()?'Analysed acres (log)':'Analysed land, acres (log scale)',nameLocation:'middle',nameGap:28,nameTextStyle:{color:MUTED,fontSize:12},axisLabel:{color:MUTED,formatter:function(v){return v>=1000000?'1M':v>=1000?nf(v/1000)+'k':v}},splitLine:{lineStyle:{color:'#e6e9ee'}}},
    yAxis:{type:'value',min:0,axisLabel:{color:MUTED,formatter:'{value}%'},splitLine:{lineStyle:{color:'#e6e9ee'}},name:'% of analysed land converted',nameTextStyle:{color:MUTED,fontSize:12,align:'left'}},
    series:cos.map(function(k){return{name:k,type:'scatter',itemStyle:{color:CO[k],opacity:.85,borderColor:'#fff',borderWidth:1.5},
      symbolSize:function(v){return Math.max(9,Math.sqrt(v[2])*(small()?.34:.46))},
      label:{show:true,position:'top',color:'#1b2433',fontSize:11,formatter:function(p){return p.data.c.g2b>=25?p.data.c.city:''}},labelLayout:{hideOverlap:true},
      data:C.filter(function(c){return c.county===k}).map(function(c){return{value:[c.ana_ac,pctAna(c),c.g2b],c:c}})}})});
  var rs=rank(C.map(function(c){return c.ana_ac})),rr=rank(C.map(pctAna)),rho=pearson(rs,rr),m=Math.abs(rho),
  hi=C.slice().sort(function(p,q){return pctAna(q)-pctAna(p)})[0],lo=C.slice().sort(function(p,q){return pctAna(p)-pctAna(q)})[0];
  take('tkScat','Rates run from <b>'+pc(pctAna(lo),2)+'</b> ('+esc(lo.city)+') to <b>'+pc(pctAna(hi),1)+'</b> ('+esc(hi.city)+'). Place size and conversion rate are '+(m<.3?'only weakly':m<.7?'moderately':'strongly')+' related (rank correlation '+nf(rho,2)+'): bubble area shows acres converted, so a big bubble high on the chart is where the most land changed fastest.');
}

/* ---------- 7. Trend ---------- */
function trend(){
  var pal=[NAVY,RED,GOLD,BLUE,'#2e6f73','#6d4c8f','#d9822b','#4a7c59','#8a94a6','#b03a6f','#3b8ea5','#7a5c3e','#5a6fd6','#a3a33b','#7d2e2e','#2f4858','#c47a9a','#6f9a3c','#999'];
  var order=C.slice().sort(function(p,q){return q.g2b-p.g2b}),top5={};order.slice(0,5).forEach(function(c){top5[c.city]=1});
  var years=[];C.forEach(function(c){c.series.forEach(function(s){if(years.indexOf(s.y)<0)years.push(s.y)})});years.sort();
  var ch=mk('cTrend',{}),keep=null;ch.on('legendselectchanged',function(e){keep=e.selected});
  function draw(k){
    var sel={};order.forEach(function(c){sel[c.city]=!!top5[c.city]});
    if(keep)sel=keep;
    var lab=k==='ndvi'?'Median NDVI (greenness)':'Median NDBI (built-up index)';
    ch.setOption({
      legend:{type:'scroll',top:0,left:0,right:0,itemWidth:14,itemHeight:8,textStyle:{color:'#1b2433',fontSize:12},selected:sel,data:order.map(function(c){return c.city})},
      grid:{left:6,right:22,top:small()?84:66,bottom:34,containLabel:true},
      tooltip:Object.assign(base().tooltip,{trigger:'axis',formatter:function(p){var y=p[0].axisValue;return '<b>'+y+'</b><br>'+p.map(function(s){var c=order.filter(function(o){return o.city===s.seriesName})[0],e=c.series.filter(function(r){return String(r.y)===String(y)})[0];
        return s.marker+esc(s.seriesName)+': '+nf(s.value,3)+(e?' <span style="color:'+MUTED+'">('+e.d+')</span>':'')}).join('<br>')}}),
      xAxis:{type:'category',data:years,boundaryGap:false,axisLine:{lineStyle:{color:NAVY}},axisLabel:{color:MUTED},axisTick:{show:false}},
      yAxis:{type:'value',scale:true,axisLabel:{color:MUTED},splitLine:{lineStyle:{color:'#e6e9ee'}}},
      series:order.map(function(c,i){var s={name:c.city,type:'line',smooth:.2,symbolSize:7,lineStyle:{width:2.6},itemStyle:{color:pal[i%pal.length]},emphasis:{focus:'series'},
        data:years.map(function(y){var e=c.series.filter(function(r){return r.y===y})[0];return e?e[k]:null})};
        if(i===0)s.markArea={silent:true,itemStyle:{color:'rgba(201,162,39,.10)'},label:{color:MUTED,fontSize:11},data:[[{name:'baseline',xAxis:'2017'},{xAxis:'2018'}],[{name:'end period',xAxis:'2025'},{xAxis:'2026'}]]};
        return s})
    },true);
  }
  seg('sTrend',[['ndvi','NDVI (greenness)'],['ndbi','NDBI (built-up)']],'ndvi',draw);
  var dn=C.filter(function(c){var a=c.series.filter(function(s){return s.y===2025})[0],b=c.series.filter(function(s){return s.y===2026})[0];return a&&b&&b.ndvi<a.ndvi}).length;
  take('tkTrend','Median NDVI is lower in 2026 than in 2025 in <b>'+dn+' of '+C.length+'</b> places. Each year is a single satellite date and the dates differ from year to year (hover to see them), so a dip in the last point can be timing, not loss. The shaded bands are the two periods compared on the map.');
  $('nTrend').textContent='Median NDVI or NDBI per scene. Showing the five places with the most change; use the legend to switch others on or off. Hover a point to see the exact scene date.';
}

/* ---------- 8. Sensitivity ---------- */
function sens(){
  var a=C.filter(function(c){return c.g2b>=30}).sort(function(p,q){return q.g2b-p.g2b}),
  keys=[['2025+2026','2025-26 (headline)',NAVY],['2024+2025','2024-25 end',GOLD],['2026','2026 scene only',RED]];
  mk('cSens',{textStyle:base().textStyle,
    legend:{top:0,left:0,itemWidth:12,itemHeight:12,textStyle:{color:'#1b2433',fontSize:12}},
    grid:{left:6,right:44,top:small()?52:36,bottom:34,containLabel:true},
    tooltip:Object.assign(base().tooltip,{trigger:'axis',axisPointer:{type:'shadow'},formatter:function(p){var c=a[p[0].dataIndex];return '<b>'+esc(c.city)+'</b><br>'+keys.map(function(k,i){return p[i].marker+k[1]+': '+pc(c.sens[k[0]].pct_city,2)+' ('+ac(c.sens[k[0]].g2b)+' ac)'}).join('<br>')}}),
    xAxis:{type:'value',axisLabel:{color:MUTED,formatter:'{value}%'},splitLine:{lineStyle:{color:'#e6e9ee'}},name:small()?'% of city area':'Green to built/bare, % of city area (changes with the end scenes used)',nameLocation:'middle',nameGap:26,nameTextStyle:{color:MUTED,fontSize:12}},
    yAxis:{type:'category',inverse:true,data:a.map(function(c){return c.city}),axisTick:{show:false},axisLine:{lineStyle:{color:NAVY}},axisLabel:{color:'#1b2433',fontSize:small()?11:12,interval:0}},
    series:keys.map(function(k){return{name:k[1],type:'bar',barGap:'8%',itemStyle:{color:k[2]},data:a.map(function(c){return c.sens[k[0]].pct_city}),
      label:{show:k[0]==='2025+2026',position:'right',fontSize:11,color:NAVY,formatter:function(p){return nf(p.value,1)+'%'}}}})});
  var j=a[0],lower=a.filter(function(c){return c.sens['2024+2025'].pct_city<c.sens['2025+2026'].pct_city}).length;
  take('tkSens','<b>'+esc(j.city)+'</b> reads <b>'+pc(j.sens['2025+2026'].pct_city)+'</b> of city area with a 2025-26 end, <b>'+pc(j.sens['2024+2025'].pct_city)+'</b> with a 2024-25 end and <b>'+pc(j.sens['2026'].pct_city)+'</b> from the 2026 scene alone. '+
    'The 2024-25 end gives a lower figure than the headline in '+lower+' of '+a.length+' places. Use the top-line number as a range, not a point.');
  $('nSens').textContent='This chart uses % of city area (including water and masked pixels), so its numbers are lower than the % of analysed land used above. Shown for places with at least 30 converted acres.';
}

/* ---------- 9. Table ---------- */
function table(){
  var cols=[['city','Place',0,function(c){return c.city}],['county','County',0,function(c){return c.county}],
    ['ana','Analysed acres',1,function(c){return c.ana_ac},function(v){return nf(v)}],
    ['g2b','Green to built/bare (ac)',1,function(c){return c.g2b},function(v){return nf(v)}],
    ['pa','% of analysed land',1,pctAna,function(v){return nf(v,2)+'%'}],
    ['pg','% of green land',1,pctGreen,function(v){return nf(v,2)+'%'}],
    ['ov','Other veg. loss (ac)',1,function(c){return c.vl-c.g2b},function(v){return nf(v)}],
    ['b2g','Built/bare to green (ac)',1,function(c){return c.b2g},function(v){return nf(v)}],
    ['v0','Vegetated 2017-18',1,function(c){return vegShare(c,'green0')},function(v){return nf(v,1)+'%'}],
    ['v1','Vegetated 2025-26',1,function(c){return vegShare(c,'green1')},function(v){return nf(v,1)+'%'}],
    ['s24','If end = 2024-25 (% of city)',1,function(c){return c.sens['2024+2025'].pct_city},function(v){return nf(v,2)+'%'}]];
  var st={k:'g2b',d:-1};
  function draw(){
    var col=cols.filter(function(c){return c[0]===st.k})[0],f=col[3],a=C.slice().sort(function(p,q){var x=f(p),y=f(q);return (typeof x==='string'?x.localeCompare(y):x-y)*st.d});
    $('anTable').innerHTML='<thead><tr>'+cols.map(function(c){var on=c[0]===st.k;return '<th class="'+(c[2]?'n':'')+'" aria-sort="'+(on?(st.d>0?'ascending':'descending'):'none')+'"><button type="button" data-k="'+c[0]+'">'+c[1]+' <span class="ar">'+(on?(st.d>0?'&#9650;':'&#9660;'):'')+'</span></button></th>'}).join('')+'</tr></thead><tbody>'+
      a.map(function(r){return '<tr>'+cols.map(function(c){var v=c[3](r);return '<td class="'+(c[2]?'n':'')+'">'+(c[4]?c[4](v):esc(v))+'</td>'}).join('')+'</tr>'}).join('')+'</tbody>';
    [].forEach.call($('anTable').querySelectorAll('th button'),function(b){b.onclick=function(){var k=b.getAttribute('data-k');if(st.k===k)st.d=-st.d;else{st.k=k;st.d=(k==='city'||k==='county')?1:-1}draw()}});
  }
  draw();
}

/* ---------- limits ---------- */
function limits(){
  var low=C.filter(function(c){return c.ana_pct<50}).sort(function(p,q){return p.ana_pct-q.ana_pct});
  $('anLimits').innerHTML='<h3>What these charts do not tell you</h3><ul>'+
    '<li><b>Left out on purpose ('+M.excluded.length+'):</b> '+M.excluded.map(function(e){return esc(e.name)}).join(', ')+'. Pierson is west of I-95; the rest are in Volusia but outside the Ormond Beach to Ponce Inlet range.</li>'+
    '<li><b>Coastal city limits include ocean.</b> Water is masked, so only '+low.map(function(c){return pc(c.ana_pct,0)+' of '+esc(c.city)}).join(', ').replace(/, ([^,]*)$/,' and $1')+' is analysed land. Percentages there describe the land that was measured.</li>'+
    '<li><b>Satellite flags are not permits or surveys.</b> Timber clearing cannot be told from construction, each year is one scene date, and no field accuracy check has been run.</li>'+
    '<li><b>Green means NDVI &ge; '+M.green_ndvi.toFixed(2)+'.</b> That line is this pipeline\'s analysis choice, so &ldquo;% of green land&rdquo; is relative to it.</li></ul>';
}

function build(){
  if(built)return;built=true;FCA=window.FCA;C=FCA.cities;M=FCA.meta;
  kpis();ranked();treemap();types();dumbbell();wc();scatter();trend();sens();table();limits();
  var t;window.addEventListener('resize',function(){clearTimeout(t);t=setTimeout(function(){Object.keys(charts).forEach(function(k){charts[k].resize()})},150)});
}
function ld(src,cb){var s=document.createElement('script');s.src=src;s.onload=cb;s.onerror=function(){$('anStatus').textContent='Could not load analytics.'};document.head.appendChild(s)}
function ec(cb){if(window.echarts)return cb();var q=window.__ecQ;if(q){q.push(cb);return}q=window.__ecQ=[cb];ld('/assets/vendor/echarts.min.js',function(){q.forEach(function(f){f()})})}
function start(){
  if(loading)return;loading=true;$('anStatus').textContent='Loading charts...';
  ld('data/analytics.js',function(){ec(function(){$('anStatus').textContent='';build()})});
}
var el=$('analytics');
if('IntersectionObserver' in window){var io=new IntersectionObserver(function(e){if(e.some(function(x){return x.isIntersecting})){io.disconnect();start()}},{rootMargin:'600px 0px'});io.observe(el)}else start();
if(location.hash==='#analytics')start();
window.__fcaStart=start;
})();
