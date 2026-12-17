/* Size the embedded dynamic map frame to its content so it needs no inner scrollbar at any width. */
(function(){
  var f=document.querySelector('.dcframe iframe'); if(!f) return;
  var busy=false, hooked=null;
  function fit(){
    if(busy) return;
    try{
      var d=f.contentDocument; if(!d||!d.body||d.readyState!=='complete'||!f.contentWindow.L) return;
      if(hooked!==d){ hooked=d; f.contentWindow.addEventListener('resize',function(){setTimeout(fit,200);}); }
      var h=Math.ceil(d.body.getBoundingClientRect().height);
      var cur=f.getBoundingClientRect().height;
      if(h>200 && Math.abs(h+2-cur)>2){ busy=true; f.style.height=(h+2)+'px'; setTimeout(function(){busy=false;fit();},300); }
    }catch(e){busy=false;}
  }
  f.addEventListener('load',function(){fit();setTimeout(fit,500);});
  window.addEventListener('resize',function(){setTimeout(fit,250);});
  var n=0,t=setInterval(function(){fit(); if(++n>20) clearInterval(t);},300);
})();
