/* RISE · rastreamento unificado (GA4 + Pixel da Meta)
   Mesmos nomes de evento em todas as páginas públicas:
   whatsapp_click (GA4) + Contact (Meta) em todo link para o WhatsApp.
   As landings /metodo/ e /matriculas/ têm o próprio rastreamento e não carregam este arquivo. */
(function(){
  var PIXEL='830244490126610';
  if(!window.fbq){
    !function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
    fbq('init',PIXEL);fbq('track','PageView');
  }
  function pagina(){
    var p=location.pathname;
    if(p==='/'||p==='/index.html')return 'home';
    if(p.indexOf('/blog')===0)return 'blog';
    if(p.indexOf('/portfolio')===0)return 'portfolio';
    return p.replace(/^\/|\/$/g,'').replace(/\//g,'_')||'home';
  }
  document.addEventListener('click',function(e){
    var a=e.target&&e.target.closest?e.target.closest('a[href*="wa.me"],a[href*="api.whatsapp.com"]'):null;
    if(!a)return;
    var local=a.getAttribute('data-cta')||(a.textContent||'').replace(/\s+/g,' ').trim().slice(0,40)||'link';
    if(window.gtag)gtag('event','whatsapp_click',{origem:pagina(),local:local});
    if(window.fbq)fbq('track','Contact',{content_name:pagina()});
  },true);
})();
