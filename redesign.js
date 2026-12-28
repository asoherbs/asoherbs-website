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
var shortConcerns=[
 ['Fertility','fallosure-kit.html','\u2766'],['Uterine','fibrocare-tea.html','\u273f'],
 ['Digestion','dang-shen-tea.html','\u25cb'],['Balance','cang-zhu-tea.html','\u25d0'],
 ['Liver','liver-comfort-tea.html','\u2766'],['Circulation','dong-quai-tea.html','\u2665'],
 ['Kidney','kidney-care-tea.html','\u25cf'],['Metabolic','an-ho-tea.html','\u2600'],
 ['Clarity','brain-cleansing-tea.html','\u2726'],['Calm','stress-relief-tea.html','\u263e']];
document.addEventListener('DOMContentLoaded',function(){
 /* calm top: simple trust line, search icon in header */
 var top=document.querySelector('.topline');
 if(!top){top=document.createElement('div');top.className='topline';document.body.prepend(top);}
 top.textContent='FREE DELIVERY ANYWHERE IN NIGERIA';
 var header=document.querySelector('header');
 if(header&&!header.querySelector('.ah-search')){
  var sb=document.createElement('button');sb.className='ah-search';sb.type='button';
  sb.setAttribute('aria-label','Search products and concerns');sb.innerHTML='&#128269;';
  var cart=header.querySelector('.cartbtn');
  if(cart)header.insertBefore(sb,cart);else header.appendChild(sb);
  sb.addEventListener('click',function(){var sh=document.getElementById('ahSheet');if(sh){sh.classList.add('open');var i=sh.querySelector('.ah-sheet-search');if(i)setTimeout(function(){i.focus()},60);}});
 }
 /* shop by concern circles: after hero on home, before grid on shop */
 function concernBlock(){
  var d=document.createElement('section');d.className='ah-concerns';
  d.innerHTML='<h2>Shop by concern</h2><div class="ah-concern-row">'+
   shortConcerns.map(function(c){return '<a class="ah-concern-item" href="'+rel(c[1])+'"><span class="ah-concern-circle">'+c[2]+'</span>'+c[0]+'</a>'}).join('')+'</div>';
  return d;
 }
 var hero=document.querySelector('.hero');
 if(hero&&!document.querySelector('.ah-concerns'))hero.after(concernBlock());
 var sg=document.querySelector('.shop-grid');
 if(sg&&!document.querySelector('.ah-concerns'))sg.before(concernBlock());
 /* trust badges row after bestsellers / shop grid */
 function badgeBlock(){
  var d=document.createElement('section');d.className='ah-badges';d.setAttribute('aria-label','Why shop with Aso Herbs');
  d.innerHTML='<div class="ah-badge"><strong>Free delivery in Nigeria</strong>Abuja 1 to 3 days, other states 4 to 7 working days.</div>'+
  '<div class="ah-badge"><strong>Secure payment</strong>Card, transfer or USSD through Paystack.</div>'+
  '<div class="ah-badge"><strong>Real human support</strong>Chat with us on WhatsApp, 0906 789 4339.</div>'+
  '<div class="ah-badge"><strong>Customer reviews</strong><a href="'+rel('reviews/')+'">Read what customers say</a>.</div>';
  return d;
 }
 var showcase=document.querySelector('.product-showcase');
 if(showcase&&!document.querySelector('.ah-badges'))showcase.after(badgeBlock());
 else if(sg&&!document.querySelector('.ah-badges'))sg.after(badgeBlock());
 var buy=document.querySelector('.sf1-quickbuy');
 if(buy&&!document.querySelector('.ah-badges'))buy.after(badgeBlock());
 var heroActions=document.querySelector('.hero-actions');
 if(heroActions&&!document.querySelector('.ah-badges')&&document.querySelector('.hero-price'))heroActions.closest('section').after(badgeBlock());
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
 sheet.innerHTML='<div class="ah-sheet-panel" role="dialog" aria-label="Shop by concern"><button class="ah-close" aria-label="Close">&times;</button><h2>Shop by concern</h2><input class="ah-sheet-search" type="search" placeholder="Search a concern or product" aria-label="Search a concern or product"><p>Wellness support, formulated with care. Free delivery anywhere in Nigeria.</p>'+
  concerns.map(function(c){return '<a class="ah-concern" href="'+rel(c[1])+'"><span>'+c[0]+'</span><span>&rsaquo;</span></a>'}).join('')+
  '<a class="ah-concern" href="'+rel('reviews/')+'"><span>Customer reviews</span><span>&rsaquo;</span></a>'+
  '<a class="ah-concern" href="'+rel('track-order/')+'"><span>Track your order</span><span>&rsaquo;</span></a>'+
  '<a class="ah-wa" target="_blank" rel="noopener" href="https://wa.me/2349067894339?text=Hello%20Aso%20Herbs%2C%20I%27d%20like%20a%20consultation.">Consult on WhatsApp: 0906 789 4339</a></div>';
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
 '<button type="button" class="ah-explore" id="ahExplore"><span class="ic">&#10022;</span>Explore</button>'+
 '<a href="'+rel('index.html?cart=open')+'"><span class="ic">&#128717;</span>Cart '+(count?' <span class="ah-cartcount">'+count+'</span>':'')+'</a>'+
 '<a href="'+rel('track-order/')+'"><span class="ic">&#128100;</span>Account</a>';
 document.body.appendChild(nav);
 document.getElementById('ahExplore').addEventListener('click',openSheet);
 /* footer links */
 var footer=document.querySelector('footer');
 if(footer&&!footer.querySelector('.ah-footer-links')){
  var fl=document.createElement('div');fl.className='ah-footer-links';
  fl.innerHTML='<div><h3>Shop</h3><a href="'+rel('fallosure-kit.html')+'">Fallosure Kit, &#8358;167,000</a><a href="'+rel('shop.html')+'">All herbal teas, from &#8358;27,000</a><a href="'+rel('reviews/')+'">Customer reviews</a></div>'+
  '<div><h3>Customer support</h3><a href="'+rel('track-order/')+'">Track Order</a><a href="'+rel('index.html#faq')+'">FAQ</a><a href="'+rel('privacy.html')+'">Privacy Policy</a></div>'+
  '<div><h3>Get in touch</h3><a target="_blank" rel="noopener" href="https://wa.me/2349067894339">WhatsApp: 0906 789 4339</a><a href="mailto:info@asoherbs.com">info@asoherbs.com</a><a href="'+rel('index.html#services')+'">Consultations Mon–Fri 9am–4pm</a></div>';
  footer.appendChild(fl);}
});
})();
