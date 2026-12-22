/* guidetour 1.0 · motor de tutorial guiado, sem dependências.
   Uso: GuideTour.init(roteiro). O formato do roteiro está em references/roteiro.md. */
(function(){
"use strict";
var LABELS={tour:"Tour guiado",explore:"Explorar",off:"Sem tutorial",how:"Como usar",next:"Próximo",prev:"Anterior",
  finish:"Concluir",nextItem:"Próximo item",close:"Fechar explicação",seen:"já visto",fresh:"novo",jump:"Ir para…",
  pins:"Pontos",progress:"{c} de {n} vistos",status:"Estado real",explain:"Explicar: ",
  notes:{cost:"Custo",privacy:"Privacidade",req:"Requisito",tip:"Dica"},
  welcomeTour:"Fazer o tour guiado",welcomeExplore:"Explorar livremente",welcomeExploreSub:"Clique no que quiser, na ordem que quiser.",
  legendNew:"Item ainda não visto",legendSeen:"Item já visto",keys:"Teclado: ← → navegam · Esc fecha"};

function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!=null)e.innerHTML=html;return e}
function visible(e){return !!e&&e.getClientRects().length>0}
function esc(s){return window.CSS&&CSS.escape?CSS.escape(s):String(s).replace(/"/g,'\\"')}

function init(cfg){
  cfg=cfg||{};
  var L=Object.assign({},LABELS,cfg.labels||{});L.notes=Object.assign({},LABELS.notes,(cfg.labels||{}).notes||{});
  var tips=cfg.tips||{},tour=(cfg.tour||[]).filter(function(id){return tips[id]}),areas=cfg.areas||{};
  var key=cfg.storageKey||("guidetour:"+location.pathname);
  var st={mode:"explore",sel:null,ti:0,hover:null,view:null,lastFocus:null};
  var seen=new Set();try{seen=new Set(JSON.parse(localStorage.getItem(key)||"[]"))}catch(e){}
  function saveSeen(){try{localStorage.setItem(key,JSON.stringify(Array.from(seen)))}catch(e){}}
  var narrow=function(){return matchMedia("(max-width:860px)").matches};

  /* telas (modo réplica/apresentação com várias vistas) */
  var viewEls=Array.prototype.slice.call(document.querySelectorAll("[data-gt-view]"));
  var views=cfg.views||viewEls.map(function(v){return{id:v.getAttribute("data-gt-view"),label:v.getAttribute("data-gt-label")||v.getAttribute("data-gt-view")}});
  function viewLabel(id){for(var i=0;i<views.length;i++)if(views[i].id===id)return views[i].label;return areas[id]||id}
  function scroller(n){while(n&&n!==document.body){var s=getComputedStyle(n);if(/(auto|scroll)/.test(s.overflowY)&&n.scrollHeight>n.clientHeight)return n;n=n.parentElement}return null}
  function showView(id){
    if(!id||st.view===id||!viewEls.length)return;
    st.view=id;
    viewEls.forEach(function(v){v.hidden=v.getAttribute("data-gt-view")!==id});
    document.querySelectorAll("[data-gt-nav]").forEach(function(n){n.classList.toggle(cfg.navActiveClass||"on",n.getAttribute("data-gt-nav")===id)});
    document.querySelectorAll("[data-gt-viewname]").forEach(function(n){n.textContent=viewLabel(id)});
    var cur=viewEls.filter(function(v){return !v.hidden})[0],sc=cur&&scroller(cur.parentElement);if(sc)sc.scrollTop=0;
    if(typeof cfg.onView==="function")cfg.onView(id);
  }

  /* resolve o elemento de cada item */
  function find(id){
    var t=tips[id];if(!t)return null;
    var list=document.querySelectorAll(t.target||('[data-gt="'+esc(id)+'"]'));
    for(var i=0;i<list.length;i++)if(visible(list[i]))return list[i];
    return null;
  }
  var map=new Map();
  function rebuild(){map=new Map();Object.keys(tips).forEach(function(id){if(tips[id].click===false)return;var e=find(id);if(e&&!map.has(e))map.set(e,id)})}
  function idFrom(n){while(n&&n!==document.documentElement){if(map.has(n))return map.get(n);n=n.parentElement}return null}
  function visibleIds(){var out=[];Object.keys(tips).forEach(function(id){if(tips[id].pin===false)return;if(find(id))out.push(id)});return out}

  /* camada visual */
  var layer=el("div","gt-layer");layer.setAttribute("data-guidetour","");
  var spot=el("div","gt-spot"),ring=el("div","gt-ring"),pins=el("div","gt-pins");ring.hidden=true;
  var card=el("div","gt-card");card.hidden=true;card.tabIndex=-1;card.setAttribute("role","dialog");card.setAttribute("aria-modal","false");card.setAttribute("aria-labelledby","gt-title");
  card.innerHTML='<div class="gt-top"><span class="gt-area"></span><span class="gt-kind"></span><span class="gt-n"></span>'+
    '<button class="gt-x" aria-label="'+L.close+'"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>'+
    '<h2 class="gt-title" id="gt-title"></h2><p class="gt-body"></p>'+
    '<div class="gt-how"><div class="gt-how-t">'+L.how+'</div><ol class="gt-steps"></ol></div>'+
    '<div class="gt-notes"></div><div class="gt-status"></div>'+
    '<div class="gt-foot"><button class="gt-btn gt-prev">'+L.prev+'</button><span class="gt-track"><i></i></span><button class="gt-btn gt-p gt-next">'+L.next+'</button></div>';
  var q=function(s){return card.querySelector(s)};
  layer.appendChild(spot);layer.appendChild(ring);layer.appendChild(pins);layer.appendChild(card);

  /* controles */
  var dock=el("div","gt-dock");
  dock.innerHTML='<div class="gt-seg" role="group" aria-label="Modo do tutorial"><button data-m="tour" aria-pressed="false">'+L.tour+'</button><button data-m="explore" aria-pressed="true">'+L.explore+'</button><button data-m="off" aria-pressed="false">'+L.off+'</button></div>'+
    '<label><input type="checkbox" class="gt-pinbox" checked> '+L.pins+'</label>'+
    (views.length>1?'<select class="gt-jump" aria-label="'+L.jump+'"><option value="">'+L.jump+'</option>'+views.map(function(v){return'<option value="'+v.id+'">'+v.label+'</option>'}).join("")+'</select>':"")+
    '<span class="gt-prog"><span class="gt-cnt"></span><span class="gt-bar"><i></i></span></span>';
  var mount=cfg.dockMount&&document.querySelector(cfg.dockMount);
  if(mount){mount.appendChild(dock);mount.classList.add("gt-layer")}else{dock.classList.add("gt-float");layer.appendChild(dock)}

  var welcome=null;
  if(cfg.welcome!==false){
    var w=cfg.welcome||{};
    welcome=el("div","gt-welcome");
    welcome.innerHTML='<div class="gt-w" role="dialog" aria-modal="true" aria-labelledby="gt-wt">'+(w.eyebrow?'<div class="gt-top"><span class="gt-area">'+w.eyebrow+'</span></div>':"")+
      '<h1 id="gt-wt">'+(w.title||"Conheça cada parte desta página.")+'</h1><p>'+(w.text||"Tudo fica apagado. Clique em qualquer parte para acender e ler o que ela faz.")+'</p>'+
      '<div class="gt-wopts">'+(tour.length?'<button class="gt-wopt gt-p" data-w="tour"><b>'+(w.tourLabel||L.welcomeTour)+'</b><span>'+(w.tourSub||(tour.length+" paradas, na ordem de uso."))+'</span></button>':"")+
      '<button class="gt-wopt" data-w="explore"><b>'+(w.exploreLabel||L.welcomeExplore)+'</b><span>'+(w.exploreSub||L.welcomeExploreSub)+'</span></button></div>'+
      '<div class="gt-legend"><span><i></i>'+L.legendNew+'</span><span><i class="gt-o"></i>'+L.legendSeen+'</span><span>'+L.keys+'</span></div></div>';
    layer.appendChild(welcome);
  }
  document.body.appendChild(layer);
  if(!tour.length)dock.querySelector('[data-m="tour"]').hidden=true;

  /* posicionamento */
  function place(target,box,pad){
    if(!target){var px=box.style.top.slice(-2)==="px";box.style.top=px?(parseFloat(box.style.top)+(parseFloat(box.style.height)||0)/2)+"px":"50%";box.style.left=px?(parseFloat(box.style.left)+(parseFloat(box.style.width)||0)/2)+"px":"50%";box.style.width="0px";box.style.height="0px";return}
    var r=target.getBoundingClientRect(),big=r.width>innerWidth*.85&&r.height>innerHeight*.7;pad=big?-2:(pad==null?6:pad);
    box.style.top=(r.top-pad)+"px";box.style.left=(r.left-pad)+"px";box.style.width=(r.width+pad*2)+"px";box.style.height=(r.height+pad*2)+"px";
  }
  function drawPins(){
    pins.innerHTML="";if(st.mode==="off")return;
    var vw=innerWidth,vh=innerHeight;
    visibleIds().forEach(function(id){
      var r=find(id).getBoundingClientRect();if(r.bottom<0||r.top>vh||r.right<0||r.left>vw)return;
      var p=el("button","gt-pin"+(seen.has(id)?" gt-seen":""));
      p.style.left=Math.min(r.right-4,vw-12)+"px";p.style.top=Math.max(r.top+4,12)+"px";
      p.setAttribute("aria-label",L.explain+String(tips[id].title).replace(/<[^>]+>/g,""));
      p.addEventListener("click",function(e){e.stopPropagation();pick(id)});
      pins.appendChild(p);
    });
  }
  function placeCard(target){
    if(narrow()){card.classList.add("gt-sheet");return}
    card.classList.remove("gt-sheet");
    var r=target.getBoundingClientRect(),w=card.offsetWidth,h=card.offsetHeight,vw=innerWidth,vh=innerHeight,g=18,left,top;
    var big=r.width>vw*.85&&r.height>vh*.7;
    if(big){left=vw-w-32;top=vh-h-32}
    else if(r.right+g+w<vw-16){left=r.right+g;top=r.top}
    else if(r.left-g-w>16){left=r.left-g-w;top=r.top}
    else if(r.bottom+g+h<vh-16){top=r.bottom+g;left=r.left}
    else if(r.top-g-h>16){top=r.top-g-h;left=r.left}
    else{left=vw-w-24;top=vh-h-24}
    card.style.left=Math.max(16,Math.min(left,vw-w-16))+"px";
    card.style.top=Math.max(16,Math.min(top,vh-h-16))+"px";
  }
  function progress(){
    var n=Object.keys(tips).filter(function(k){return tips[k].pin!==false}).length,c=Array.from(seen).filter(function(k){return tips[k]&&tips[k].pin!==false}).length;
    dock.querySelector(".gt-cnt").textContent=L.progress.replace("{c}",c).replace("{n}",n);
    dock.querySelector(".gt-bar i").style.width=(n?c/n*100:0)+"%";
  }
  function refresh(){
    if(st.mode==="off")return;
    rebuild();
    var t=st.sel?find(st.sel):st.hover;
    place(t,spot);spot.classList.toggle("gt-lock",!!st.sel);
    drawPins();
    if(st.sel&&t)placeCard(t);
  }

  /* conteúdo do cartão */
  function areaOf(t){return t.area||areas[t.go||t.view]||viewLabel(t.go||t.view)||areas._||""}
  function fill(id){
    var t=tips[id],a=areaOf(t);
    q(".gt-area").textContent=a||"";
    q(".gt-kind").textContent=t.kind&&t.kind!==a?t.kind:"";
    q(".gt-title").innerHTML=t.title;q(".gt-body").innerHTML=t.body||"";
    q(".gt-how").hidden=!(t.steps&&t.steps.length);
    q(".gt-steps").innerHTML=(t.steps||[]).map(function(s){return"<li><span>"+s+"</span></li>"}).join("");
    q(".gt-notes").innerHTML=(t.notes||[]).map(function(n){return'<div class="gt-note '+n[0]+'"><b>'+(L.notes[n[0]]||n[0])+"</b><span>"+n[1]+"</span></div>"}).join("");
    q(".gt-status").hidden=!t.status;
    q(".gt-status").innerHTML=t.status?"<span>"+(cfg.statusLabel||L.status)+"</span><span>"+t.status+"</span>":"";
    var prev=q(".gt-prev"),next=q(".gt-next"),track=q(".gt-track i");
    if(st.mode==="tour"){
      q(".gt-n").textContent=(st.ti+1)+" / "+tour.length;prev.disabled=st.ti===0;next.disabled=false;
      next.textContent=st.ti===tour.length-1?L.finish:L.next;track.style.width=((st.ti+1)/tour.length*100)+"%";
    }else{
      var list=visibleIds(),i=list.indexOf(id);
      q(".gt-n").textContent=seen.has(id)?L.seen:L.fresh;prev.disabled=i<=0;next.disabled=i<0||i>=list.length-1;
      next.textContent=L.nextItem;track.style.width=list.length?((i+1)/list.length*100)+"%":"0";
    }
  }
  function pick(id,fromTour){
    var t=tips[id];if(!t)return;
    if(!fromTour&&st.mode==="tour")setMode("explore",true);
    if(st.mode==="off")setMode("explore",true);
    if(welcome)welcome.hidden=true;
    if(t.go)showView(t.go);else if(t.view)showView(t.view);
    var target=find(id);if(!target){if(st.mode==="tour")step(1);return}
    if(!card.contains(document.activeElement))st.lastFocus=document.activeElement;
    st.sel=id;st.hover=null;ring.hidden=true;
    var r=target.getBoundingClientRect();
    if(!(r.width>innerWidth*.85&&r.height>innerHeight*.7)){
      if(narrow()){target.scrollIntoView({block:"start"});var hdr=cfg.stickyOffset||80;if(target.getBoundingClientRect().top<hdr)scrollBy(0,-hdr)}
      else target.scrollIntoView({block:"nearest",inline:"nearest"});
    }
    fill(id);card.hidden=false;card.classList.add("gt-enter");
    requestAnimationFrame(function(){refresh();requestAnimationFrame(function(){card.classList.remove("gt-enter");card.focus({preventScroll:true})})});
    seen.add(id);saveSeen();progress();
    try{history.replaceState(null,"","#gt-"+id)}catch(e){}
  }
  function close(){
    st.sel=null;card.hidden=true;refresh();
    try{history.replaceState(null,"",location.pathname+location.search)}catch(e){}
    if(st.lastFocus&&document.contains(st.lastFocus))try{st.lastFocus.focus({preventScroll:true})}catch(e){}
  }
  function step(d){
    if(st.mode==="tour"){var n=st.ti+d;if(n>=tour.length){setMode("explore");return}if(n<0)return;st.ti=n;pick(tour[n],true)}
    else{var list=visibleIds(),i=list.indexOf(st.sel)+d;if(i>=0&&i<list.length)pick(list[i])}
  }
  function setMode(m,keepSel){
    st.mode=m;layer.classList.toggle("gt-off",m==="off");
    dock.querySelectorAll(".gt-seg button").forEach(function(b){b.setAttribute("aria-pressed",String(b.getAttribute("data-m")===m))});
    if(m==="tour"){if(welcome)welcome.hidden=true;st.ti=0;pick(tour[0],true)}
    else if(m==="off"){st.sel=null;card.hidden=true;ring.hidden=true;pins.innerHTML="";try{history.replaceState(null,"",location.pathname+location.search)}catch(e){}}
    else if(!keepSel)close();
    if(m!=="off")refresh();
  }

  /* eventos */
  document.addEventListener("click",function(e){
    if(layer.contains(e.target)||dock.contains(e.target))return;
    if(welcome&&!welcome.hidden)return;
    if(st.mode==="off"){var nav=e.target.closest&&e.target.closest("[data-gt-nav]");if(nav)showView(nav.getAttribute("data-gt-nav"));return}
    var id=idFrom(e.target);
    if(!id){if(st.sel&&!(cfg.keepOpenOnOutsideClick))close();return}
    e.preventDefault();e.stopPropagation();pick(id);
  },true);
  document.addEventListener("mousemove",function(e){
    if(st.mode==="off"||(welcome&&!welcome.hidden)||layer.contains(e.target))return;
    var id=idFrom(e.target);
    if(!id){ring.hidden=true;if(!st.sel&&st.hover){st.hover=null;place(null,spot)}return}
    var t=find(id);
    if(st.sel){if(id===st.sel){ring.hidden=true;return}ring.hidden=false;place(t,ring,4);return}
    if(st.hover!==t){st.hover=t;place(t,spot)}
  },{passive:true});
  q(".gt-x").addEventListener("click",function(){st.mode==="tour"?setMode("explore"):close()});
  q(".gt-next").addEventListener("click",function(){step(1)});
  q(".gt-prev").addEventListener("click",function(){step(-1)});
  dock.querySelectorAll(".gt-seg button").forEach(function(b){b.addEventListener("click",function(){if(welcome)welcome.hidden=true;setMode(b.getAttribute("data-m"))})});
  dock.querySelector(".gt-pinbox").addEventListener("change",function(e){layer.classList.toggle("gt-nopins",!e.target.checked)});
  var jump=dock.querySelector(".gt-jump");
  if(jump)jump.addEventListener("change",function(){var v=jump.value;jump.value="";if(!v)return;if(welcome)welcome.hidden=true;if(st.mode==="tour")setMode("explore");close();showView(v);requestAnimationFrame(refresh)});
  if(welcome)welcome.querySelectorAll("[data-w]").forEach(function(b){b.addEventListener("click",function(){welcome.hidden=true;setMode(b.getAttribute("data-w"))})});
  document.addEventListener("keydown",function(e){
    if(welcome&&!welcome.hidden)return;
    var tag=(document.activeElement&&document.activeElement.tagName)||"";if(/INPUT|TEXTAREA|SELECT/.test(tag))return;
    if(e.key==="Escape"&&st.sel){st.mode==="tour"?setMode("explore"):close()}
    if(e.key==="ArrowRight"&&st.sel){e.preventDefault();step(1)}
    if(e.key==="ArrowLeft"&&st.sel){e.preventDefault();step(-1)}
  });
  var raf=0;function req(){cancelAnimationFrame(raf);raf=requestAnimationFrame(refresh)}
  addEventListener("resize",req);document.addEventListener("scroll",req,{capture:true,passive:true});
  if(window.ResizeObserver)new ResizeObserver(req).observe(document.body);
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(req);

  /* início */
  if(viewEls.length){var first=viewEls.filter(function(v){return !v.hidden})[0]||viewEls[0];st.view=null;showView(cfg.startView||first.getAttribute("data-gt-view"))}
  progress();refresh();
  var h=(location.hash||"").slice(1);
  if(h.indexOf("gt-")===0&&tips[h.slice(3)]){if(welcome)welcome.hidden=true;pick(h.slice(3))}
  else if(!welcome){setMode(cfg.mode||"explore")}

  return {pick:pick,setMode:setMode,showView:showView,next:function(){step(1)},prev:function(){step(-1)},close:close,refresh:refresh};
}
window.GuideTour={init:init,version:"1.1.1"};
})();
