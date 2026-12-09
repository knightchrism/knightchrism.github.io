/* Housing & Economy view. All numbers are computed in the browser from window.FCH (data/housing.js),
   built from public Zillow ZHVI, BLS CPI-U and Census BPS files, plus window.FCA from the satellite run. */
(function(){
var H,R,M,charts={},built=false,loading=false;
var CO={'Duval':'#0b1f3a','St. Johns':'#c9a227','Flagler':'#1e5aa8','Volusia':'#8a94a6'};
var RED='#c8102e',BLUE='#1e5aa8',NAVY='#0b1f3a',GOLD='#c9a227',MUTED='#5b6678',INK='#1b2433';
var FONT='Inter, Arial, sans-serif';
var $=function(id){return document.getElementById(id)};
function esc(s){return String(s).replace(/[&<>"]/g,function(c){return{'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
function nf(x,d){return Number(x).toLocaleString('en-US',{maximumFractionDigits:d||0,minimumFractionDigits:d||0})}
function pc(x,d){return nf(x,d==null?1:d)+'%'}
function pv(p){return p<0.001?'p < 0.001':'p = '+nf(p,2)}
function rs(t){return 'r = '+nf(t,2)}
function small(){return window.innerWidth<700}
function tip(o){return Object.assign({confine:true,backgroundColor:'#fff',borderColor:NAVY,borderWidth:1.5,padding:[8,10],textStyle:{color:INK,fontFamily:FONT,fontSize:13}},o||{})}
function mk(id,opt){var ch=echarts.init($(id),null,{renderer:'canvas'});ch.setOption(opt);charts[id]=ch;return ch}
function take(id,h){$(id).innerHTML=h}
function seg(id,opts,def,cb){var el=$(id);el.innerHTML='';opts.forEach(function(o){var b=document.createElement('button');b.type='button';b.textContent=o[1];if(o[0]===def)b.className='on';b.setAttribute('aria-pressed',o[0]===def);
  b.onclick=function(){[].forEach.call(el.children,function(x){x.className='';x.setAttribute('aria-pressed','false')});b.className='on';b.setAttribute('aria-pressed','true');cb(o[0])};el.appendChild(b)});cb(def)}
function strength(r){var a=Math.abs(r);return a<.2?'essentially no':a<.4?'a weak':a<.7?'a moderate':'a strong'}
function main(){return H.tests[1]}

/* KPIs */
function kpis(){
  var C=R.filter(function(r){return r.city_proxy}),nom=C.map(function(r){return r.nom}),real=C.map(function(r){return r.real}),t=main().real_vs_pct;
  var k=[[pc(Math.min.apply(null,nom),0)+'&ndash;'+pc(Math.max.apply(null,nom),0),'nominal rise in typical home value, '+C.length+' places with city-level Zillow data'],
    [pc(M.cpi_us_pct),'U.S. consumer prices (CPI-U) over the same window'],
    [pc(Math.min.apply(null,real),0)+'&ndash;'+pc(Math.max.apply(null,real),0),'real rise after inflation'],
    [nf(t.spearman,2),'rank correlation between green loss and real price growth (n = '+t.n+', '+pv(t.spearman_p)+')'],
    [nf(H.permit.units_vs_g2b_noJ.spearman,2),'rank correlation between permitted housing units and acres converted, without Jacksonville']];
  $('hoKpis').innerHTML=k.map(function(x){return '<div class="an-kpi"><b>'+x[0]+'</b><span>'+x[1]+'</span></div>'}).join('');
}

/* 1. Scatter with fit */
function scatter(){
  var ch=mk('hScat',{});
  function draw(k){
    var key=k==='real'?'real':'nom',pts=R.filter(function(r){return r.city_proxy});
    var xs=pts.map(function(r){return r.pa}),ys=pts.map(function(r){return r[key]}),n=xs.length,mx=xs.reduce(function(a,b){return a+b})/n,my=ys.reduce(function(a,b){return a+b})/n,sxy=0,sxx=0;
    for(var i=0;i<n;i++){sxy+=(xs[i]-mx)*(ys[i]-my);sxx+=(xs[i]-mx)*(xs[i]-mx)}
    var b=sxy/sxx,a=my-b*mx,x0=0,x1=Math.max.apply(null,xs)*1.05;
    var t=k==='real'?main().real_vs_pct:main().nom_vs_pct;
    ch.setOption({textStyle:{fontFamily:FONT,color:NAVY},
      legend:{top:0,left:0,itemWidth:11,itemHeight:11,textStyle:{color:INK,fontSize:12},data:Object.keys(CO)},
      grid:{left:8,right:small()?18:30,top:small()?78:68,bottom:44,containLabel:true},
      tooltip:tip({trigger:'item',formatter:function(p){if(!p.data||!p.data.r)return '';var r=p.data.r;return '<b>'+esc(r.city)+'</b> ('+esc(r.county)+')<br>'+pc(r.pa,2)+' of analysed land converted ('+nf(r.g2b)+' ac)<br>Home value: $'+nf(r.v0)+' &rarr; $'+nf(r.v1)+'<br>Nominal '+pc(r.nom)+' &middot; real '+pc(r.real)}}),
      xAxis:{type:'value',min:0,name:small()?'% of land converted':'% of analysed land turned green to built/bare',nameLocation:'middle',nameGap:28,nameTextStyle:{color:MUTED,fontSize:12},axisLabel:{color:MUTED,formatter:'{value}%'},splitLine:{lineStyle:{color:'#e6e9ee'}}},
      yAxis:{type:'value',scale:true,name:k==='real'?'Real home value growth':'Nominal home value growth',nameTextStyle:{color:MUTED,fontSize:12,align:'left'},axisLabel:{color:MUTED,formatter:'{value}%'},splitLine:{lineStyle:{color:'#e6e9ee'}}},
      series:Object.keys(CO).map(function(c){return{name:c,type:'scatter',itemStyle:{color:CO[c],opacity:.88,borderColor:'#fff',borderWidth:1.5},
        symbolSize:function(v){return Math.max(10,Math.sqrt(v[2])*(small()?.3:.4))},
        label:{show:true,position:'right',fontSize:11,color:INK,formatter:function(p){return p.data.r.g2b>=200||p.data.r.real>=38?p.data.r.city:''}},labelLayout:{hideOverlap:true},
        data:pts.filter(function(r){return r.county===c}).map(function(r){var o={value:[r.pa,r[key],r.g2b],r:r};if(r.pa>2)o.label={position:r.g2b>5000?'bottom':'left'};return o})}}).concat([
        {name:'Straight-line fit',type:'line',showSymbol:false,silent:true,lineStyle:{color:RED,width:2,type:'dashed'},data:[[x0,a+b*x0],[x1,a+b*x1]],tooltip:{show:false},z:1}])},true);
    take('hoTkScat','The fitted line is nearly flat: Pearson '+rs(t.pearson)+' (95% bootstrap CI '+nf(t.pearson_ci[0],2)+' to '+nf(t.pearson_ci[1],2)+'), Spearman '+rs(t.spearman)+' ('+nf(t.spearman_ci[0],2)+' to '+nf(t.spearman_ci[1],2)+'), n = '+t.n+', '+pv(t.pearson_p)+'. '+
      '<b>Places that lost more green space did not see faster home-price growth.</b> Prices rose everywhere; the biggest real gains were in built-out beach towns such as '+
      pts.slice().sort(function(p,q){return q.real-p.real}).slice(0,2).map(function(r){return esc(r.city)+' ('+pc(r.real,0)+')'}).join(' and ')+', which converted very little.');
  }
  seg('hoSegScat',[['real','Real (after inflation)'],['nom','Nominal']],'real',draw);
}

/* 2. Sensitivity forest */
function forest(){
  var T=H.tests,short=['All 19 places','17 with city data (main)','No Jacksonville','No Bunnell','No water-heavy beach towns','None of those three'],labs=T.map(function(t,i){return short[i]||t.set});
  var ch=mk('hForest',{});
  function draw(k){
    var key=k==='s'?'spearman':'pearson';
    ch.setOption({textStyle:{fontFamily:FONT,color:NAVY},
      grid:{left:14,right:small()?14:40,top:10,bottom:44,containLabel:true},
      tooltip:tip({trigger:'item',formatter:function(p){var t=T[p.dataIndex].real_vs_pct;return '<b>'+esc(T[p.dataIndex].set)+'</b><br>n = '+t.n+'<br>'+(key==='spearman'?'Spearman':'Pearson')+' '+nf(t[key],2)+' (95% CI '+nf(t[key+'_ci'][0],2)+' to '+nf(t[key+'_ci'][1],2)+'), '+pv(t[key+'_p'])}}),
      xAxis:{type:'value',min:-1,max:1,name:small()?'Correlation':'Correlation with real price growth (dot) and 95% bootstrap interval (bar)',nameLocation:'middle',nameGap:28,nameTextStyle:{color:MUTED,fontSize:12},axisLabel:{color:MUTED},splitLine:{lineStyle:{color:'#e6e9ee'}}},
      yAxis:{type:'category',inverse:true,data:labs,axisTick:{show:false},axisLine:{show:false},axisLabel:{color:INK,fontSize:small()?10.5:12,width:small()?110:190,overflow:'break',interval:0}},
      series:[{type:'custom',renderItem:function(p,api){var y=api.coord([0,api.value(0)])[1],l=api.coord([api.value(1),0])[0],r=api.coord([api.value(2),0])[0],h=6;
          return{type:'group',children:[{type:'line',shape:{x1:l,y1:y,x2:r,y2:y},style:{stroke:NAVY,lineWidth:3}},{type:'line',shape:{x1:l,y1:y-h,x2:l,y2:y+h},style:{stroke:NAVY,lineWidth:2}},{type:'line',shape:{x1:r,y1:y-h,x2:r,y2:y+h},style:{stroke:NAVY,lineWidth:2}}]}},
        encode:{y:0,x:[1,2]},data:T.map(function(t,i){return[i,t.real_vs_pct[key+'_ci'][0],t.real_vs_pct[key+'_ci'][1]]}),tooltip:{show:false},silent:true},
        {type:'scatter',symbolSize:13,itemStyle:{color:GOLD,borderColor:NAVY,borderWidth:2},z:5,data:T.map(function(t,i){return[t.real_vs_pct[key],i]}),
         label:{show:true,position:'top',fontSize:11,color:NAVY,formatter:function(p){return nf(p.value[0],2)+' (n '+T[p.dataIndex].real_vs_pct.n+')'}},
         markLine:{silent:true,symbol:'none',lineStyle:{color:RED,type:'dashed'},label:{show:false},data:[{xAxis:0}]}}]},true);
  }
  seg('hoSegForest',[['s','Spearman'],['p','Pearson']],'s',draw);
  var all=T.every(function(t){return t.real_vs_pct.spearman_ci[0]<0&&t.real_vs_pct.spearman_ci[1]>0}),rr=T.map(function(t){return t.real_vs_pct.spearman});
  take('hoTkForest','Dropping Jacksonville, Bunnell\'s timber land or the beach towns whose city limits are mostly water does not change the answer. Spearman stays between '+nf(Math.min.apply(null,rr),2)+' and '+nf(Math.max.apply(null,rr),2)+(all?', and every interval crosses zero':'')+'. With only '+main().real_vs_pct.n+' places, the intervals are wide: the data rule out a strong link, not a small one.');
}

/* 3. Permits check */
function permits(){
  var P=R.filter(function(r){return r.units_per_kac!=null&&r.g2b>0});
  mk('hPerm',{textStyle:{fontFamily:FONT,color:NAVY},
    legend:{top:0,left:0,itemWidth:11,itemHeight:11,textStyle:{color:INK,fontSize:12},data:Object.keys(CO)},
    grid:{left:8,right:small()?18:30,top:small()?78:68,bottom:44,containLabel:true},
    tooltip:tip({trigger:'item',formatter:function(p){var r=p.data.r;return '<b>'+esc(r.city)+'</b><br>'+nf(r.units)+' housing units permitted, '+H.meta.bps_years+'<br>'+nf(r.g2b)+' acres green to built/bare<br>'+nf(r.units/Math.max(r.g2b,1),1)+' units per converted acre'}}),
    xAxis:{type:'log',min:1,name:small()?'Acres converted (log)':'Acres green to built/bare (log scale)',nameLocation:'middle',nameGap:28,nameTextStyle:{color:MUTED,fontSize:12},axisLabel:{color:MUTED,formatter:function(v){return v>=1000?nf(v/1000)+'k':v}},splitLine:{lineStyle:{color:'#e6e9ee'}}},
    yAxis:{type:'log',min:10,name:'Housing units permitted, '+H.meta.bps_years+' (log)',nameTextStyle:{color:MUTED,fontSize:12,align:'left'},axisLabel:{color:MUTED,formatter:function(v){return v>=1000?nf(v/1000)+'k':v}},splitLine:{lineStyle:{color:'#e6e9ee'}}},
    series:Object.keys(CO).map(function(c){return{name:c,type:'scatter',symbolSize:13,itemStyle:{color:CO[c],borderColor:'#fff',borderWidth:1.5,opacity:.9},
      label:{show:true,position:'right',fontSize:11,color:INK,formatter:function(p){return p.data.r.units>=1000||p.data.r.g2b>=500?p.data.r.city:''}},labelLayout:{hideOverlap:true},
      data:P.filter(function(r){return r.county===c}).map(function(r){var o={value:[r.g2b,Math.max(r.units,10)],r:r};if(r.g2b>300)o.label={position:'left'};return o})}})});
  var a=H.permit.units_vs_g2b_noJ,b=H.permit.real_vs_rate,bn=R.filter(function(r){return r.city==='Bunnell'})[0];
  take('hoTkPerm','<b>Green loss does line up with new building.</b> Places that permitted more housing units also lost more green acres: Spearman '+nf(H.permit.units_vs_g2b_ac.spearman,2)+' (n = '+H.permit.units_vs_g2b_ac.n+', CI '+nf(H.permit.units_vs_g2b_ac.spearman_ci[0],2)+' to '+nf(H.permit.units_vs_g2b_ac.spearman_ci[1],2)+'), and '+nf(a.spearman,2)+' without Jacksonville. '+
    (bn?esc(bn.city)+' sits well below the trend ('+nf(bn.units)+' units for '+nf(bn.g2b)+' acres), consistent with timber clearing rather than housing. ':'')+
    'Building pace and real price growth are only weakly related (Spearman '+nf(b.spearman,2)+', CI '+nf(b.spearman_ci[0],2)+' to '+nf(b.spearman_ci[1],2)+').');
}

/* 4. Timeline with tax events */
function timeline(){
  var top=R.filter(function(r){return r.city_proxy}).sort(function(p,q){return q.g2b-p.g2b}).slice(0,5),pal=[NAVY,BLUE,'#2e6f73',GOLD,'#8a94a6'];
  var yrs=[];for(var y=2017;y<=2026;y++)yrs.push(y);
  function px(y){return y===2026?2026+5/12:y+0.5}
  var ser=top.map(function(r,i){var b=r.zh_series['2017'];return{name:r.city,type:'line',smooth:.2,symbolSize:6,lineStyle:{width:2.4},itemStyle:{color:pal[i]},data:yrs.map(function(y){return[px(y),100*r.zh_series[y]/b]})}});
  var c0=H.cpi_y['2017'].us;
  ser.push({name:'Consumer prices (CPI-U)',type:'line',smooth:.2,symbolSize:6,lineStyle:{width:2.4,type:'dashed'},itemStyle:{color:RED},data:yrs.map(function(y){return[px(y),100*H.cpi_y[y].us/c0]}),
    markLine:{silent:true,symbol:'none',lineStyle:{color:MUTED,type:'dotted',width:1.5},label:{color:NAVY,fontSize:small()?9.5:11,formatter:'{b}',position:'insideEndTop'},
      data:[{name:small()?'Amend. 5':'Amendment 5 in effect',xAxis:2025},{name:small()?'Rent tax gone':'Business rent tax repealed',xAxis:2025.75},{name:small()?'Amend. 3 passes':'Amendment 3 approved',xAxis:2026+10/12}]},
    markArea:{silent:true,itemStyle:{color:'rgba(201,162,39,.10)'},label:{color:MUTED,fontSize:11},data:[[{name:'baseline',xAxis:2017},{xAxis:2019}],[{name:'end',xAxis:2025},{xAxis:2026+10/12}]]}});
  mk('hTime',{textStyle:{fontFamily:FONT,color:NAVY},
    legend:{type:'scroll',top:0,left:0,right:0,itemWidth:14,itemHeight:8,textStyle:{color:INK,fontSize:12}},
    grid:{left:6,right:small()?14:24,top:small()?80:68,bottom:34,containLabel:true},
    tooltip:tip({trigger:'axis',formatter:function(p){var y=Math.floor(p[0].value[0]);return '<b>'+y+(y===2026?' (Jan&ndash;Oct)':'')+'</b><br>'+p.map(function(s){return s.marker+esc(s.seriesName)+': '+nf(s.value[1],0)}).join('<br>')}}),
    xAxis:{type:'value',min:2017,max:2027,interval:1,axisLabel:{color:MUTED,formatter:function(v){return v<2027?String(v):''}},splitLine:{show:false},axisLine:{lineStyle:{color:NAVY}}},
    yAxis:{type:'value',scale:true,name:'Index, 2017 = 100',nameTextStyle:{color:MUTED,fontSize:12,align:'left'},axisLabel:{color:MUTED},splitLine:{lineStyle:{color:'#e6e9ee'}}},
    series:ser});
  var j=top[0],pk=yrs.reduce(function(a,y){return j.zh_series[y]>j.zh_series[a]?y:a},2017);
  take('hoTkTime','Home values ran well ahead of consumer prices from 2020 to 2022, then flattened. '+esc(j.city)+'\'s yearly average peaked in '+pk+'. The tax changes all arrive at the very end of the window or after it, so this chart cannot show their effect.');
}

/* 5. Table */
function table(){
  var cols=[['city','Place',0,function(r){return r.city}],['src','Home value source',0,function(r){return r.city_proxy?'City':'ZIP proxy'}],
    ['v0','Typical value 2017&ndash;18',1,function(r){return r.v0},function(v){return '$'+nf(v)}],['v1','Typical value 2025&ndash;26',1,function(r){return r.v1},function(v){return '$'+nf(v)}],
    ['nom','Nominal growth',1,function(r){return r.nom},function(v){return nf(v,1)+'%'}],['real','Real growth',1,function(r){return r.real},function(v){return nf(v,1)+'%'}],
    ['pa','% land converted',1,function(r){return r.pa},function(v){return nf(v,2)+'%'}],['units','Units permitted '+H.meta.bps_years,1,function(r){return r.units_per_kac==null?-1:r.units},function(v){return v<0?'n/a':nf(v)}]];
  var st={k:'real',d:-1};
  function draw(){var f=cols.filter(function(c){return c[0]===st.k})[0][3],a=R.slice().sort(function(p,q){var x=f(p),y=f(q);return (typeof x==='string'?x.localeCompare(y):x-y)*st.d});
    $('hoTable').innerHTML='<thead><tr>'+cols.map(function(c){var on=c[0]===st.k;return '<th class="'+(c[2]?'n':'')+'" aria-sort="'+(on?(st.d>0?'ascending':'descending'):'none')+'"><button type="button" data-k="'+c[0]+'">'+c[1]+' <span class="ar">'+(on?(st.d>0?'&#9650;':'&#9660;'):'')+'</span></button></th>'}).join('')+'</tr></thead><tbody>'+
      a.map(function(r){return '<tr>'+cols.map(function(c){var v=c[3](r);return '<td class="'+(c[2]?'n':'')+'">'+(c[4]?c[4](v):esc(v))+'</td>'}).join('')+'</tr>'}).join('')+'</tbody>';
    [].forEach.call($('hoTable').querySelectorAll('th button'),function(b){b.onclick=function(){var k=b.getAttribute('data-k');if(st.k===k)st.d=-st.d;else{st.k=k;st.d=(k==='city'||k==='src')?1:-1}draw()}})}
  draw();
  var px=R.filter(function(r){return !r.city_proxy});
  $('hoNTable').innerHTML='ZIP proxies: '+px.map(function(r){return esc(r.city)+' uses '+esc(r.src.replace('Zillow ZHVI, ',''))}).join('; ')+'. They are shown but left out of the main correlations. Permits are n/a where Census has no full '+H.meta.bps_years+' record for the place.';
}

function build(){if(built)return;built=true;H=window.FCH;R=H.rows;M=H.meta;kpis();scatter();forest();permits();timeline();table();
  var t;window.addEventListener('resize',function(){clearTimeout(t);t=setTimeout(function(){Object.keys(charts).forEach(function(k){charts[k].resize()})},150)})}
function ld(src,cb){var s=document.createElement('script');s.src=src;s.onload=cb;s.onerror=function(){$('hoStatus').textContent='Could not load charts.'};document.head.appendChild(s)}
function ec(cb){if(window.echarts)return cb();var q=window.__ecQ;if(q){q.push(cb);return}q=window.__ecQ=[cb];ld('/assets/vendor/echarts.min.js',function(){q.forEach(function(f){f()})})}
function start(){if(loading)return;loading=true;$('hoStatus').textContent='Loading charts...';ld('data/housing.js',function(){ec(function(){$('hoStatus').textContent='';build()})})}
var el=$('housing');
if('IntersectionObserver' in window){var io=new IntersectionObserver(function(e){if(e.some(function(x){return x.isIntersecting})){io.disconnect();start()}},{rootMargin:'600px 0px'});io.observe(el)}else start();
if(location.hash==='#housing')start();
})();
