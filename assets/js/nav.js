(()=>{

  if (!document.querySelector('.devnote')) {
    const note = document.createElement('div');
    note.className = 'devnote';
    note.setAttribute('role', 'status');
    note.textContent = 'New tools and demos added regularly.';
    const skip = document.querySelector('a.skip');
    const header = document.querySelector('header.nav, .nav');
    const ribbon = document.getElementById('announce-ribbon');
    if (ribbon && ribbon.parentNode) ribbon.after(note);
    else if (skip && skip.parentNode) skip.after(note);
    else if (header && header.parentNode) header.parentNode.insertBefore(note, header);
    else if (document.body) document.body.insertBefore(note, document.body.firstChild);
  }
  const header=document.querySelector('.nav');
  const nav=header&&header.querySelector('nav[aria-label="Main"]');
  if(!nav)return;
  nav.id=nav.id||'mainnav';

  const toggleBtn=document.createElement('button');
  toggleBtn.type='button';
  toggleBtn.className='navtoggle';
  toggleBtn.setAttribute('aria-controls',nav.id);
  toggleBtn.setAttribute('aria-expanded','false');
  toggleBtn.setAttribute('aria-label','Menu');
  toggleBtn.innerHTML='<span aria-hidden="true"></span><span aria-hidden="true"></span><span aria-hidden="true"></span>';
  nav.parentNode.insertBefore(toggleBtn,nav);
  header.classList.add('has-toggle');

  const isDesktop=()=>window.matchMedia('(min-width:1280px)').matches;
  const dropdowns=[...nav.querySelectorAll('.navdd')];
  let hideTimer=0;

  const closeOne=dd=>{
    dd.classList.remove('open');
    const b=dd.querySelector('.navdd-btn');
    const p=dd.querySelector('.navdd-panel');
    if(b)b.setAttribute('aria-expanded','false');
    if(p)p.hidden=true;
  };
  const closeAll=(except)=>{
    dropdowns.forEach(dd=>{if(dd!==except)closeOne(dd)});
  };
  const openOne=dd=>{
    closeAll(dd);
    dd.classList.add('open');
    const b=dd.querySelector('.navdd-btn');
    const p=dd.querySelector('.navdd-panel');
    if(b)b.setAttribute('aria-expanded','true');
    if(p)p.hidden=false;
  };
  const setMenu=open=>{
    header.classList.toggle('open',open);
    toggleBtn.setAttribute('aria-expanded',String(open));
    if(!open)closeAll();
  };

  toggleBtn.addEventListener('click',()=>setMenu(!header.classList.contains('open')));

  dropdowns.forEach(dd=>{
    const b=dd.querySelector('.navdd-btn');
    if(!b)return;
    b.addEventListener('click',e=>{
      e.preventDefault();
      e.stopPropagation();
      if(isDesktop()){openOne(dd);return;}
      if(dd.classList.contains('open'))closeOne(dd);
      else openOne(dd);
    });
    dd.addEventListener('mouseenter',()=>{
      if(!isDesktop())return;
      clearTimeout(hideTimer);
      openOne(dd);
    });
    dd.addEventListener('mouseleave',()=>{
      if(!isDesktop())return;
      hideTimer=setTimeout(()=>closeOne(dd),180);
    });
  });

  document.addEventListener('click',e=>{
    if(!header.contains(e.target)){
      closeAll();
      return;
    }
    if(!e.target.closest('.navdd'))closeAll();
  });

  document.addEventListener('keydown',e=>{
    if(e.key!=='Escape')return;
    const openDd=nav.querySelector('.navdd.open');
    if(openDd){
      const b=openDd.querySelector('.navdd-btn');
      closeOne(openDd);
      if(b)b.focus();
      e.preventDefault();
      return;
    }
    if(header.classList.contains('open')){
      setMenu(false);
      toggleBtn.focus();
    }
  });

  nav.addEventListener('click',e=>{
    if(e.target.closest('a')&&!isDesktop())setMenu(false);
  });

  window.matchMedia('(min-width:1280px)').addEventListener('change',e=>{
    if(e.matches)setMenu(false);
    closeAll();
  });
})();
