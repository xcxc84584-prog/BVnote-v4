import {createRemoteAgentPanel} from "./remote-agent-ui.js?v=0098";
import {CORE} from "./linkcore.js?v=0098";
import {createAgentConfirmation} from "./agent-confirm-ui.js?v=0098";
import {localPSWords} from "./local-ps-language.js?v=0098";
import {managedModulePaths,buildSetup,validPort,blockedPort,validToken,windowsCandidate,verifyLocalPS,loopbackPermission,pairOutcome} from "./local-ps-setup.js?v=0098";
import {beginInteraction,observeFrame,finishInteraction,readRateKBps} from "./foreground-performance.js?v=0098";
import {perf} from "./performance-monitor.js?v=0098";
const C=CORE.agentAPI.localPS,E=C.events,M=C.metrics,L=CORE.agentMenu.layout;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
export function initLocalPS({t,record,context,glyph,openPermissions,pathControl,loginCredential,recoverLogin}){
 const dialog=el("dialog",undefined,"responsiveConfigDialog localPSDialog");dialog.id="localPSDialog";dialog.setAttribute("aria-labelledby","localPSTitle");document.body.append(dialog);
 let page=0,format=C.formats[0],generated=false,port="",token="",paired=null,owner=null,epoch=0,busy=false,notice="",abort=null,raf=0,chain=null,detail="",tested=false;
 const tr=k=>t("localPS."+k),active=id=>dialog.open&&epoch===id&&context().user?.sub===owner;
 const confirmation=createAgentConfirmation({t,record,active:()=>dialog.open&&!busy&&(page===3&&!!paired||!windowsCandidate(navigator))&&context().user?.sub===owner});
 const remotePanel=createRemoteAgentPanel({record,context,loginCredential,recoverLogin,confirm:message=>confirmation.ask(message),active:()=>dialog.open&&context().user?.sub===owner,paired:()=>paired?{deviceId:paired.deviceId,port:Number(port),token}:null});
 function forgetPair(event){if(busy)return;void pathControl?.disconnect();track(event);paired=null;token="";port="";generated=false;tested=false;go(0)}
 async function confirmForget(){const id=epoch;if(await confirmation.ask(tr("forgetConfirm"))&&active(id)&&!busy&&page===3&&paired)forgetPair(E.forget)}
 const button=(key,fn,cls="",disabled=false,icon=null)=>{const b=el("button",tr(key),cls);b.type="button";b.disabled=disabled;b.onclick=fn;if(icon)b.prepend(glyph(icon));return b};
 function track(event,ok=true){const c=beginInteraction(record,event);record("ui",event,{chainId:c.chainId,ok});observeFrame(record,c,()=>dialog.open);finishInteraction(record,c)}
 function layout(){if(!dialog.open)return;const start=performance.now(),v=window.visualViewport;dialog.style.maxHeight=Math.max(0,(v?.height||innerHeight)-2*L.dialogEdge)+"px";dialog.style.maxWidth=Math.max(0,(v?.width||innerWidth)-2*L.dialogEdge)+"px";perf.observe("agentLayoutMs",performance.now()-start)}
 function queueLayout(){if(dialog.open&&!raf)raf=requestAnimationFrame(()=>{raf=0;layout()})}
 window.addEventListener("resize",queueLayout,{passive:true});window.visualViewport?.addEventListener("resize",queueLayout,{passive:true});
 function close(){confirmation.cancel();if(chain){record("error",E.error,{chainId:chain.chainId,outcome:"abort",ok:false});finishInteraction(record,chain,"abort");chain=null}epoch++;abort?.abort();abort=null;busy=false;notice="";if(!paired)token="";if(dialog.open)dialog.close()}
 function clear(){remotePanel.clear();void pathControl?.disconnect();close();owner=null;paired=null;token="";port="";generated=false;tested=false;page=0}
 function go(n){if(busy)return;page=n;notice="";detail="";track(E.step);render()}
 function render(){
 if(!dialog.open)return;const started=performance.now(),c=beginInteraction(record,E.render),head=el("div",undefined,"dialogHead"),title=el("h2",tr("title"));title.id="localPSTitle";
 const back=button("back",()=>page===3?close():go(Math.max(0,page-1)),"permissionIcon",busy||page===0,"back");back.replaceChildren(glyph("back"));back.setAttribute("aria-label",tr("back"));const x=button("back",close,"permissionIcon",false,"close");x.replaceChildren(glyph("close"));x.setAttribute("aria-label",t("close"));head.append(back,title,x);
 const body=el("div",undefined,"permissionBody localPSBody");
 const desktop=windowsCandidate(navigator);
 if(!desktop){body.append(el("p",tr("unsupported")),remotePanel.render(),button("back",close))}
 else if(page<3){
 const steps=el("div",undefined,"localPSSteps");for(const [i,k] of ["download","install","pair"].entries()){const n=el("span",tr(k));n.dataset.current=String(i===page);if(i===page)n.setAttribute("aria-current","step");n.prepend(el("strong",i<page?"✓":String(i+1)));steps.append(n)}body.append(steps);
 if(page===0){body.append(el("strong",tr("windows")),el("small",tr("chooseFormat")));
 const choices=el("div",undefined,"permissionGroup");for(const f of C.formats){const b=el("button",undefined,"permissionRow");b.type="button";b.disabled=busy;b.setAttribute("aria-pressed",String(format===f));const label=el("span",undefined,"permissionRowLabel");label.append(el("strong",f==="cmd"?"CMD":"PowerShell"),el("small",tr(f==="cmd"?"cmdHint":"psHint")));b.append(glyph(format===f?"check":"folder"),label,el("small","."+f));b.onclick=()=>{format=f;generated=false;render()};choices.append(b)}body.append(choices,el("small",C.fileBase+"."+format+" · v"+CORE.version),el("small",tr("installationNotice")),button(generated?"downloaded":"downloadFile",download,"permissionPrimary",busy,"download"),button("next",()=>go(1),"",busy||!generated),button("alreadyInstalled",()=>go(2),"",busy));
 }else if(page===1){body.append(el("strong",tr("runFile")),el("code",C.fileBase+"."+format,"permissionCode"),el("p",tr(format==="cmd"?"runCmd":"runPS")),el("p",tr("installSteps")),el("small",tr("keepOpen")),el("small",tr("reconfigureHint")),button("pair",()=>go(2),"permissionPrimary"),button("downloadAgain",()=>go(0)));
 }else{body.append(el("strong",tr("enterPair")),el("small",tr("localPermission")));const p=el("input"),k=el("input");p.type="number";p.inputMode="numeric";p.min=C.minPort;p.max=C.maxPort;p.value=port;p.placeholder=String(C.recommendedPort);p.disabled=busy;k.type="password";k.autocomplete="off";k.spellcheck=false;k.maxLength=C.tokenBytes*2;k.value=token;k.disabled=busy;
 const field=(key,node)=>{const label=el("label",undefined,"permissionField");label.append(el("span",tr(key)),node);return label};const verify=button("verify",()=>void pair(),"permissionPrimary",true);const warning=el("small",tr("blockedPort"),"permissionError");const update=()=>{port=p.value;token=k.value.trim().toLowerCase();warning.hidden=!blockedPort(Number(port));verify.disabled=busy||!validPort(Number(port))||!validToken(token)};p.oninput=update;k.oninput=update;update();body.append(field("port",p),warning,field("token",k),verify,el("small",tr("executionDisabled")))}
  }else if(paired){
 body.classList.add("localPSPaired");
 const status=el("div",undefined,"localPSSuccess"),mark=el("span",undefined,"localPSSuccessMark"),summary=el("div",undefined,"localPSSuccessText"),sub=el("small",tr(busy?"checking":tested?"testSuccess":"agentConnected"));mark.append(glyph("check"));mark.setAttribute("aria-hidden","true");summary.append(el("strong",tr("pairSuccess")),sub);summary.setAttribute("role","status");
 const refresh=button("test",()=>void pair(),"permissionIcon localPSRefresh",busy);refresh.replaceChildren(glyph("refresh"));refresh.title=tr("test");refresh.setAttribute("aria-label",tr("test"));refresh.setAttribute("aria-busy",String(busy));status.append(mark,summary,refresh);
 const box=el("div",undefined,"permissionGroup localPSDetails");
 function info(key,value,icon){const n=el("div",undefined,"localPSDetailRow"),label=el("span",undefined,"localPSDetailLabel");label.append(glyph(icon),el("span",tr(key)));n.append(label,el("strong",String(value)));return n}
 box.append(info("port",paired.port,"server"),info("runtime",paired.psVersion,"terminal"),info("latency",paired.ms+" ms","activity"));
 const actions=el("div",undefined,"localPSActions");actions.setAttribute("role","group");actions.setAttribute("aria-label",tr("title"));
 function tile(key,icon,fn){const b=button(key,fn,"localPSAction",busy);b.replaceChildren(glyph(icon),el("span",tr(key)));return b}
 actions.append(tile("permissions","shield",()=>{track(E.permissions);close();openPermissions()}),tile("reconfigure","settings",()=>forgetPair(E.reconfigure)),tile("forget","unlink",()=>void confirmForget()));
 body.append(status,box,actions,remotePanel.render());

 }
 if((busy&&page!==3)||notice){const n=el("small",tr(busy?"checking":notice),"permissionRequestState");n.setAttribute("role","status");body.append(n);if(!busy&&detail)body.append(el("code",detail,"permissionCode"))}
 const oldScroll=dialog.querySelector(".localPSBody")?.scrollTop||0;dialog.replaceChildren(head,body);body.scrollTop=dialog.dataset.previousPage===String(page)?oldScroll:0;dialog.dataset.previousPage=String(page);const ms=performance.now()-started;perf.observe(M.render,ms);record("ui",E.render,{chainId:c.chainId,durationMs:Math.round(ms),ok:true});observeFrame(record,c,()=>dialog.open);finishInteraction(record,c);layout();
 }
 async function download(){if(busy||!windowsCandidate(navigator))return;const id=epoch,c=beginInteraction(record,E.download),ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),C.timeoutMs);abort=ctrl;chain=c;busy=true;notice="";render();let ok=false,status=null,bytesIn=0,bytesOut=0;
 try{const tag=CORE.version.replaceAll(".",""),load=async path=>{const response=await fetch(new URL(path+"?v="+tag,document.baseURI),{cache:"no-store",credentials:"same-origin",redirect:"error",signal:ctrl.signal});status=response.status;if(!response.ok)throw Error("download_failed");const value=await response.text();bytesOut+=new TextEncoder().encode(value).length;if(bytesOut>C.maxDownloadBytes)throw Error("download_failed");return value};const [template,runtime,...sources]=await Promise.all([load(C.template),load(C.runtime),...managedModulePaths.map(load)]);const modules=Object.fromEntries(managedModulePaths.map((p,i)=>[p,sources[i]]));const locale=CORE.languages.includes(document.documentElement.lang)?document.documentElement.lang:CORE.fallback;const data=await buildSetup({format,locale,text:localPSWords(locale),template,runtime,modules});if(!active(id))return;const url=URL.createObjectURL(new Blob([data],{type:"application/octet-stream"})),a=el("a");a.href=url;a.download=C.fileBase+"."+format;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),CORE.adminLogs.revokeMs);generated=true;ok=true;track(E.download)}
 catch{if(active(id)){notice="downloadFailed";record("error",E.error,{chainId:c.chainId,outcome:ctrl.signal.aborted?"timeout":"network_error",ok:false})}}
 finally{clearTimeout(timer);if(active(id)){const ms=performance.now()-c.start,rate=readRateKBps(bytesOut,ms);record("http",E.http,{chainId:c.chainId,operation:"download",status,ok,durationMs:Math.round(ms),bytesIn,bytesOut,KBps:rate===null?undefined:Math.round(rate)});perf.observe(M.http,ms);if(rate!==null)perf.observe(M.rate,rate);busy=false;abort=null;chain=null;render();finishInteraction(record,c,ok?"complete":"error")}}
 }
 async function pair(){if(busy||!validPort(Number(port))||!validToken(token))return;const retest=page===3&&!!paired,id=epoch,c=beginInteraction(record,E.pair),ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),C.pairTimeoutMs);busy=true;abort=ctrl;chain=c;notice="";detail="";render();let ok=false,status=null,bytesIn=0,bytesOut=0,outcome="network_error";
 try{const v=await verifyLocalPS({port:Number(port),token,signal:ctrl.signal,onResponse:x=>({status,bytesIn,bytesOut}=x)});if(!active(id))return;if(v.controlReady&&pathControl){const connected=await pathControl.connect({port:Number(port),token});if(!connected)throw Error("http_error");if(!active(id)){await pathControl.disconnect();return}}paired={...v,ms:Math.round(performance.now()-c.start)};if(typeof v.trace==="string")record("http",E.trace,{chainId:c.chainId,trace:v.trace,status,ok:true});page=3;tested=retest;ok=true;record("ui",E.pair,{chainId:c.chainId,ok:true})}
 catch(e){if(active(id)){const permission=await loopbackPermission();if(!active(id))return;outcome=pairOutcome(e,ctrl.signal.aborted,permission);paired=null;tested=false;page=2;notice="pair_"+outcome;detail=[outcome,status===null?"HTTP —":"HTTP "+status,"FE "+CORE.version].join(" · ");record("error",E.error,{chainId:c.chainId,outcome,status,ok:false})}}
 finally{clearTimeout(timer);if(active(id)){const ms=performance.now()-c.start,rate=readRateKBps(bytesIn+bytesOut,ms);record("http",E.http,{chainId:c.chainId,operation:"pair",status,ok,outcome:ok?undefined:outcome,durationMs:Math.round(ms),bytesIn,bytesOut,KBps:rate===null?undefined:Math.round(rate)});perf.observe(M.http,ms);if(rate!==null)perf.observe(M.rate,rate);busy=false;abort=null;chain=null;render();finishInteraction(record,c,ok?"complete":"error")}}
 }
 function open(){const u=context().user?.sub;if(!u)return;if(owner!==u)clear();owner=u;page=paired?3:0;tested=false;notice="";detail="";if(!dialog.open)dialog.showModal();track(E.open);render()}
 dialog.addEventListener("cancel",e=>{e.preventDefault();close()});dialog.addEventListener("close",()=>{if(busy)close()});document.addEventListener("localechange",()=>{if(dialog.open)render()});return {open,clear,paired:()=>!!paired&&context().user?.sub===owner};
}
