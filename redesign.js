(function(){
var base=document.currentScript.src.replace(/redesign\.js.*$/,'');
function rel(p){return base+p}
var concerns=[
 ['Reproductive & tubal wellness','fallosure-kit.html'],
 ['Uterine wellness','fibrocare-tea.html'],
 ['Digestion & nourishment','dang-shen-tea.html'],
 ['Balance & everyday vitality','cang-zhu-tea.html'],
 ['Liver wellness','liver-comfort-tea.html'],
 ['Circulation & vitality','dong-quai-tea.html'],
 ['Kidney wellness','kidney-care-tea.html'],
 ['Metabolic balance','an-ho-tea.html'],
 ['Head & sensory clarity','brain-cleansing-tea.html'],
 ['Calm & restfulness','stress-relief-tea.html']];
function ahSvg(inner){return '<svg viewBox="0 0 64 64" role="img" aria-hidden="true">'+inner+'</svg>'}
var ahArt={
fertility:ahSvg('<path d="M14 18c7 1 11 5 13 11M50 18c-7 1-11 5-13 11" fill="none" stroke="#008037" stroke-width="3.5" stroke-linecap="round"/><circle cx="13" cy="17" r="5" fill="#f5bd00"/><circle cx="51" cy="17" r="5" fill="#f5bd00"/><path d="M32 24c8 0 13 6 13 15 0 10-6 17-13 17S19 49 19 39c0-9 5-15 13-15Z" fill="#f7c8c8" stroke="#c96f7b" stroke-width="2.5"/><path d="M32 56v-9" stroke="#c96f7b" stroke-width="4" stroke-linecap="round"/><path d="M32 45s-8-5-8-10c0-3 2-5 5-5 1.5 0 2.6.8 3 2 .4-1.2 1.5-2 3-2 3 0 5 2 5 5 0 5-8 10-8 10Z" fill="#e85d75"/>'),
uterine:ahSvg('<path d="M32 12c5 7 5 13 0 19-5-6-5-12 0-19Z" fill="#f5bd00"/><path d="M16 22c8 1 13 5 15 12-8 1-14-3-15-12Zm32 0c-1 9-7 13-15 12 2-7 7-11 15-12Z" fill="#f2a7b8"/><path d="M20 42c3 8 7 12 12 12s9-4 12-12c-4 3-8 4-12 4s-8-1-12-4Z" fill="#008037"/><circle cx="32" cy="36" r="6" fill="#fff3f5" stroke="#c96f7b" stroke-width="2.5"/>'),
digestion:ahSvg('<path d="M25 10h13v8c10 2 16 9 16 18 0 13-11 20-24 20-10 0-18-6-18-15 0-7 5-12 12-13-3-6-2-13 1-18Z" fill="#f7c8a0" stroke="#c97b4a" stroke-width="2.5"/><path d="M22 38c5 5 13 6 20 1" fill="none" stroke="#008037" stroke-width="3.5" stroke-linecap="round"/><path d="M42 30c6-7 12-8 15-8-1 7-5 12-12 13" fill="#7fbf5a"/>'),
balance:ahSvg('<path d="M32 10v38M18 52h28" stroke="#0b2e1a" stroke-width="4" stroke-linecap="round"/><path d="M14 18h36" stroke="#008037" stroke-width="4" stroke-linecap="round"/><path d="M14 18l-7 14h14L14 18Zm36 0-7 14h14L50 18Z" fill="#f5bd00" stroke="#b8860b" stroke-width="2"/><circle cx="32" cy="14" r="5" fill="#008037"/>'),
liver:ahSvg('<path d="M10 28c12-9 34-10 44-2 2 10-7 18-22 19-13 1-24-4-22-17Z" fill="#b85c48" stroke="#8c3d2e" stroke-width="2.5"/><path d="M28 45c0 6-2 9-6 12M36 45c1 5 4 8 8 10" fill="none" stroke="#8c3d2e" stroke-width="3" stroke-linecap="round"/><path d="M42 22c5-7 11-9 15-9-1 7-5 12-12 13" fill="#7fbf5a"/>'),
circulation:ahSvg('<path d="M32 55S12 42 12 27c0-8 6-13 12-13 4 0 7 2 8 5 1-3 4-5 8-5 6 0 12 5 12 13 0 15-20 28-20 28Z" fill="#e85d75" stroke="#b83a4e" stroke-width="2.5"/><path d="M16 32h10l4-8 6 15 4-7h8" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>'),
kidney:ahSvg('<path d="M24 12c8 0 13 8 13 20S32 52 24 52c-7 0-12-7-12-16 0-6 3-10 7-12-2-7 0-12 5-12Z" fill="#a85d7a" stroke="#7d3f5a" stroke-width="2.5"/><path d="M46 16c6 2 9 8 8 16-1 10-7 17-13 16 5-4 7-10 6-18 0-6-1-11-1-14Z" fill="#c47b98"/><path d="M24 24c4 3 5 8 3 14" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round"/>'),
metabolic:ahSvg('<path d="M32 8c3 10 14 14 14 27a14 14 0 1 1-28 0c0-7 4-11 7-16 1 5 3 8 6 10-1-8 0-15 1-21Z" fill="#f59e0b" stroke="#c77400" stroke-width="2.5"/><path d="M32 54c-6 0-10-4-10-10 0-5 4-8 6-12 2 3 4 5 7 6 3 2 5 5 5 8 0 5-3 8-8 8Z" fill="#f5bd00"/><path d="M48 14c4 3 6 7 7 11" fill="none" stroke="#008037" stroke-width="3.5" stroke-linecap="round"/>'),
clarity:ahSvg('<path d="M24 56V42c-7-4-11-11-11-19C13 13 21 6 32 6s19 7 19 17c0 6-3 11-7 15v8H32" fill="#f7d7b5" stroke="#c98a4b" stroke-width="2.5"/><path d="M24 25c4-6 12-7 17-2M25 34c5 4 12 4 17 0" fill="none" stroke="#008037" stroke-width="3.5" stroke-linecap="round"/><path d="M50 8l1.5 4L56 13l-4.5 1.5L50 19l-1.5-4.5L44 13l4.5-1L50 8Z" fill="#f5bd00"/>'),
calm:ahSvg('<path d="M42 10a22 22 0 1 0 12 34A26 26 0 0 1 42 10Z" fill="#f5bd00" stroke="#c99700" stroke-width="2.5"/><path d="M18 50c6-8 14-11 22-9-3 8-10 12-18 12" fill="#7fbf5a"/><path d="M48 14l1.2 3.2L52.5 18.5l-3.3 1.3L48 23l-1.2-3.2-3.3-1.3 3.3-1.3L48 14Z" fill="#008037"/>')};
var shortConcerns=[
 ['Fertility','fallosure-kit.html',ahArt.fertility],['Uterine','fibrocare-tea.html',ahArt.uterine],
 ['Digestion','dang-shen-tea.html',ahArt.digestion],['Balance','cang-zhu-tea.html',ahArt.balance],
 ['Liver','liver-comfort-tea.html',ahArt.liver],['Circulation','dong-quai-tea.html',ahArt.circulation],
 ['Kidney','kidney-care-tea.html',ahArt.kidney],['Metabolic','an-ho-tea.html',ahArt.metabolic],
 ['Clarity','brain-cleansing-tea.html',ahArt.clarity],['Calm','stress-relief-tea.html',ahArt.calm]];
document.addEventListener('DOMContentLoaded',function(){
 var isCommunity=/\/community\/?$/.test(location.pathname);
 /* calm top: simple trust line, search icon in header */
 var top=document.querySelector('.topline');
 if(!top){top=document.createElement('div');top.className='topline';document.body.prepend(top);}
 top.textContent='FREE DELIVERY IN NIGERIA · GHANA & DIASPORA SHIPPING ARRANGED ON WHATSAPP';
 var header=document.querySelector('header');
 if(header&&!header.querySelector('.ah-search')){
  var sb=document.createElement('button');sb.className='ah-search';sb.type='button';
  sb.setAttribute('aria-label','Search products and concerns');sb.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5 L21 21"/></svg>';
  var cart=header.querySelector('.cartbtn, a.btn');
  if(cart)header.insertBefore(sb,cart);else header.appendChild(sb);
  sb.addEventListener('click',function(){var sh=document.getElementById('ahSheet');if(sh){sh.classList.add('open');var i=sh.querySelector('.ah-sheet-search');if(i)setTimeout(function(){i.focus()},60);}});
 }

 /* hamburger menu top left */
 if(header&&!header.querySelector('.ah-burger')){
  var burger=document.createElement('button');burger.className='ah-burger';burger.type='button';
  burger.setAttribute('aria-label','Open menu');burger.setAttribute('aria-expanded','false');
  burger.innerHTML='<span></span><span></span><span></span>';
  header.insertBefore(burger,header.firstChild);
  var drawer=document.createElement('div');drawer.className='ah-drawer';drawer.id='ahDrawer';
  drawer.innerHTML='<div class="ah-drawer-panel" role="dialog" aria-label="Menu"><button class="ah-close" aria-label="Close menu">&times;</button>'+
   '<div class="ah-drawer-brand">Asoherbs Nutraceuticals Ltd</div><p class="ah-drawer-sub">Fertility &amp; Wellness Home</p>'+
   '<a href="'+rel('index.html')+'">Home</a><a href="'+rel('shop.html')+'">Shop</a>'+
   '<a class="ah-drawer-gold" href="'+rel('community/')+'">&#128172; Real Gist <span>Ask, answer, share real information</span></a>'+
   '<a class="ah-drawer-gold" href="'+rel('rewards.html')+'">&#9733; Rewards <span>1 point = &#8358;100</span></a>'+
   '<a class="ah-drawer-gold" href="'+rel('rewards.html#join')+'">Register / Sign up <span>Founding members free 30 days</span></a>'+
   '<a href="'+rel('index.html#faq')+'">FAQ</a><a href="'+rel('reviews/')+'">Customer reviews</a>'+
   '<a href="'+rel('track-order/')+'">Track Order</a>'+
   '<a target="_blank" rel="noopener" href="https://wa.me/2349067894339">WhatsApp: 0906 789 4339</a></div>';
  document.body.appendChild(drawer);
  function closeDrawer(){drawer.classList.remove('open');burger.setAttribute('aria-expanded','false');}
  burger.addEventListener('click',function(){drawer.classList.add('open');burger.setAttribute('aria-expanded','true');});
  drawer.addEventListener('click',function(e){if(e.target===drawer||e.target.closest('.ah-close'))closeDrawer();});
  document.addEventListener('keydown',function(e){if(e.key==='Escape')closeDrawer();});
 }
 /* cart: extreme right corner of header */
 if(header){var cartEl=header.querySelector('.cartbtn, a.btn');if(cartEl){cartEl.classList.add('ah-cart-end');header.appendChild(cartEl);
  try{var cc=JSON.parse(localStorage.getItem('asoherbs_cart_v1')||'[]').reduce(function(s,i){return s+Number(i.quantity||0)},0);var ccEl=cartEl.querySelector('#cartCount');if(ccEl)ccEl.textContent=cc;}catch(e){}}}
 /* shop by concern circles: after hero on home, before grid on shop */
 function concernBlock(){
  var d=document.createElement('section');d.className='ah-concerns';
  d.innerHTML='<h2>Shop by concern</h2><div class="ah-concern-row">'+
   shortConcerns.map(function(c){return '<a class="ah-concern-item" href="'+rel(c[1])+'"><span class="ah-concern-circle">'+c[2]+'</span>'+c[0]+'</a>'}).join('')+'</div>';
  return d;
 }
 var hero=document.querySelector('.hero');var best=document.getElementById('bestsellers');
 if(!isCommunity&&best&&!document.querySelector('.ah-concerns'))best.after(concernBlock());else if(!isCommunity&&hero&&!document.querySelector('.ah-concerns'))hero.after(concernBlock());
 var sg=document.querySelector('.shop-grid');
 if(!isCommunity&&sg&&!document.querySelector('.ah-concerns'))sg.before(concernBlock());
 /* trust badges row after bestsellers / shop grid */
 function badgeBlock(){
  var d=document.createElement('section');d.className='ah-badges';d.setAttribute('aria-label','Why shop with Asoherbs');
  var badgeIcon=function(paths){return '<span class="ah-badge-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+paths+'</svg></span>'};
  d.innerHTML='<div class="ah-badge ah-badge-green">'+badgeIcon('<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7z"/><circle cx="7" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/>')+'<div><strong>Free delivery in Nigeria</strong><p>Abuja 1 to 3 days. Other states 4 to 7 working days. Ghana and diaspora shipping arranged on WhatsApp.</p></div></div>'+
  '<div class="ah-badge ah-badge-gold">'+badgeIcon('<path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>')+'<div><strong>Secure payment</strong><p>Card, transfer or USSD through Paystack. No pay on delivery.</p></div></div>'+
  '<div class="ah-badge ah-badge-gold">'+badgeIcon('<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>')+'<div><strong>Real human support</strong><p><a href="https://wa.me/2349067894339" target="_blank" rel="noopener">WhatsApp 0906 789 4339</a><br>Mon to Fri, 9am to 4pm.</p></div></div>'+
  '<div class="ah-badge ah-badge-green">'+badgeIcon('<path d="M12 3l2.7 5.5 6 .9-4.3 4.2 1 6-5.4-2.9-5.4 2.9 1-6L3.3 9.4l6-.9z"/>')+'<div><strong>Customer reviews</strong><p>Approved words from Asoherbs customers.</p><a class="ah-badge-link" href="'+rel('reviews/')+'">Read or write a review</a></div></div>';
  return d;
 }
 var showcase=document.querySelector('.product-showcase');
 if(!isCommunity&&showcase&&!document.querySelector('.ah-badges'))showcase.after(badgeBlock());
 else if(!isCommunity&&sg&&!document.querySelector('.ah-badges'))sg.after(badgeBlock());
 var buy=document.querySelector('.sf1-quickbuy');
 if(!isCommunity&&buy&&!document.querySelector('.ah-badges'))buy.after(badgeBlock());
 var heroActions=document.querySelector('.hero-actions');
 if(!isCommunity&&heroActions&&!document.querySelector('.ah-badges')&&document.querySelector('.hero-price'))heroActions.closest('section').after(badgeBlock());
 /* calmer headings */
 document.querySelectorAll('.sectionhead h2').forEach(function(h){if(/Featured Products/i.test(h.textContent))h.textContent='Our bestsellers';});
 document.querySelectorAll('.sectionhead h1').forEach(function(h){if(/Shop All Products/i.test(h.textContent))h.textContent='Shop';});

 /* Fallosure first on homepage */
 var car=document.getElementById('productCarousel');
 if(car){var f=car.querySelector('a[href="fallosure-kit.html"]');if(f)car.prepend(f);
  var head=document.querySelector('.product-showcase .sectionhead');
  if(head&&!document.querySelector('.ah-filter')){var d=document.createElement('div');d.className='ah-filter';d.innerHTML='<span>Shop by wellness concern</span><a href="#" id="ahFilterOpen">Explore &#9776;</a>';head.after(d);}}
 var shopGrid=document.querySelector('.shop-grid');
 if(shopGrid&&!document.querySelector('.ah-filter')){var d2=document.createElement('div');d2.className='ah-filter';d2.innerHTML='<span>Filter by wellness concern</span><a href="#" id="ahFilterOpen">Explore &#9776;</a>';shopGrid.before(d2);}
 /* round + buttons -> product page to choose bundle/part-payment */
 document.querySelectorAll('.shop-card,.product-slide').forEach(function(card){
   var link=card.querySelector('a.btn[href$=".html"]')||(card.tagName==='A'?card:null);
   if(!link)return;var a=document.createElement('a');a.className='ah-plus';a.href=link.href;a.textContent='+';
   var name=(card.querySelector('h2,.product-slide-title')||{}).textContent||'product';
   a.setAttribute('aria-label','Choose options for '+name.trim());card.appendChild(a);});
 /* concern sheet */
 var sheet=document.createElement('div');sheet.className='ah-sheet';sheet.id='ahSheet';
 sheet.innerHTML='<div class="ah-sheet-panel" role="dialog" aria-label="Shop by concern"><button class="ah-close" aria-label="Close">&times;</button><h2>Shop by concern</h2><input class="ah-sheet-search" type="search" placeholder="Search a concern or product" aria-label="Search a concern or product"><p>Wellness support, formulated with care. Free delivery in Nigeria. Ghana and diaspora orders arranged on WhatsApp.</p>'+
  concerns.map(function(c){return '<a class="ah-concern" href="'+rel(c[1])+'"><span>'+c[0]+'</span><span>&rsaquo;</span></a>'}).join('')+
  '<a class="ah-concern" href="'+rel('reviews/')+'"><span>Customer reviews</span><span>&rsaquo;</span></a>'+
  '<a class="ah-concern" href="'+rel('track-order/')+'"><span>Track your order</span><span>&rsaquo;</span></a>'+
  '<a class="ah-wa" target="_blank" rel="noopener" href="https://wa.me/2349067894339?text=Hello%20Asoherbs%2C%20I%27d%20like%20a%20consultation.">Consult on WhatsApp: 0906 789 4339</a></div>';
 document.body.appendChild(sheet);
 var searchInput=sheet.querySelector('.ah-sheet-search');
 if(searchInput)searchInput.addEventListener('input',function(){
  var q=searchInput.value.toLowerCase();
  sheet.querySelectorAll('.ah-concern').forEach(function(a){a.style.display=a.textContent.toLowerCase().indexOf(q)>-1?'':'none';});
 });
 function openSheet(e){if(e)e.preventDefault();sheet.classList.add('open')}
 sheet.addEventListener('click',function(e){if(e.target===sheet||e.target.closest('.ah-close'))sheet.classList.remove('open')});
 var fo=document.getElementById('ahFilterOpen');if(fo)fo.addEventListener('click',openSheet);
 /* bottom nav */
 var count=0;try{count=JSON.parse(localStorage.getItem('asoherbs_cart_v1')||'[]').reduce(function(s,i){return s+Number(i.quantity||0)},0)}catch(e){}
 var nav=document.createElement('nav');nav.className='ah-bottomnav';nav.setAttribute('aria-label','Quick navigation');
 nav.innerHTML='<a href="'+rel('index.html')+'"><span class="ic">&#8962;</span>Home</a>'+
 '<a href="'+rel('shop.html')+'"><span class="ic">&#9783;</span>Shop</a>'+
 '<a class="ah-gist" href="'+rel('community/')+'"'+(isCommunity?' aria-current="page"':'')+'><span class="ic">&#128172;</span>Real Gist</a>'+
 '<a href="'+rel('index.html?cart=open')+'"><span class="ic">&#128717;</span>Cart '+(count?' <span class="ah-cartcount">'+count+'</span>':'')+'</a>'+
 '<a class="ah-register" href="'+rel('rewards.html')+'"><span class="ic">&#9733;</span>Rewards</a>';
 document.body.appendChild(nav);
 var ex=document.getElementById('ahExplore');if(ex)ex.addEventListener('click',openSheet);

 /* rewards: capture referral code, link checkout to member session */
 try{
  var refParam=new URLSearchParams(location.search).get('ref');
  if(refParam)localStorage.setItem('asoherbs_ref',refParam.toUpperCase().slice(0,30));
 }catch(e){}
 var checkoutForm=document.getElementById('deliveryDetailsForm');
 if(checkoutForm&&!document.getElementById('referralCode')){
  var wrap=document.createElement('div');
  wrap.innerHTML='<label for="referralCode">Rewards referral code (optional)</label>'+
   '<input id="referralCode" name="referral_code" type="text" autocomplete="off" placeholder="ASO-XXXXXX">'+
   '<p id="rewardsCartNote" style="font-size:13px;color:#38604a;margin:6px 0 0">Members: login on Rewards first, then checkout with same email/phone. Points show pending after payment, available after delivery.</p>';
  var payBtn=document.getElementById('paymentSubmitBtn');
  if(payBtn)checkoutForm.insertBefore(wrap,payBtn);else checkoutForm.appendChild(wrap);
  try{var savedRef=localStorage.getItem('asoherbs_ref');if(savedRef)document.getElementById('referralCode').value=savedRef;}catch(e){}
  fetch('/api/rewards/me').then(function(r){return r.json()}).then(function(d){
   var note=document.getElementById('rewardsCartNote');
   if(d&&d.member){note.textContent='Rewards linked: '+d.member.full_name+' ('+d.member.referral_code+'). Available '+d.points.available+' points, pending '+d.points.pending+'. This order earns pending points after payment.';
    var em=document.getElementById('customerEmail');if(em&&!em.value)em.value=d.member.email;
    var ph=document.getElementById('customerPhone');if(ph&&!ph.value)ph.value=d.member.phone;}
  }).catch(function(){});
 }
 if(!window.__asoherbsRewardsFetch){
  window.__asoherbsRewardsFetch=true;
  var origFetch=window.fetch;
  window.fetch=function(input,init){
   try{
    var url=typeof input==='string'?input:(input&&input.url)||'';
    if(url.indexOf('/api/initialize')>-1&&init&&init.body){
     var payload=JSON.parse(init.body);
     var rc=document.getElementById('referralCode');
     var code=rc?rc.value.trim().toUpperCase():'';
     if(!code){try{code=localStorage.getItem('asoherbs_ref')||''}catch(e){}}
     if(code)payload.referral_code=code;
     init=Object.assign({},init,{body:JSON.stringify(payload)});
    }
   }catch(e){}
   return origFetch(input,init);
  };
 }
 /* footer links */
 var footer=document.querySelector('footer');
 if(footer&&!isCommunity&&!footer.querySelector('.ah-footer-links')){
  var fl=document.createElement('div');fl.className='ah-footer-links';
  fl.innerHTML='<div><h3>Shop</h3><a href="'+rel('fallosure-kit.html')+'">Fallosure Kit, &#8358;167,000</a><a href="'+rel('shop.html')+'">All herbal teas, from &#8358;27,000</a><a href="'+rel('reviews/')+'">Customer reviews</a></div>'+
  '<div><h3>Customer support</h3><a href="'+rel('rewards.html')+'">Rewards</a><a href="'+rel('rewards.html#join')+'">Register / Sign up</a><a href="'+rel('track-order/')+'">Track Order</a><a href="'+rel('index.html#faq')+'">FAQ</a><a href="'+rel('privacy.html')+'">Privacy Policy</a></div>'+
  '<div><h3>Get in touch</h3><a target="_blank" rel="noopener" href="https://wa.me/2349067894339">WhatsApp: 0906 789 4339</a><a href="mailto:info@asoherbs.com">info@asoherbs.com</a><a href="'+rel('index.html#services')+'">Consultations Mon–Fri 9am–4pm</a></div>';
  footer.appendChild(fl);}
});
})();


/* Product gallery first enhancements: captions, aria-current, missing swipe/autoplay */
(function(){
 function initTopGalleries(){
  document.querySelectorAll('.ah-top-gallery').forEach(function(gallery){
   var dots=Array.prototype.slice.call(gallery.querySelectorAll('.gallery-dot'));
   var caption=gallery.querySelector('.ah-gallery-caption');
   var img=gallery.querySelector('.gallery-main img');
   var heading=document.querySelector('h1');
   var product=heading?heading.textContent.trim():'Product';
   function sync(){
    var active=dots.findIndex(function(dot){return dot.classList.contains('active')});
    if(active<0)active=0;
    dots.forEach(function(dot,i){
     if(i===active)dot.setAttribute('aria-current','true');
     else dot.removeAttribute('aria-current');
    });
    if(caption&&img&&gallery.getAttribute('data-ah-autoplay')!=='fibrocare'){
     var label=active===0?product+' main product picture':product+' product picture';
     caption.textContent=label+' · Picture '+(active+1)+' of '+dots.length;
     img.alt=label;
    }
   }
   sync();
   if(window.MutationObserver){
    var observer=new MutationObserver(sync);
    dots.forEach(function(dot){observer.observe(dot,{attributes:true,attributeFilter:['class']})});
    if(img)observer.observe(img,{attributes:true,attributeFilter:['src']});
   }
   if(gallery.getAttribute('data-ah-swipe')==='shared'){
    var startX=0;
    gallery.addEventListener('touchstart',function(e){startX=e.changedTouches[0].screenX},{passive:true});
    gallery.addEventListener('touchend',function(e){
     var delta=e.changedTouches[0].screenX-startX;
     if(Math.abs(delta)>45){
      var button=gallery.querySelector(delta<0?'.gallery-next':'.gallery-prev');
      if(button)button.click();
     }
    },{passive:true});
   }
   if(gallery.getAttribute('data-ah-focus-pause')==='shared'&&gallery.getAttribute('data-ah-autoplay')!=='shared'){
    gallery.addEventListener('focusin',function(){gallery.dispatchEvent(new Event('mouseenter'))});
    gallery.addEventListener('focusout',function(){gallery.dispatchEvent(new Event('mouseleave'))});
   }
   if(gallery.getAttribute('data-ah-autoplay')==='shared'){
    var timer=null,resumeTimer=null,paused=false;
    var reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function stop(){if(timer){clearInterval(timer);timer=null}}
    function start(){
     stop();
     if(paused||reduced||document.hidden)return;
     timer=setInterval(function(){
      var next=gallery.querySelector('.gallery-next');
      if(next)next.click();
     },4000);
    }
    function pause(){paused=true;stop();if(resumeTimer)clearTimeout(resumeTimer)}
    function resume(){paused=false;start()}
    gallery.addEventListener('mouseenter',pause);
    gallery.addEventListener('mouseleave',resume);
    gallery.addEventListener('focusin',pause);
    gallery.addEventListener('focusout',resume);
    gallery.addEventListener('touchstart',pause,{passive:true});
    gallery.addEventListener('touchend',function(){
     if(resumeTimer)clearTimeout(resumeTimer);
     resumeTimer=setTimeout(resume,2500);
    },{passive:true});
    gallery.addEventListener('click',function(e){
     if(e.isTrusted&&e.target.closest('.gallery-arrow,.gallery-dot')){
      pause();
      resumeTimer=setTimeout(resume,2500);
     }
    });
    document.addEventListener('visibilitychange',function(){if(document.hidden)stop();else start()});
    start();
   }
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initTopGalleries);
 else initTopGalleries();
})();

/* Annotation fixes 2026-12-30: synced bundle selectors and clickable product pictures */
(function(){
 function initBundleSync(){
  var main=document.querySelector('main');
  if(!main||!main.querySelector('[data-ah-bundle-sync]'))return;
  var selects=Array.prototype.slice.call(main.querySelectorAll('select'));
  var syncing=false;
  selects.forEach(function(select){select.setAttribute('data-ah-bundle-sync','true')});
  function sync(value,source){
   if(syncing)return;
   syncing=true;
   selects.forEach(function(select){
    if(select!==source&&select.value!==value){
     select.value=value;
     select.dispatchEvent(new Event('change',{bubbles:true}));
    }
   });
   syncing=false;
   if(typeof window.updatePrice==='function')window.updatePrice();
  }
  selects.forEach(function(select){
   select.addEventListener('change',function(){sync(select.value,select)});
  });
  document.addEventListener('click',function(event){
   var button=event.target.closest('button');
   if(!button)return;
   var action=button.getAttribute('onclick')||'';
   if(!button.hasAttribute('data-ah-buy')&&!/ToCart|BuyNow|addToCart/.test(action))return;
   var scope=button.closest('.ah-bundle-bar,section,article,div');
   var select=scope?scope.querySelector('select'):null;
   if(select)sync(select.value,select);
  },true);
 }
 function initClickableProducts(){
  document.querySelectorAll('.shop-card,.product-slide,.best-card').forEach(function(card){
   var link=card.querySelector('a.btn[href$=".html"],a.best-image-link[href$=".html"]');
   if(!link)return;
   card.querySelectorAll('img').forEach(function(img){
    if(img.closest('a'))return;
    var wrap=document.createElement('a');
    wrap.className='shop-image-link';
    wrap.href=link.href;
    var name=(card.querySelector('h2,h3,.product-slide-title')||{}).textContent||img.alt||'product';
    wrap.setAttribute('aria-label','View '+name.trim());
    img.parentNode.insertBefore(wrap,img);
    wrap.appendChild(img);
   });
  });
 }
 function init(){initBundleSync();initClickableProducts();}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);
 else init();
})();
