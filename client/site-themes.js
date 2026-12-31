(function(){
  "use strict";
  var KEY="veyrion.site.theme";
  var LEGACY_KEY="veyrion.auth.theme";
  var themes=[["dark","Dark"],["light","Light"],["oled","OLED"],["midnight","Midnight"],["forest","Forest"],["ocean","Ocean"],["sand","Sand"],["rose","Rose"],["slate","Slate"],["system","System"]];
  var icons={
    dark:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.1A8.6 8.6 0 0 1 8.9 3.8 8.8 8.8 0 1 0 20.2 15.1Z"/></svg>',
    light:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>',
    oled:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/></svg>',
    midnight:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 1.7 6.3L20 10l-6.3 1.7L12 18l-1.7-6.3L4 10l6.3-1.7L12 2Z"/></svg>',
    forest:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4C11 4 5 7 5 14a6 6 0 0 0 6 6c7 0 9-7 9-16Z"/><path d="M3 21c4-6 8-9 14-13"/></svg>',
    ocean:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 8c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2M2 14c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2"/></svg>',
    sand:'<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M3 20h18M5 16h14"/></svg>',
    rose:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12c-5-7 2-10 4-6 5-1 6 6-1 7 7 2 4 9-1 7-3 5-9 1-6-4-6-3-2-9 4-4Z"/><circle cx="12" cy="12" r="2"/></svg>',
    slate:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 18h12a4 4 0 0 0 .4-8A6.5 6.5 0 0 0 6 9a4.5 4.5 0 0 0 0 9Z"/></svg>',
    system:'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 0 18V3Z"/><circle cx="12" cy="12" r="9"/></svg>'
  };
  function valid(theme){return themes.some(function(t){return t[0]===theme})}
  var RETENTION=90*24*60*60*1000;
  function saved(){
    try{
      var raw=localStorage.getItem(KEY);
      var legacy=localStorage.getItem(LEGACY_KEY);
      if(legacy!==null)localStorage.removeItem(LEGACY_KEY);
      if(valid(raw)||(!raw&&valid(legacy))){
        var theme=raw||legacy;
        localStorage.setItem(KEY,JSON.stringify({theme:theme,expiresAt:Date.now()+RETENTION}));
        return theme;
      }
      if(raw){
        var entry=null;
        try{entry=JSON.parse(raw)}catch(_){}
        if(entry&&valid(entry.theme)&&Number.isFinite(entry.expiresAt)&&entry.expiresAt>Date.now())return entry.theme;
        localStorage.removeItem(KEY);
      }
    }catch(_){}
    return "";
  }
  function updateControl(control,theme){
    var trigger=control&&control.querySelector(".site-theme-trigger"),menu=control&&control.querySelector(".site-theme-menu");
    if(trigger){trigger.innerHTML=icons[theme];var label=theme==="oled"?"OLED":theme.charAt(0).toUpperCase()+theme.slice(1);trigger.title="Appearance: "+label;trigger.setAttribute("aria-label",trigger.title+". Choose site appearance.");}
    if(menu)Array.prototype.forEach.call(menu.querySelectorAll("[data-theme]"),function(option){option.setAttribute("aria-pressed",String(option.dataset.theme===theme));});
    if(menu&&trigger)trigger.setAttribute("aria-expanded",String(!menu.hidden));
  }
  function apply(theme,persist){
    if(!valid(theme))theme="dark";
    var root=document.documentElement;
    root.setAttribute("data-veyrion-theme",theme);
    root.style.colorScheme=(theme==="light"||(theme==="system"&&window.matchMedia("(prefers-color-scheme: light)").matches))?"light":"dark";
    var card=document.querySelector("#auth-modal .auth-modal__card");
    if(card)card.dataset.theme=theme;
    if(persist!==false){try{localStorage.setItem(KEY,JSON.stringify({theme:theme,expiresAt:Date.now()+RETENTION}))}catch(_){}}
    Array.prototype.forEach.call(document.querySelectorAll(".site-theme-control"),function(control){updateControl(control,theme)});
    return theme;
  }
  function createControl(){
    if(document.querySelector(".site-theme-control"))return;
    var header=document.querySelector(".header__inner");
    var control=document.createElement("div");control.className="site-theme-control";
    var trigger=document.createElement("button");trigger.type="button";trigger.className="site-theme-trigger";trigger.setAttribute("aria-controls","site-theme-panel");trigger.setAttribute("aria-expanded","false");trigger.setAttribute("aria-label","Choose site appearance");trigger.title="Choose site appearance";
    var menu=document.createElement("div");menu.className="site-theme-menu";menu.id="site-theme-panel";menu.hidden=true;menu.setAttribute("role","group");menu.setAttribute("aria-label","Site appearance");
    themes.forEach(function(item){var option=document.createElement("button");option.type="button";option.className="site-theme-option";option.dataset.theme=item[0];option.setAttribute("aria-pressed","false");option.innerHTML='<span class="site-theme-swatch site-theme-swatch--'+item[0]+'" aria-hidden="true"></span><span>'+item[1]+'</span><span class="site-theme-option__check" aria-hidden="true">✓</span>';menu.appendChild(option)});
    control.appendChild(trigger);control.appendChild(menu);
    trigger.addEventListener("click",function(e){e.stopPropagation();menu.hidden=!menu.hidden;trigger.setAttribute("aria-expanded",String(!menu.hidden))});
    menu.addEventListener("click",function(e){var option=e.target.closest("[data-theme]");if(!option)return;apply(option.dataset.theme,true);menu.hidden=true;trigger.setAttribute("aria-expanded","false");trigger.focus()});
    document.addEventListener("click",function(e){if(!control.contains(e.target)){menu.hidden=true;trigger.setAttribute("aria-expanded","false")}});
    document.addEventListener("keydown",function(e){if(e.key==="Escape"&&!menu.hidden){menu.hidden=true;trigger.setAttribute("aria-expanded","false");trigger.focus()}});
    if(header){var brand=header.querySelector(".header__brand");if(brand&&brand.nextSibling)header.insertBefore(control,brand.nextSibling);else header.insertBefore(control,header.firstChild)}
    else{control.classList.add("site-theme-fallback");document.body.appendChild(control)}
    updateControl(control,saved()||"dark");
  }
  function createExplorer(){
    if(document.querySelector(".site-explorer"))return;
    var groups=[
      ["Start here",[["Home","/"],["FixProof","/fixproof"],["Services","/services"],["Case Studies","/case-studies"],["Process","/process"],["About","/about"],["Contact","/contact"],["Account","/account"]]],
      ["What we do",[["Backend","/backend"],["Frontend","/frontend"],["SaaS","/saas"],["Games","/games"],["Security","/security"],["Phone Repair","/phone-repair"]]],
      ["Resources",[["Blog","/blog"],["Docs","/docs"],["FAQ","/faq"],["Open Source","/opensource"],["Changelog","/changelog"],["Careers","/careers"]]],
      ["Site policies",[["Terms","/terms"],["Privacy","/privacy"],["Cookies","/cookies"]]]
    ];
    function route(path){return path.replace(/\.html$/i,"").replace(/\/index$/i,"/").replace(/\/$/,"")||"/"}
    var control=document.createElement("div");control.className="site-explorer";
    var trigger=document.createElement("button");trigger.type="button";trigger.className="site-explorer__trigger";
    trigger.setAttribute("aria-label","Explore Veyrion pages");trigger.setAttribute("aria-expanded","false");trigger.setAttribute("aria-controls","site-explorer-panel");
    trigger.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg><span>Explore</span>';
    var panel=document.createElement("nav");panel.id="site-explorer-panel";panel.className="site-explorer__panel";panel.hidden=true;panel.setAttribute("aria-label","Explore Veyrion pages");
    var search=document.createElement("input");search.type="search";search.className="site-explorer__search";search.placeholder="Find a page…";search.autocomplete="off";search.setAttribute("aria-label","Find a site page");
    var sections=document.createElement("div");sections.className="site-explorer__sections";
    var empty=document.createElement("p");empty.className="site-explorer__empty";empty.textContent="No pages match.";empty.setAttribute("role","status");empty.hidden=true;
    groups.forEach(function(entry){
      var group=document.createElement("div");group.className="site-explorer__group";
      var title=document.createElement("p");title.textContent=entry[0];group.appendChild(title);
      var list=document.createElement("ul");
      entry[1].forEach(function(page){
        var li=document.createElement("li"),link=document.createElement("a");
        link.href=page[1];link.textContent=page[0];
        if(route(location.pathname)===page[1])link.setAttribute("aria-current","page");
        li.appendChild(link);list.appendChild(li);
      });group.appendChild(list);sections.appendChild(group);
    });
    panel.append(search,sections,empty);control.append(trigger,panel);
    function filter(){
      var query=search.value.trim().toLowerCase(),visible=0;
      Array.prototype.forEach.call(sections.children,function(group){
        var count=0;
        Array.prototype.forEach.call(group.querySelectorAll("li"),function(item){
          var link=item.firstElementChild;
          item.hidden=!(link.textContent+" "+link.pathname).toLowerCase().includes(query);
          if(!item.hidden)count++;
        });
        group.hidden=!count;visible+=count;
      });
      empty.hidden=visible!==0;
    }
    function close(refocus){
      if(panel.hidden)return;
      panel.hidden=true;trigger.setAttribute("aria-expanded","false");search.value="";filter();
      if(refocus)trigger.focus();
    }
    trigger.addEventListener("click",function(){
      if(!panel.hidden){close(false);return}
      panel.hidden=false;trigger.setAttribute("aria-expanded","true");
      // Do not open the phone keyboard until the visitor chooses Search.
      if(window.matchMedia("(pointer:fine)").matches)search.focus();
    });
    search.addEventListener("input",filter);search.addEventListener("search",filter);
    document.addEventListener("click",function(e){if(!control.contains(e.target))close(false)});
    control.addEventListener("focusout",function(e){if(e.relatedTarget&&!control.contains(e.relatedTarget))close(false)});
    control.addEventListener("keydown",function(e){
      if(e.key==="Escape"&&!panel.hidden){e.preventDefault();e.stopPropagation();close(true)}
    });
    var header=document.querySelector(".header__inner"),brand=header&&header.querySelector(".header__brand");
    if(brand){brand.insertAdjacentElement("afterend",control);header.classList.add("header__inner--explorer");}
    else if(header)header.prepend(control);
    else{control.classList.add("site-explorer--fallback");document.body.appendChild(control)}
  }
  var initial=saved()||"dark";
  apply(initial,false);
  function init(){createControl();createExplorer();apply(saved()||"dark",false)}
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",init,{once:true});else init();
  window.addEventListener("storage",function(e){if(e.key===KEY||e.key===null)apply(saved()||"dark",false)});
  var media=window.matchMedia("(prefers-color-scheme: light)");
  if(media.addEventListener)media.addEventListener("change",function(){if(saved()==="system")apply("system",false)});
  window.VeyrionTheme={apply:apply,get:function(){return saved()||"dark"},themes:themes.map(function(t){return t[0]})};
})();