import {beginInteraction,finishInteraction,observeFrame} from "../foreground-performance.js?v=0112";
// Reparent the actual repository/chat nodes; no duplicate application, credentials or storage.
export function createChatDock({shell,config:c,w,glyph,navigation,record,onResize}){
 const el=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n};
 const dock=el("aside","awChatDock"),head=el("div","awChatHead"),title=el("strong"),controls=el("div","awChatControls"),scroll=el("div","awChatScroll"),rail=el("aside","awChatRail"),places=new Map();
 let mounted=false,visible=true,explicit=false,savedTop=0;try{const v=localStorage.getItem(c.storageKey);if(v!==null){visible=v==="true";explicit=true}}catch{}
 function button(key,icon,fn){const n=el("button","awIconButton");n.type="button";n.dataset.awLabel=key;n.append(glyph(icon));n.onclick=fn;return n}
 const toggle=button("hideChat","panelRight",()=>setVisible(!visible)),backButton=button("chatBack","chevronLeft",()=>navigation.back()),homeButton=button("chatHome","home",()=>navigation.home());head.append(backButton,homeButton,title,controls,toggle);dock.append(head,scroll);shell.append(dock,rail);dock.hidden=rail.hidden=true;
 shell.style.setProperty("--aw-chat-width",c.widthPx+"px");shell.style.setProperty("--aw-chat-rail",c.railPx+"px");
 function move(node,to){if(!node)return;if(!places.has(node)){const mark=document.createComment("workspace-dock");node.before(mark);places.set(node,mark)}to.append(node)}
 function localize(){title.textContent=w("chatDock");toggle.dataset.awLabel=visible?"hideChat":"showChat";toggle.replaceChildren(glyph(visible?"panelRight":"panelRightOpen"));for(const n of [toggle,backButton,homeButton]){n.title=w(n.dataset.awLabel);n.setAttribute("aria-label",n.title)}toggle.setAttribute("aria-expanded",String(visible))}
 function apply(){if(!visible&&!dock.hidden)savedTop=scroll.scrollTop;dock.hidden=!visible;rail.hidden=visible;(visible?head:rail).append(toggle);shell.dataset.chatVisible=String(visible);localize();onResize();if(visible)requestAnimationFrame(()=>{if(mounted&&visible){scroll.scrollTop=savedTop;window.dispatchEvent(new Event("resize"))}})}
 function layout(){if(!mounted)return;const compact=shell.clientWidth<Math.max(c.compactPx,c.minEditorPx+c.widthPx);shell.dataset.chatCompact=String(compact);if(!explicit&&compact&&visible){visible=false;apply()}onResize()}
 function setVisible(v){const chain=beginInteraction(record,c.event);visible=v;explicit=true;try{localStorage.setItem(c.storageKey,String(v))}catch{}apply();record("ui",c.event,{operation:"chat_dock.toggle",chainId:chain.chainId,ok:true,visible,durationMs:Math.round(performance.now()-chain.start)});observeFrame(record,chain,()=>mounted&&visible===v);finishInteraction(record,chain)}
 function route(){if(!mounted)return;for(const id of ["repoAdd","wsLibrary","wsCloud"])move(document.getElementById(id),controls);for(const id of ["repoMenu","wsMenu","wsCloudMenu"])move(document.getElementById(id),head);backButton.disabled=false;savedTop=0;scroll.scrollTop=0;requestAnimationFrame(()=>{if(mounted)window.dispatchEvent(new Event("resize"))})}
 function mount(){if(mounted)return;mounted=true;for(const id of ["home","workspace"])move(document.getElementById(id),scroll);scroll.dataset.mounted="";route();layout();apply()}
 function unmount(){if(!mounted)return;mounted=false;delete scroll.dataset.mounted;for(const [node,mark] of places){if(mark.isConnected)mark.replaceWith(node);else mark.remove()}places.clear();dock.hidden=rail.hidden=true;delete shell.dataset.chatVisible;delete shell.dataset.chatCompact;requestAnimationFrame(()=>window.dispatchEvent(new Event("resize")))}
 const observer=new ResizeObserver(layout);observer.observe(shell);
 return {mount,unmount,route,layout,localize,contains:node=>dock.contains(node)||rail.contains(node),back(){if(!mounted||!visible)return false;if(navigation.back())return true;setVisible(false);return true}};
}
