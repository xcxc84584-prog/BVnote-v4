import {createBrandLogo} from "../brand-logo.js?v=0150";
import {createMarkdownViewer} from "../markdown-viewer.js?v=0150";
import {createCapacityWriter} from "./tool-settings.js?v=0150";
import {CORE} from "../linkcore.js?v=0150";
import {createLinker} from "../linker/index.js?v=0150";
import {words} from "./i18n.js?v=0150";
import {createAgentConfirmation} from "../agent-confirm-ui.js?v=0150";
import {createChatDock} from "./chat-dock.js?v=0150";
import {keyFor,joinPath,readPage,readDocument,nextChunk,previousChunk,encodeText} from "./document.js?v=0150";
import {mountEditor} from "./editor.js?v=0150";
import {openTerminal} from "./terminal.js?v=0150";
import {fileTypeFor} from "./file-types.js?v=0150";
import {createWorkspacePicker} from "./picker.js?v=0150";
import {createExplorerSplitter} from "./splitter.js?v=0150";
import {createWorkspaceLoadingScreen} from "./loading.js?v=0150";
import {beginInteraction,finishInteraction,observeFrame} from "../foreground-performance.js?v=0150";
const C=CORE.agentAPI.workspaceUI;
export function createWorkspace({t,record,context,configure,permissions,workspaceGrant,paired,restore,request,closeMenus,glyph,chatNavigation=null,onClose=()=>{}}){
 const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n},w=k=>words(document.documentElement.lang)[k];
 const labels=new Map(),label=(n,k)=>{labels.set(n,k);n.textContent=w(k);return n},btn=(k,fn,icon)=>{const n=el("button");n.type="button";n.onclick=fn;if(icon){n.classList.add("awIconButton");n.append(glyph(icon));n.title=w(k);n.setAttribute("aria-label",w(k));n.dataset.awLabel=k}else label(n,k);return n};
 const style=el("link");style.rel="stylesheet";style.href=new URL("./workspace.css?v="+CORE.version.replaceAll(".",""),import.meta.url).href;const stylesheetReady=new Promise((resolve,reject)=>{style.addEventListener("load",resolve,{once:true});style.addEventListener("error",()=>reject(Error("workspace_style_failed")),{once:true})});stylesheetReady.catch(()=>{});document.head.append(style);
 const pane=el("section","aw"),body=el("div","awBody"),shellBody=el("div","awShellBody"),explorer=el("aside","awExplorer"),head=el("div","awHead"),tree=el("div","awTree"),main=el("div","awMain"),tabs=el("div","awTabs"),crumb=el("div","awCrumb"),editor=el("div","awEditor"),foot=el("div","awFooter"),bar=el("span","awBar"),status=el("span"),syncLabel=el("label"),sync=el("input");sync.type="checkbox";syncLabel.append(sync,label(el("span"),"sync"));const fileInfo=el("span","awFileInfo");foot.append(bar,status,syncLabel,fileInfo);pane.hidden=true;for(const [key,value] of Object.entries({row:C.explorer.rowHeight,icon:C.explorer.toolbarIconPx,indent:C.explorer.indentPx,heading:C.explorer.headerPx,rail:C.explorer.collapsedPx,scrollbar:C.explorer.scrollbarPx,tab:C.explorer.tabPx}))pane.style.setProperty("--aw-"+key,value+"px");tabs.setAttribute("role","tablist");tabs.addEventListener("keydown",e=>{if(!["ArrowLeft","ArrowRight","Home","End"].includes(e.key)||e.target.getAttribute("role")!=="tab")return;e.preventDefault();const keys=[...docs.keys()],i=keys.indexOf(active);active=e.key==="Home"?keys[0]:e.key==="End"?keys.at(-1):keys[(i+(e.key==="ArrowLeft"?keys.length-1:1))%keys.length];paintActive();docs.get(active)?.select.focus()});
 const roots=new Map(),docs=new Map(),directories=new WeakMap(),fileRows=new Map();let selectedFileRow=null;let active=null,owner=null,device=null,epoch=0,busy=false,timer=0,opened=false,requested=false,selectedRoot=null,state="synced",scopeAtOpen=null,storageAtOpen=null,terminalReady=false,terminalReason="",terminalNumber=0,clipboard=null,batchBusy=false,treeGeneration=0;const openingFiles=new Set();let naming=null,polling=false,watchSupported=false,forceReconcile=true,lastPollFailed=false;
 const valid=()=>!!owner&&context().user?.sub===owner&&context().pathScope?.id===scopeAtOpen&&context().storageRoot===storageAtOpen;
 const link=createLinker({request,record,valid});
 const rootButton=btn("root",()=>void chooseRoot("directory"),"folderPlus"),fileButton=btn("openFile",()=>void chooseRoot("file"),"filePlus"),refresh=btn("refresh",()=>void refreshAll(true),"refresh"),sidebarToggle=btn("hideExplorer",()=>toggleExplorer(),"panelLeft"),rail=el("aside","awExplorerRail"),splitter=el("div","awSplitter"),empty=el("div","awEmpty");const emptyTitle=label(el("strong"),"noFolder"),emptyHint=label(el("p"),"openHint"),openAction=btn("root",()=>void chooseRoot("directory"));openAction.className="awOpenAction";empty.append(emptyTitle,emptyHint,openAction);
 const explorerHeading=label(el("strong"),"explorer");sidebarToggle.classList.add("awSidebarToggle");rail.hidden=true;head.append(explorerHeading,fileButton,rootButton,refresh,sidebarToggle);tree.append(empty);explorer.append(head,tree);main.append(tabs,crumb,editor);body.append(rail,explorer,splitter,main);shellBody.append(body);pane.append(shellBody,foot);document.body.append(pane);
 splitter.dataset.awLabel="resizeExplorer";splitter.setAttribute("aria-label",w("resizeExplorer"));const split=createExplorerSplitter(body,splitter,{config:C.explorer,record:payload=>record("ui",C.events.action,payload),onResize:()=>{const d=docs.get(active);d?.view?.schedule();d?.terminal?.resize?.()}});
 const dock=chatNavigation?createChatDock({shell:shellBody,config:{...C.chatDock,event:C.events.action},w,glyph,navigation:chatNavigation,record,onResize:()=>split.layout()}):null;
 if(dock)document.getElementById("repoBrandHome")?.addEventListener("click",e=>{if(!opened)return;e.preventDefault();e.stopImmediatePropagation();if(clear(false))chatNavigation.home()},{capture:true});
 const tool=btn("tools",()=>{const wasOpen=!tools.hidden;closeMenus();if(wasOpen){hideTools();return}showPrimary();tools.hidden=false;saveAllButton.disabled=batchBusy||![...docs.values()].some(d=>!d.isTerminal&&d.dirty);closeAllButton.disabled=batchBusy||(!docs.size&&!openingFiles.size);tool.setAttribute("aria-expanded",String(!tools.hidden));record("ui",C.events.action,{operation:"tools.toggle",ok:true,opened:!tools.hidden})},"wrench");tool.className="iconButton";tool.hidden=true;tool.setAttribute("aria-expanded","false");const settings=document.getElementById("settings"),header=settings.closest("header");settings.before(tool);header.style.setProperty("--aw-brand-height",C.explorer.brandPx+"px");
 const tools=el("nav","headerMenu awTools");tools.hidden=true;tools.style.setProperty("--aw-tools-width",C.toolSettings.menuWidthPx+"px");
 const primary=el("div","awToolsPage"),secondary=el("div","awToolsPage"),tertiary=el("div","awToolsPage");secondary.hidden=tertiary.hidden=true;
 const ps=btn("terminal",()=>{hideTools();void createTerminal()},"terminal");ps.append(label(el("span"),"terminal"));
 const saveAllButton=btn("saveAll",()=>{hideTools();void saveAll()},"saveAll"),closeAllButton=btn("closeAll",()=>{hideTools();void closeAll()},"closeAll");
 saveAllButton.append(label(el("span"),"saveAll"));closeAllButton.append(label(el("span"),"closeAll"));
 const settingsButton=btn("toolSettings",()=>void showSecondary(),"slidersHorizontal");settingsButton.append(label(el("span"),"toolSettings"),glyph("chevronRight"));settingsButton.lastChild.classList.add("awToolsArrow");
 primary.append(ps,saveAllButton,closeAllButton,el("hr"),settingsButton);
 const schedulerLabel=el("label","awCapacityLabel"),schedulerInput=el("input","awCapacityInput"),schedulerValue=el("output"),schedulerRange=el("div","awCapacityRange"),schedulerInfo=el("small","awCapacityStatus");
 schedulerInput.type="range";schedulerInput.min="1";schedulerInput.max=String(CORE.agentAPI.powershellExecution.maxConcurrentLimit);schedulerInput.step="1";schedulerInput.disabled=true;schedulerInput.id="awSchedulerCapacity";schedulerLabel.htmlFor=schedulerInput.id;schedulerLabel.append(glyph("layers"),label(el("span"),"schedulerLimit"),schedulerValue);
 schedulerRange.append(el("span",null,schedulerInput.min),el("span",null,schedulerInput.max));schedulerInfo.setAttribute("role","status");schedulerInfo.setAttribute("aria-live","polite");schedulerInfo.hidden=true;
 const schedulerBox=el("div","awCapacityBox");schedulerBox.append(schedulerLabel,schedulerInput,schedulerRange,schedulerInfo);
 const manualButton=btn("agentManual",()=>void openManual(),"manualFile");manualButton.append(label(el("span"),"agentManual"));const transferConfig=CORE.agentAPI.transferSettings,transferControls=new Map();
 function targetButton(key,icon,action){const b=btn(key,action,icon);b.append(label(el("span"),key),glyph("chevronRight"));b.lastChild.classList.add("awToolsArrow");return b}
 const psTarget=targetButton("schedulerLimit","layers",()=>void showScheduler());
 secondary.append(psTarget);
 for(const [key,field,min,max,format,encode,decode] of [
  ["transferThroughput","throughputMiB",transferConfig.minThroughputMiB,transferConfig.maxThroughputMiB,n=>n+" MiB/s",n=>n,n=>n],
  ["transferLimit","limitMiB",0,transferConfig.limitsMiB.length-1,n=>{const v=transferConfig.limitsMiB[n];return v>=1024?v/1024+" GiB":v+" MiB"},n=>transferConfig.limitsMiB[n],n=>transferConfig.limitsMiB.indexOf(n)]
 ]){
  const box=el("div","awCapacityBox"),head=el("label","awCapacityLabel"),input=el("input","awCapacityInput"),out=el("output"),bounds=el("div","awCapacityRange"),notice=el("small","awCapacityStatus");input.type="range";input.id="aw-"+field;input.min=String(min);input.max=String(max);input.step="1";input.disabled=true;head.htmlFor=input.id;head.append(glyph("slidersHorizontal"),label(el("span"),key),out);bounds.append(el("span",null,format(min)),el("span",null,format(max)));notice.setAttribute("role","status");notice.setAttribute("aria-live","polite");notice.hidden=true;box.append(head,input,bounds,notice);
  const item={field,box,input,out,notice,format,encode,decode,min,max,noticeKey:""};transferControls.set(field,item);
  secondary.append(targetButton(key,"slidersHorizontal",()=>void showTransfer(item)));
  input.addEventListener("input",()=>{if(!input.disabled)item.writer.update(Number(input.value))});input.addEventListener("change",()=>item.writer.flush());
 }
 secondary.append(el("hr"),manualButton);tertiary.append(schedulerBox,...Array.from(transferControls.values(),x=>x.box));tools.append(primary,secondary,tertiary);header.append(tools);
 let schedulerEpoch=0,schedulerState=null,schedulerNotice="",manualViewer=null,toastTimer=0;
 const failureToast=el("div","awToolToast");failureToast.hidden=true;failureToast.setAttribute("role","alert");document.body.append(failureToast);
 function showFailure(key){failureToast.textContent=w(key);failureToast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>{failureToast.hidden=true},C.toolSettings.toastMs)}
 const liveSettings=()=>opened&&valid();
 const writer=createCapacityWriter({delay:C.toolSettings.debounceMs,valid:liveSettings,send:async capacity=>{const chain=beginInteraction(record,C.events.action);record("ui",C.events.action,{chainId:chain.chainId,operation:"ps.scheduler.configure",capacity,phase:"submit",ok:true});try{const result=await link.request("ps.scheduler.configure",{capacity},chain);if(result?.capacity!==capacity)throw Error("invalid_response");record("ui",C.events.action,{chainId:chain.chainId,operation:"ps.scheduler.configure",capacity,phase:"saved",ok:true});return result}catch(e){record("error",C.events.action,{chainId:chain.chainId,operation:"ps.scheduler.configure",ok:false,reason:safeCode(e)});throw e}},onValue:(capacity,pending)=>{schedulerInput.value=String(capacity);schedulerValue.value=String(capacity);schedulerNotice=pending?"schedulerUpdating":"";paintScheduler()},onError:()=>{schedulerNotice="schedulerFailed";paintScheduler();showFailure("schedulerFailed")}});
 function paintScheduler(){schedulerInfo.hidden=!schedulerNotice;schedulerInfo.textContent=schedulerNotice?w(schedulerNotice):""}
 function showPrimary(){schedulerEpoch++;primary.hidden=false;secondary.hidden=tertiary.hidden=true}
 function showSecondary(){if(!liveSettings())return;schedulerEpoch++;primary.hidden=tertiary.hidden=true;secondary.hidden=false;record("ui",C.events.action,{operation:"tools.settings.open",ok:true})}
 function showSlider(box){primary.hidden=secondary.hidden=true;tertiary.hidden=false;for(const n of tertiary.children)n.hidden=n!==box}
 function paintTransfer(item){item.notice.hidden=!item.noticeKey;item.notice.textContent=item.noticeKey?w(item.noticeKey):""}
 for(const item of transferControls.values())item.writer=createCapacityWriter({delay:C.toolSettings.debounceMs,valid:liveSettings,send:async value=>{
  const chain=beginInteraction(record,C.events.action),operation="transfer.settings.configure";record("ui",C.events.action,{chainId:chain.chainId,operation,field:item.field,phase:"submit",ok:true});try{const r=await link.request(operation,{[item.field]:item.encode(value)},chain);if(item.decode(r?.[item.field])!==value)throw Error("invalid_response");if(r.localSyncPending)showFailure("transferSyncPending");record("ui",C.events.action,{chainId:chain.chainId,operation,field:item.field,phase:"saved",ok:true});finishInteraction(record,chain);return {capacity:value}}catch(e){record("error",C.events.action,{chainId:chain.chainId,operation,ok:false,reason:safeCode(e)});finishInteraction(record,chain,"error");throw e}},onValue:(value,pending)=>{item.input.value=String(value);item.out.value=item.format(value);item.noticeKey=pending?"schedulerUpdating":"";paintTransfer(item)},onError:()=>{item.noticeKey="schedulerFailed";paintTransfer(item);showFailure("schedulerFailed")}});
 async function showTransfer(item){if(!liveSettings())return;showSlider(item.box);const token=++schedulerEpoch;item.input.disabled=true;item.noticeKey="reading";paintTransfer(item);try{await item.writer.settle();if(token!==schedulerEpoch||!liveSettings())return;const r=await link.request("transfer.settings.status",{});if(token!==schedulerEpoch||!liveSettings())return;if(r?.localSyncPending)showFailure("transferSyncPending");const value=item.decode(r?.[item.field]);if(!Number.isSafeInteger(value)||value<item.min||value>item.max)throw Error("invalid_response");item.writer.reset(value);item.input.disabled=false}catch{if(token===schedulerEpoch&&!tertiary.hidden){item.noticeKey="schedulerFailed";paintTransfer(item);showFailure("schedulerFailed")}}}
 function hideTools(){if(!tools.hidden){writer.flush();for(const item of transferControls.values())item.writer.flush();record("ui",C.events.action,{operation:"tools.toggle",ok:true,opened:false})}tools.hidden=true;showPrimary();tool.setAttribute("aria-expanded","false")}
 async function showScheduler(){
  if(!liveSettings())return;showSlider(schedulerBox);const token=++schedulerEpoch;schedulerInput.disabled=true;schedulerNotice="reading";paintScheduler();
  const chain=beginInteraction(record,C.events.action);record("ui",C.events.action,{chainId:chain.chainId,operation:"tools.settings.open",ok:true});
  try{await writer.settle();if(token!==schedulerEpoch||tertiary.hidden||!liveSettings()){finishInteraction(record,chain,"cancelled");return}const r=await link.request("ps.scheduler.status",{},chain);if(token!==schedulerEpoch||tertiary.hidden||!liveSettings())return;
   if(!Number.isSafeInteger(r.capacityLimit)||!Number.isSafeInteger(r.capacity)||r.capacityLimit<1||r.capacity<1||r.capacity>r.capacityLimit)throw Error("invalid_response");
   schedulerState=r;schedulerInput.max=String(r.capacityLimit);schedulerRange.lastChild.textContent=schedulerInput.max;writer.reset(r.capacity);schedulerInput.disabled=false;
  }catch{if(token===schedulerEpoch&&!tertiary.hidden){schedulerNotice="schedulerFailed";paintScheduler();showFailure("schedulerFailed")}}
 }
 schedulerInput.addEventListener("input",()=>{if(!schedulerState||!liveSettings()||schedulerInput.disabled)return;writer.update(Number(schedulerInput.value))});
 schedulerInput.addEventListener("change",()=>writer.flush());
 async function openManual(){
  hideTools();if(!liveSettings())return;const expectedEpoch=epoch,live=()=>opened&&valid()&&expectedEpoch===epoch;
  manualViewer??=createMarkdownViewer({t,record});const chain=beginInteraction(record,C.events.action);
  record("ui",C.events.action,{chainId:chain.chainId,operation:"tools.manual.open",ok:true});
  try{await manualViewer.open({name:C.toolSettings.manualName,key:"agent-manual:"+CORE.version,download:true,getFile:async()=>{
   const start=performance.now();let responseStatus=0,bytes=0,ok=false;
   try{const url=new URL("../"+C.toolSettings.manualPath,import.meta.url);url.searchParams.set("v",CORE.version.replaceAll(".",""));const res=await fetch(url,{cache:"no-store",credentials:"same-origin"});responseStatus=res.status;if(!res.ok||!live())throw Error("manual_unavailable");
    const blob=await res.blob();bytes=blob.size;if(bytes>C.toolSettings.manualMaxBytes||!live())throw Error("manual_unavailable");
    const text=await blob.text(),version=text.match(/^Manual-Version: ([0-9]+\.[0-9]+\.[0-9]+)$/m)?.[1];if(version!==CORE.version||!live())throw Error("manual_version_mismatch");ok=true;return new Blob([text],{type:"text/markdown;charset=utf-8"});
   }finally{record("http",C.events.http,{chainId:chain.chainId,operation:"tools.manual.fetch",status:responseStatus,ok,bytesOut:bytes,durationMs:Math.round(performance.now()-start)});finishInteraction(record,chain,ok?"complete":"error")}
  }});}catch{if(live())showFailure("manualFailed")}
 }
 let explorerVisible=true;try{explorerVisible=localStorage.getItem(C.explorer.sidebarKey)!=="false"}catch{}
 function applyExplorer(){explorer.hidden=!explorerVisible;splitter.hidden=!explorerVisible;rail.hidden=explorerVisible;(explorerVisible?head:rail).append(sidebarToggle);sidebarToggle.replaceChildren(glyph(explorerVisible?"panelLeft":"panelOpen"));body.dataset.explorerCollapsed=String(!explorerVisible);sidebarToggle.setAttribute("aria-expanded",String(explorerVisible));const key=explorerVisible?"hideExplorer":"showExplorer";sidebarToggle.dataset.awLabel=key;sidebarToggle.title=w(key);sidebarToggle.setAttribute("aria-label",w(key));split.layout();docs.get(active)?.view?.schedule();docs.get(active)?.terminal?.resize?.()}
 function toggleExplorer(){if(naming?.pending)return;cancelNaming();const chain=beginInteraction(record,C.events.action);explorerVisible=!explorerVisible;applyExplorer();try{localStorage.setItem(C.explorer.sidebarKey,String(explorerVisible))}catch{}record("ui",C.events.action,{chainId:chain.chainId,operation:"explorer.toggle",visible:explorerVisible,ok:true,durationMs:Math.round(performance.now()-chain.start)});observeFrame(record,chain,()=>opened&&valid());finishInteraction(record,chain)}
 function typeMark(path){const info=fileTypeFor(path),mark=el("span","awFileType",info.label);mark.dataset.role=info.role;mark.setAttribute("aria-hidden","true");return mark}
 function tabLabel(d,path){const name=d.isTerminal?path:path.split("\\").at(-1);d.select.replaceChildren(d.isTerminal?glyph("terminal"):typeMark(path),el("span","awTabName",name));d.select.title=d.isTerminal?name:path;d.select.setAttribute("role","tab");if(!d.select.id){d.select.id="aw-tab-"+crypto.randomUUID();d.panel.id=d.select.id+"-panel";d.panel.setAttribute("role","tabpanel");d.panel.setAttribute("aria-labelledby",d.select.id);d.select.setAttribute("aria-controls",d.panel.id)}}
 const gate=el("dialog","awGate"),gateHead=el("div","dialogHead"),gateTitle=el("h2"),gateClose=btn("close",()=>clear(),"close"),gateMessage=el("p"),gateActions=el("div","repoActions"),cancel=btn("cancel",()=>clear()),go=btn("configure",()=>{});gateClose.classList.add("awGateClose");const gateIcon=el("div","awGateIcon");gateIcon.append(glyph("monitor"));const gateReason=el("strong","awGateReason");gateHead.append(gateTitle,gateClose);gate.append(gateHead,gateIcon,gateReason,gateMessage,gateActions);go.classList.add("awPrimary");gateActions.append(cancel,go);document.body.append(gate);gate.addEventListener("cancel",e=>{e.preventDefault();if(!gateSaving)clear()});
 const loading=el("dialog","awLoading"),logo=createBrandLogo("brand-logo","loading"),progress=el("progress"),loadingContent=el("div","awLoadingContent"),loadingText=label(el("p"),"loading");
 loadingText.id="awLoadingText";loading.setAttribute("aria-labelledby",loadingText.id);progress.setAttribute("aria-labelledby",loadingText.id);loadingContent.append(logo,el("strong",null,CORE.name),progress,loadingText);loading.append(loadingContent);
 const loadingScreen=createWorkspaceLoadingScreen(loading,progress,()=>clear(),logo);document.body.append(loading);
 let stateDetail="";function setState(s,detail=""){state=s;stateDetail=detail;foot.dataset.state=s;const text=detail||w(s);if(status.textContent!==text)status.textContent=text}
 function paintActive(){const d=docs.get(active);if(selectedFileRow)selectedFileRow.removeAttribute("aria-current");selectedFileRow=d&&!d.isTerminal?fileRows.get(d.key)||null:null;if(selectedFileRow?.isConnected)selectedFileRow.setAttribute("aria-current","true");setState(d?.isTerminal?d.terminalState||"synced":d?.dirty||d?.conflict?"unsynced":"synced");crumb.textContent=d?d.path:w("empty");fileInfo.textContent=d&&!d.isTerminal?fileTypeFor(d.path).language+" · UTF-8":"";for(const [k,v] of docs){v.panel.hidden=k!==active;v.tab.dataset.active=String(k===active);v.tab.dataset.dirty=String(!!v.dirty);v.select.setAttribute("aria-selected",String(k===active));v.select.tabIndex=k===active?0:-1}d?.terminal?.resize?.();d?.view?.schedule();if(d?.tab?.isConnected){const t=tabs.getBoundingClientRect(),r=d.tab.getBoundingClientRect();if(r.left<t.left)tabs.scrollLeft+=r.left-t.left;else if(r.right>t.right)tabs.scrollLeft+=r.right-t.right}}
 function remember(){if(!valid()||!device)return;try{localStorage.setItem(C.rememberKey+":"+owner+":"+device,JSON.stringify([...roots.values()].map(x=>x.absolutePath)))}catch{}}
 function remembered(){try{const a=JSON.parse(localStorage.getItem(C.rememberKey+":"+owner+":"+device)||"[]");return Array.isArray(a)?a.filter(v=>typeof v==="string").slice(0,C.rootMax):[]}catch{return []}}
 let gateReasonKey="config",gateAction="configure",gateState="main",gateGrantStatus=null,gateSaving=false,gateCheck=false,gateFailure="",gateSerial=0;
 const gateChecks=el("div","awGateChecks"),grantRow=el("div","awGateCheck"),localRow=el("div","awGateCheck"),gateNotice=el("p","awGateNotice"),gateManage=el("button","awGateGrantLink");gateManage.type="button";gateManage.onclick=()=>{gateSerial++;gateConfirmation.cancel();gate.close();permissions()};
 gateNotice.setAttribute("role","status");gateNotice.setAttribute("aria-live","polite");
 gateChecks.append(grantRow,localRow);gateActions.before(gateChecks,gateNotice,gateManage);
 const gateConfirmation=createAgentConfirmation({t:k=>w(k==="agentBack"?"cancel":"quickConfirm"),record,active:()=>gate.open&&valid()&&!gateSaving});
 function renderGate(){
  const success=gateState==="success",showQuick=typeof workspaceGrant==="function"&&gateReasonKey!=="error";
  label(gateTitle,success?"quickSuccess":"config");label(gateReason,success?"quickEnabled":gateReasonKey==="config"?"configMissing":gateReasonKey);
  gateMessage.replaceChildren();labels.delete(gateMessage);
  if(success){gateMessage.textContent=w(paired()?"quickReady":"quickContinue")}
  else if(showQuick){
   const linkButton=el("button","awGateGrantLink",w("quickLink"));linkButton.type="button";linkButton.disabled=gateSaving||gateCheck;linkButton.onclick=()=>void quickGrant();
   const [before,after]=w("explanation").split("{{fullGrant}}");gateMessage.append(document.createTextNode(before),linkButton,document.createTextNode(after||""));
  }else gateMessage.textContent=w("explanation").replace("{{fullGrant}}",w("quickLink"));
  function row(n,name,status){n.replaceChildren(el("span",null,w(name)),el("span",null,w(status)));n.dataset.ready=String(status==="quickConfigured")}
  row(grantRow,"quickPS",gateGrantStatus===true?"quickConfigured":gateGrantStatus===false?"quickNotConfigured":"quickUnknown");
  row(localRow,"config",paired()?"quickConfigured":"quickNotConfigured");gateChecks.hidden=!showQuick;
  gateNotice.hidden=!gateFailure&&!gateSaving&&!gateCheck;gateNotice.textContent=w(gateSaving?"quickBusy":gateCheck?"quickChecking":gateFailure||"quickUnknown");gateNotice.dataset.error=String(!!gateFailure);
  gateManage.hidden=!gateFailure||gateSaving||gateCheck;gateManage.textContent=w("quickManage");gateClose.disabled=cancel.disabled=go.disabled=gateSaving;
  label(cancel,success?"quickLater":"cancel");
  const action=success?(paired()?"retry":"configure"):gateAction;label(go,action);
  cancel.onclick=()=>{if(success){gateState="main";renderGate()}else clear()};
  go.onclick=()=>{gateSerial++;gateConfirmation.cancel();loadingScreen.hide();gate.close();if(action==="configure")configure();else if(action==="authorize")permissions();else void open()};
 }
 function showGate(reason,action){
  loadingScreen.hide();gateReasonKey=reason;gateAction=action;gateState="main";gateGrantStatus=null;gateFailure="";gateSaving=false;gateCheck=typeof workspaceGrant==="function"&&reason!=="error";const serial=++gateSerial;
  renderGate();if(!gate.open)gate.showModal();
  if(gateCheck)void workspaceGrant({active:()=>gate.open&&valid()&&serial===gateSerial}).then(result=>{if(gate.open&&valid()&&serial===gateSerial)gateGrantStatus=result.enabled}).catch(()=>{if(gate.open&&valid()&&serial===gateSerial)gateFailure="quickCheckFailed"}).finally(()=>{if(gate.open&&valid()&&serial===gateSerial){gateCheck=false;renderGate()}});
 }
 async function quickGrant(){
  if(gateSaving||gateCheck||!gate.open||!valid())return;
  const serial=gateSerial,live=()=>gate.open&&valid()&&serial===gateSerial;
  if(gateGrantStatus===true){
   gateCheck=true;gateFailure="";renderGate();
   try{const result=await workspaceGrant({active:live});if(live()){gateGrantStatus=result.enabled;if(result.enabled)gateState="success"}}
   catch{if(live()){gateGrantStatus=null;gateFailure="quickCheckFailed"}}
   finally{if(live()){gateCheck=false;renderGate()}}
   return;
  }
  if(!await gateConfirmation.ask(w("quickWarning").replace("{{hours}}",String(CORE.agentAPI.permissionPolicy.workspaceQuickGrantMinutes/60)))||!live())return;
  gateSaving=true;gateFailure="";renderGate();
  try{const result=await workspaceGrant({apply:true,active:live});if(live()&&result.enabled){gateGrantStatus=true;gateState="success"}else if(live())gateFailure="quickFailed"}
  catch(e){if(live())gateFailure=e.message==="restricted_paths"?"quickRestricted":e.message==="expired_grant"?"quickExpired":e.message==="revision_conflict"?"quickConflict":"quickFailed"}
  finally{if(live()){gateSaving=false;renderGate()}}
 }
 async function open(){
  if(busy||opened||!context().user?.sub)return;
  busy=true;requested=true;owner=context().user.sub;scopeAtOpen=context().pathScope?.id;storageAtOpen=context().storageRoot;
  const id=++epoch,chain=beginInteraction(record,C.events.open),current=()=>id===epoch&&valid()&&requested;let ok=false;
  function stage(operation,extra={}){record("ui",C.events.stage,{chainId:chain.chainId,operation,durationMs:Math.round(performance.now()-chain.start),ok:true,...extra})}
  try{
   closeMenus();loadingScreen.show();stage("loading.show");observeFrame(record,chain,()=>current()&&loadingScreen.visible());
   await stylesheetReady;if(!current())return;
   await restore();if(!current())return;
   if(!paired()){showGate("config","configure");stage("loading.configuration");return}
   let info;
   try{info=await link.request("local.status")}catch{if(current()){showGate("offline","configure");stage("loading.offline")}return}
   if(!current())return;
   if(!info.authorized){showGate("permission","authorize");stage("loading.permission");return}
   watchSupported=info.workspaceCapabilities?.includes("root.changes")===true;forceReconcile=true;lastPollFailed=false;device=info.deviceId;terminalReady=info.terminalReady===true;terminalReason=info.terminalReason||"";const restorePaths=remembered();
   loadingScreen.setProgress(1,2+restorePaths.length);stage("authorized");
   for(let i=0;i<restorePaths.length;i++){if(!current())return;try{await openRoot(restorePaths[i],false)}catch{if(current())record("error",C.events.action,{operation:"root.restore",ok:false})}if(!current())return;loadingScreen.setProgress(i+2,2+restorePaths.length)}
   if(!current())return;
   loadingScreen.setProgress(2+restorePaths.length,2+restorePaths.length);closeMenus();document.body.dataset.agentWorkspace="";layout();pane.hidden=false;tool.hidden=false;opened=true;dock?.mount();applyExplorer();layout();requested=false;paintActive();schedule();ok=true;stage("loading.complete");loadingScreen.hide();observeFrame(record,chain,()=>opened&&valid());
  }catch{if(current()){showGate("error","retry");record("error",C.events.open,{chainId:chain.chainId,ok:false})}}
  finally{loadingScreen.hide();busy=false;finishInteraction(record,chain,ok?"complete":"cancelled")}
 }
 function layout(){if(opened||busy){const next=Math.max(0,header.getBoundingClientRect().bottom)+"px";if(pane.style.getPropertyValue("--aw-top")!==next)pane.style.setProperty("--aw-top",next)}if(opened){dock?.layout();split.layout()}}
 function schedule(delay=watchSupported&&roots.size&&!lastPollFailed&&!naming&&!batchBusy&&!polling?0:lastPollFailed?C.watchSync.retryMs:C.refreshMs){clearTimeout(timer);if(opened&&document.visibilityState==="visible")timer=setTimeout(async()=>{try{await poll()}finally{if(!polling)schedule()}},delay)}
 async function recoverRoot(root,id){
  const previous=root.rootId,next=await link.request("root.open",{path:root.absolutePath});
  if(id!==epoch||!opened||!valid()||roots.get(previous)!==root)return false;
  if(next.deviceId!==device||typeof next.rootId!=="string"||roots.has(next.rootId)&&next.rootId!==previous)throw Error("invalid_root");
  roots.delete(previous);Object.assign(root,next,{reconcileAt:0});roots.set(root.rootId,root);if(selectedRoot===previous)selectedRoot=root.rootId;
  for(const d of docs.values())if(d.rootId===previous){if(d.isTerminal){d.terminalState="error";d.terminal?.suspend?.()}else{d.rootId=root.rootId;d.conflict=true}}
  if(clipboard?.rootId===previous)clipboard.rootId=root.rootId;
  return true;
 }
 async function poll(){
  if(polling||!opened||!valid()||naming||batchBusy||document.visibilityState!=="visible")return;
  polling=true;const id=epoch,started=performance.now(),requested=[...roots.values()].map(r=>({rootId:r.rootId,revision:r.revision}));let failed=false,syncChain=null;
  const live=()=>id===epoch&&opened&&valid()&&document.visibilityState==="visible";
  try{
   const waiting=watchSupported&&requested.length&&!forceReconcile&&!lastPollFailed;
   const info=await link.request(waiting?"root.changes":"local.status",waiting?{cursors:requested}:{});
   if(!live())return;if(!info.authorized||info.deviceId!==device)throw Error("workspace_permission_required");
   if(!waiting)watchSupported=info.workspaceCapabilities?.includes("root.changes")===true;
   terminalReady=info.terminalReady===true;terminalReason=info.terminalReason||"";
   const changed=new Set(),affected=new Map(),fullScan=new Set(),ack=[];
   for(const root of [...roots.values()]){
    if(!live()||naming||batchBusy)return;if(!requested.some(x=>x.rootId===root.rootId))continue;
    const update=info.roots?.find(r=>r.rootId===root.rootId);let full=forceReconcile||!waiting||!root.watching||!update?.watching||Date.now()-(root.reconcileAt||0)>=C.watchSync.reconcileMs;
    if(!update){try{if(!await recoverRoot(root,id))return;full=true}catch(e){failed=true;for(const d of docs.values())if(d.rootId===root.rootId&&!d.isTerminal){d.conflict=true;d.area.readOnly=true}operationError("root.recover",e);continue}}
    const revision=update?.revision??root.revision;
    const dirty=revision!==root.revision;root.watching=update?.watching??root.watching;
    if(!full&&!dirty)continue;
    if(!waiting||update?.full||!Array.isArray(update?.changes))full=true;
    const paths=new Set();if(!full)for(const e of update.changes){if(typeof e.relative!=="string"||!e.relative||e.relative.split("\\").some(v=>!v||v==="."||v==="..")){full=true;break}paths.add(root.absolutePath.replace(/\\$/,"")+"\\"+e.relative)}
    syncChain??=beginInteraction(record,C.events.action);changed.add(root.rootId);affected.set(root.rootId,paths);if(full)fullScan.add(root.rootId);
    let ok=true;if(root.node.open){ok=full?await refreshTree(root,root.absolutePath,root.children):await refreshChanged(root,paths)}
    if(!live()||naming||batchBusy)return;if(!ok){failed=true;continue}ack.push({root,revision,full});
   }
   const retryDocs=new Set();
   for(const d of [...docs.values()]){
    if(!live()||naming||batchBusy)return;if(d.isTerminal||!roots.has(d.rootId))continue;
    const path=d.path.toLowerCase(),hit=fullScan.has(d.rootId)||[...(affected.get(d.rootId)||[])].some(p=>{const k=p.toLowerCase();return path===k||path.startsWith(k+"\\")});
    if(!hit&&d.key!==active&&!(d.conflict&&sync.checked&&!d.dirty))continue;
    if(d.pending||d.loadingChunk){if(hit&&sync.checked&&!d.dirty)retryDocs.add(d.rootId);continue}
    try{const meta=await link.request("file.stat",{rootId:d.rootId,path:d.path});if(!live()||docs.get(d.key)!==d)continue;d.area.readOnly=!d.editable;if(meta.version!==d.version){d.conflict=true;if(sync.checked&&!d.pending&&!d.dirty&&!batchBusy){if(!await reload(d)&&docs.get(d.key)===d&&!d.dirty&&sync.checked)retryDocs.add(d.rootId)}else if(d.key===active)setState("unsynced")}else if(!d.dirty){d.conflict=false;if(d.key===active)paintActive()}}catch(e){if(!live()||docs.get(d.key)!==d)continue;if(d.key===active)setState("error");d.conflict=true;if(sync.checked&&!d.dirty&&!d.pending&&!batchBusy&&/ENOENT|not_found/i.test(e.message))closeDoc(d,true);else if(!/ENOENT|not_found/i.test(e.message))retryDocs.add(d.rootId)}
   }
   if(!live()||naming||batchBusy)return;
   for(const {root,revision,full} of ack){if(retryDocs.has(root.rootId)){failed=true;continue}root.revision=revision;if(full)root.reconcileAt=Date.now()}
   for(const [key,node] of fileRows)if(!node.isConnected)fileRows.delete(key);if(changed.size)record("storage",C.events.action,{chainId:syncChain?.chainId,operation:"disk.sync",ok:!failed,count:changed.size,full:fullScan.size,durationMs:Math.round(performance.now()-started)});
   forceReconcile=failed;
  }catch(e){if(live()){failed=true;forceReconcile=true;setState("error");for(const d of docs.values()){if(d.isTerminal){d.terminalState="error";d.terminal?.suspend?.()}else{d.conflict=true;d.area.readOnly=true}}record("error",C.events.action,{chainId:syncChain?.chainId,operation:"disk.sync",ok:false,reason:safeCode(e)})}}
  finally{if(syncChain)finishInteraction(record,syncChain,!live()?"cancelled":failed?"error":"complete");polling=false;if(id===epoch)lastPollFailed=failed;else if(opened)schedule(0)}
 }
 async function openRoot(path,persist=true,provided=null){const id=epoch,root=provided||await link.request("root.open",{path});if(id!==epoch||!valid())return;if(roots.has(root.rootId)){selectedRoot=root.rootId;return roots.get(root.rootId)}const node=el("details"),summary=el("summary"),children=el("div"),controls=el("div","awRow");summary.append(glyph("folder"),el("span","awTreeName",root.absolutePath.split("\\").filter(Boolean).at(-1)||root.absolutePath),controls);summary.title=root.absolutePath;node.append(summary,children);root.node=node;root.children=children;roots.set(root.rootId,root);selectedRoot=root.rootId;controls.append(btn("close",()=>void closeRoot(root),"close"),menuButton(root,root.absolutePath,"directory",true));summary.onclick=()=>{selectedRoot=root.rootId};controls.onclick=e=>{e.preventDefault();e.stopPropagation()};node.ontoggle=()=>{record("ui",C.events.action,{operation:node.open?"root.expand":"root.collapse",ok:true});if(node.open)void fill(root,root.absolutePath,children)};tree.append(node);empty.hidden=true;node.open=true;if(persist)remember();await fill(root,root.absolutePath,children);if(opened){forceReconcile=true;schedule(0)}return root}
 const picker=createWorkspacePicker({link,words:w,glyph,record:payload=>record(payload.ok===false?"error":"ui",C.events.action,payload),repair:()=>{picker.cancel();if(clear(false))configure()}});
 let picking=false;
 async function chooseRoot(kind){
  if(picking||!opened)return null;picking=true;const id=epoch;
  try{
   // Never infer capability failure from an optional status flag: probe the actual browser API.
   const selection=await picker.open(kind,()=>id===epoch&&opened&&valid());if(!selection||id!==epoch||!opened)return null;
   setState("reading");const root=await openRoot(selection.folder);if(root&&selection.file)await openFile(root,selection.file);else if(root)paintActive();return root;
  }catch(e){if(id===epoch&&opened){record("error",C.events.action,{operation:"root.pick",ok:false,reason:safeCode(e)});setState("error",w("pickerFailed")+" ("+safeCode(e)+")")}return null}
  finally{picking=false}
 }
 function safeCode(e){return typeof e?.message==="string"&&/^[a-z_]{1,64}$/.test(e.message)?e.message:"workspace_failed"}
 function operationError(operation,e){const reason=safeCode(e);record("error",C.events.action,{operation,reason,ok:false});setState("error",w("error")+" ("+reason+")")}
 async function fill(root,path,target,offset=0,preserveLoaded=false){
  const generation=treeGeneration;if(target.dataset.loading===String(generation))return false;target.dataset.loading=String(generation);const id=epoch,rootId=root.rootId;const current=()=>id===epoch&&generation===treeGeneration&&roots.get(rootId)===root&&target.isConnected&&!(naming&&target.contains(naming.input));
  try{let state=directories.get(target);if(!state){state={items:new Map(),loaded:0,next:null};directories.set(target,state)}
   let result=await link.request("file.list",{rootId,path,offset});if(!current())return false;let items=[...result.items],nextPage=result.next;while(preserveLoaded&&items.length<state.loaded&&nextPage!==null&&nextPage!==undefined){const page=await link.request("file.list",{rootId,path,offset:nextPage});if(!current())return false;if(page.next===nextPage)throw Error("invalid_page");items.push(...page.items);nextPage=page.next}result={items,next:nextPage};
   const rows=offset?new Map(state.items):new Map();for(const item of result.items){
    const key=item.kind+":"+item.name,p=joinPath(path,item.name);let node=state.items.get(key);
    if(!node){if(item.kind==="directory"){const sub=el("details"),s=el("summary"),inner=el("div"),actions=el("div","awRow");actions.append(menuButton(root,p,"directory"));s.append(glyph("folder"),el("span","awTreeName",item.name),actions);s.title=item.name;actions.onclick=e=>{e.preventDefault();e.stopPropagation()};sub.append(s,inner);sub.ontoggle=()=>{if(sub.open)void fill(root,p,inner)};node=sub;node.awChildren=inner;node.awPath=p}else{const row=el("div","awRow"),n=el("button");n.append(typeMark(p),el("span","awTreeName",item.name));n.title=item.name;n.onclick=()=>{selectedRoot=root.rootId;void openFile(root,p)};const menu=menuButton(root,p,"file");row.oncontextmenu=e=>{e.preventDefault();showContext(root,p,"file",false,menu)};row.append(n,menu);node=row}}
    if(item.kind==="file"){const fileKey=keyFor(device,p);fileRows.set(fileKey,node);if(active===fileKey){if(selectedFileRow&&selectedFileRow!==node)selectedFileRow.removeAttribute("aria-current");selectedFileRow=node;node.setAttribute("aria-current","true")}}rows.set(key,node)
   }
   // Preserve DOM identity when a listing has not changed.
   const previous=[...state.items.keys()],next=[...rows.keys()],same=previous.length===next.length&&previous.every((v,i)=>v===next[i])&&state.next===result.next;
   if(!same||!target.childNodes.length){const desired=[...rows.values()];if(result.next!==null){if(!state.more||state.next!==result.next)state.more=btn("more",()=>void fill(root,path,target,result.next));desired.push(state.more)}else state.more=null;const keep=new Set(desired);for(const child of [...target.children])if(!keep.has(child))child.remove();for(let i=0;i<desired.length;i++)if(target.children[i]!==desired[i])target.insertBefore(desired[i],target.children[i]||null)}
   for(const [key,old] of state.items)if(!rows.has(key)&&key.startsWith("file:")){const fileKey=keyFor(device,joinPath(path,key.slice(5)));if(fileRows.get(fileKey)===old)fileRows.delete(fileKey)}state.items=rows;state.next=result.next;state.loaded=rows.size;return true;
  }catch(e){if(id===epoch&&generation===treeGeneration)operationError("file.list",e);return false}finally{if(target.dataset.loading===String(generation))delete target.dataset.loading}
 }
 async function refreshDirectory(root,path,target){return fill(root,path,target,0,true)}
 async function refreshTree(root,path,target){
  if(!await refreshDirectory(root,path,target))return false;
  for(const node of directories.get(target)?.items.values()||[])if(node.open&&node.awChildren&&!await refreshTree(root,node.awPath,node.awChildren))return false;
  return true;
 }
 async function refreshChanged(root,paths){
  const changedPaths=new Set([...paths].map(p=>p.toLowerCase()));const parents=new Set([...paths].map(p=>p.slice(0,p.lastIndexOf("\\")).toLowerCase().replace(/\\$/,"")));
  const walk=async(path,target)=>{
   const key=path.toLowerCase().replace(/\\$/,"");
   if(parents.has(key)&&!await refreshDirectory(root,path,target))return false;
   for(const node of directories.get(target)?.items.values()||[])if(node.open&&node.awChildren){const k=node.awPath.toLowerCase();if(changedPaths.has(k)){if(!await refreshTree(root,node.awPath,node.awChildren))return false}else if([...parents].some(p=>p===k||p.startsWith(k+"\\"))&&!await walk(node.awPath,node.awChildren))return false}
   return true;
  };
  return walk(root.absolutePath,root.children);
 }
 const contextMenu=el("nav","awContext");contextMenu.hidden=true;pane.append(contextMenu);
 function menuButton(root,path,kind,isRoot=false){const button=el("button",null,"⋯");button.type="button";button.title=w("more");button.setAttribute("aria-label",w("more"));button.dataset.awLabel="more";button.dataset.awMenu="";button.onclick=e=>{e.stopPropagation();showContext(root,path,kind,isRoot,button)};button.oncontextmenu=e=>{e.preventDefault();showContext(root,path,kind,isRoot,button)};return button}
 function showContext(root,path,kind,isRoot,anchor){contextMenu.replaceChildren();const add=(k,fn,icon,disabled=false)=>{const b=btn(k,()=>{contextMenu.hidden=true;void fn()},icon);b.disabled=disabled;const text=label(el("span"),k);b.append(text);contextMenu.append(b)};if(kind==="directory"){add("newFile",()=>createItem(root,path,false,anchor),"filePlus");add("newFolder",()=>createItem(root,path,true,anchor),"folderPlus");add("paste",()=>paste(root,path),"clipboard",!clipboard)}if(!isRoot){add("rename",()=>renameItem(root,path,anchor),"write");add("copy",()=>{clipboard={rootId:root.rootId,path,cut:false}},"copy");add("cut",()=>{clipboard={rootId:root.rootId,path,cut:true}},"scissors");add("move",()=>moveItem(root,path),"folderMove")}if(kind==="file")add("save",()=>{const d=docs.get(keyFor(device,path));if(d){active=d.key;paintActive();return save()}},"save",!docs.get(keyFor(device,path))?.dirty);add("copyPath",()=>navigator.clipboard.writeText(path).catch(()=>setState("error")),"copy");add("refresh",()=>refreshAll(true),"refresh");if(!isRoot){const divider=el("hr");contextMenu.append(divider);add("delete",()=>removeItem(root,path),"trash")}contextMenu.hidden=false;const r=anchor.getBoundingClientRect(),p=pane.getBoundingClientRect();contextMenu.style.left=Math.max(0,Math.min(r.left-p.left,p.width-contextMenu.offsetWidth))+"px";contextMenu.style.top=Math.max(0,Math.min(r.bottom-p.top,p.height-contextMenu.offsetHeight))+"px"}
 function rootFor(path){const k=path.toLowerCase();return [...roots.values()].filter(r=>{const p=r.absolutePath.toLowerCase();return k.startsWith(p.endsWith("\\")?p:p+"\\")}).sort((a,b)=>b.absolutePath.length-a.absolutePath.length)[0]}
 async function transfer(root,path,destination,destRoot,operation,refresh=true){if(!destRoot)return setState("error");const affected=[...docs.values()].filter(d=>!d.isTerminal&&(d.path.toLowerCase()===path.toLowerCase()||d.path.toLowerCase().startsWith(path.toLowerCase()+"\\")));if(operation!=="file.copy"&&affected.some(d=>d.pending||d.dirty)){setState("unsynced");return}try{const m=await link.request("file.stat",{rootId:root.rootId,path});await link.request(operation,{rootId:root.rootId,path,version:m.version,destinationRootId:destRoot.rootId,destination});if(operation!=="file.copy"){for(const d of affected){const oldKey=d.key,newPath=destination+d.path.slice(path.length),key=keyFor(device,newPath);d.path=newPath;d.key=key;d.rootId=destRoot.rootId;tabLabel(d,newPath);d.view?.setPath(newPath);docs.delete(oldKey);docs.set(key,d);if(active===oldKey)active=key;try{const fresh=await link.request("file.stat",{rootId:d.rootId,path:d.path});d.version=fresh.version}catch{d.conflict=true}}}if(refresh){await refreshAll();paintActive()}return true}catch{setState("error");return false}}
 function cancelNaming(force=false){const n=naming;if(!n||n.pending&&!force)return false;naming=null;n.restore();return true}
 function startNaming({key,initial="",mount,restore,submit}){
  if(naming?.pending||!opened||!valid())return;cancelNaming();
  const input=el("input","awNameInput");input.type="text";input.value=initial;input.autocomplete="off";input.spellcheck=false;input.setAttribute("aria-label",w(key));input.placeholder=w(key);
  const n={input,pending:false,restore:()=>restore(input)},id=epoch;naming=n;mount(input);const started=performance.now();
  const report=ok=>record(ok?"ui":"error",C.events.action,{operation:"explorer."+key,ok,durationMs:Math.round(performance.now()-started)});
  const invalid=()=>{input.setAttribute("aria-invalid","true");input.title=w("invalidName");setState("error",w("invalidName"));input.focus()};
  async function commit(){if(naming!==n||n.pending)return;const name=input.value;if(!name||name.trim()!==name||/[<>:"/\\|?*\x00-\x1f]/.test(name)||/[. ]$/.test(name)||/^(?:CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(?:\.|$)/i.test(name)){invalid();return}if(name===initial){cancelNaming();return}
   n.pending=true;input.readOnly=true;input.removeAttribute("aria-invalid");try{if(!opened||id!==epoch||!valid())throw Error("scope_expired");if(!await submit(name))throw Error("workspace_failed");report(true);if(naming===n){cancelNaming(true);await refreshAll();paintActive()}}catch(e){if(naming===n&&id===epoch){n.pending=false;input.readOnly=false;input.setAttribute("aria-invalid","true");input.title=w("error")+" ("+safeCode(e)+")";operationError("explorer."+key,e);input.focus();report(false)}}}
  for(const type of ["click","pointerdown","dblclick","contextmenu"])input.addEventListener(type,e=>e.stopPropagation());
  input.addEventListener("input",()=>{input.removeAttribute("aria-invalid");input.title=""});
  input.addEventListener("keydown",e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==="Enter"){e.preventDefault();void commit()}else if(e.key==="Escape"){e.preventDefault();cancelNaming()}});
  input.focus();input.select();input.scrollIntoView({block:"nearest"});
 }
 function renameItem(root,path,anchor){if(naming?.pending)return;cancelNaming();const summary=anchor.closest("summary"),row=summary||anchor.closest(".awRow"),nameNode=row?.querySelector(".awTreeName");if(!nameNode)return;const original=summary?nameNode:nameNode.closest("button"),host=el("span","awInlineName"),initial=path.split("\\").at(-1);if(!original)return;
  startNaming({key:"rename",initial,mount(input){host.append(input);original.replaceWith(host)},restore(){host.replaceWith(original)},submit:name=>transfer(root,path,joinPath(path.slice(0,path.lastIndexOf("\\")),name),root,"file.rename",false)});
 }
 async function moveItem(root,path){const destination=prompt(w("destination"));if(destination)await transfer(root,path,destination,rootFor(destination),"file.move")}
 async function paste(root,parent){if(!clipboard)return;const source=roots.get(clipboard.rootId);if(!source)return;const c=clipboard;try{if(await transfer(source,c.path,joinPath(parent,c.path.split("\\").at(-1)),root,c.cut?"file.move":"file.copy")&&c.cut)clipboard=null}catch{setState("error")}}
 async function refreshAll(collapse=false){if(naming){if(!collapse||naming.pending)return;cancelNaming()}const chain=beginInteraction(record,C.events.action);let ok=true;
  if(collapse){treeGeneration++;for(const n of tree.querySelectorAll("details[open]"))n.open=false;for(const root of roots.values()){directories.delete(root.children);root.children.replaceChildren()}fileRows.clear();selectedFileRow=null}
  for(const root of roots.values()){if(collapse){if(!await fill(root,root.absolutePath,root.children))ok=false}else if(root.node.open)await refreshTree(root,root.absolutePath,root.children)}
  record(ok?"ui":"error",C.events.action,{chainId:chain.chainId,operation:"explorer.refresh",collapsed:collapse,ok,durationMs:Math.round(performance.now()-chain.start)});finishInteraction(record,chain,ok?"complete":"error");observeFrame(record,chain,()=>opened&&valid())
 }
 function createItem(root,parent,folder,anchor){if(naming?.pending)return;cancelNaming();const detail=anchor.closest("summary")?.parentElement,target=detail?.lastElementChild;if(!detail||!target)return;detail.open=true;const row=el("div","awInlineCreate awRow");row.append(folder?glyph("folder"):glyph("filePlus"));
  startNaming({key:folder?"newFolder":"newFile",mount(input){row.append(input);target.prepend(row)},restore(){row.remove()},async submit(name){const path=joinPath(parent,name);await link.request(folder?"folder.create":"file.create",{rootId:root.rootId,path,...(folder?{}:{content:"",encoding:"utf8"})});return true}});
 }
 async function removeItem(root,path){const d=docs.get(keyFor(device,path));if(!confirm(w("confirmDelete"))||d?.dirty&&!confirm(w("confirmDiscard")))return;try{const m=await link.request("file.stat",{rootId:root.rootId,path});await link.request("file.delete",{rootId:root.rootId,path,version:m.version,confirm:true});if(d)closeDoc(d,true);await refreshAll()}catch{setState("error")}}
 async function closeRoot(root){if(naming?.pending)return;cancelNaming();const related=[...docs.values()].filter(d=>d.rootId===root.rootId);if(related.some(d=>d.dirty)&&!confirm(w("confirmDiscard")))return;if(related.some(d=>d.isTerminal)&&!confirm(w("confirmTerminal")))return;try{await link.request("root.close",{rootId:root.rootId});for(const d of related){d.terminal?.dispose?.();closeDoc(d,true)}roots.delete(root.rootId);root.node.remove();for(const [key,node] of fileRows)if(!node.isConnected)fileRows.delete(key);empty.hidden=roots.size>0;if(selectedRoot===root.rootId)selectedRoot=roots.keys().next().value||null;remember();schedule(0)}catch{setState("error")}}
 async function openFile(root,path){if(batchBusy)return;const k=keyFor(device,path);if(docs.has(k)){active=k;selectedRoot=root.rootId;paintActive();return}if(docs.size+openingFiles.size>=C.tabMax||openingFiles.has(k))return;openingFiles.add(k);const id=epoch;setState("reading");try{const data=await readDocument(link,root.rootId,path,()=>id===epoch&&roots.has(root.rootId));if(id!==epoch||!roots.has(root.rootId)||docs.has(k))return;const d={...data,key:k,rootId:root.rootId};const tab=el("div","awTab"),select=el("button",null,path.split("\\").at(-1)),panel=el("div"),area=el("textarea");panel.style.height="100%";area.value=d.text;area.readOnly=!d.editable;area.spellcheck=false;area.setAttribute("aria-label",path.split("\\").at(-1));area.oninput=()=>{d.dirty=true;tab.dataset.dirty="true";setState("unsynced")};select.onclick=()=>{active=d.key;selectedRoot=d.rootId;paintActive()};tab.append(select,btn("close",()=>closeDoc(d),"close"));panel.append(area);d.view=mountEditor(area,path,{record});{const pageBar=el("div","awPage"),indicator=el("small"),prev=btn("previous",()=>void turnPage(false)),more=btn("next",()=>void turnPage(true));const update=()=>{pageBar.hidden=!d.large;panel.classList.toggle("awPaged",d.large);prev.disabled=!d.history.length||d.loadingChunk;more.disabled=d.next===null||d.loadingChunk;indicator.textContent=(d.start+1)+"–"+d.end+" / "+d.size+" B";area.readOnly=!d.editable};async function turnPage(forward){if(d.loadingChunk||d.pending||d.dirty&&!confirm(w("confirmDiscard")))return;d.loadingChunk=true;update();try{await (forward?nextChunk:previousChunk)(link,d);if(docs.get(d.key)===d){area.value=d.text;area.scrollTop=0;d.view.setPage(d.syntaxState,d.lineOffset);d.dirty=false;paintActive()}}catch{setState("error")}finally{d.loadingChunk=false;update()}}pageBar.append(prev,indicator,more);panel.prepend(pageBar);d.updatePage=update;update()}d.tab=tab;d.select=select;d.panel=panel;d.area=area;tabLabel(d,path);docs.set(k,d);tabs.append(tab);editor.append(panel);active=k;selectedRoot=root.rootId;paintActive()}catch(e){if(id===epoch)operationError("file.open",e)}finally{openingFiles.delete(k)}}
 async function createTerminal(){if(batchBusy)return;
 if(!terminalReady){try{const info=await link.request("local.status");terminalReady=info.terminalReady===true;terminalReason=info.terminalReason||""}catch{}if(!terminalReady){const key=terminalReason==="terminal_module_not_found"?"terminalModule":terminalReason==="terminal_native_load_failed"?"terminalNative":"terminalLoad";setState("error",w(key));if(confirm(w(key)+"\n"+w("terminalRepair")))configure();return}}let root=roots.get(selectedRoot)||roots.values().next().value;if(!root)root=await chooseRoot("directory");if(!root||!opened)return;if(docs.size+openingFiles.size>=C.tabMax||[...docs.values()].filter(d=>d.isTerminal).length>=C.terminal.maxSessions){setState("error",w("terminalFailed"));return}
 const id=epoch,key="terminal:"+crypto.randomUUID(),panel=el("div","awTerminal"),tab=el("div","awTab"),select=el("button",null,"PS "+(++terminalNumber)),d={key,rootId:root.rootId,path:root.absolutePath,panel,tab,select,isTerminal:true,terminalState:"reading"};tabLabel(d,select.textContent);d.terminal={};select.onclick=()=>{active=key;paintActive();d.terminal?.focus?.()};tab.append(select,btn("close",()=>void closeTerminal(d),"close"));docs.set(key,d);tabs.append(tab);editor.append(panel);active=key;paintActive();
 try{const terminal=await openTerminal({link,rootId:root.rootId,host:panel,valid:()=>id===epoch&&valid()&&docs.get(key)===d,visible:()=>active===key&&!panel.hidden,record,onState:s=>{d.terminalState=s;if(active===key)setState(s)},words:w});if(id!==epoch||docs.get(key)!==d){await terminal.close().catch(()=>terminal.dispose());return}d.terminal=terminal;d.terminalState="synced";paintActive();if(active===key)terminal.focus()}catch(e){if(docs.get(key)===d){closeDoc(d,true);setState("error",w(e.message==="terminal_dependency_missing"?"terminalUnavailable":"terminalFailed"));record("error",C.events.action,{operation:"terminal.create",ok:false});alert(w(e.message==="terminal_dependency_missing"?"terminalUnavailable":"terminalFailed"))}}
 }
 async function closeTerminal(d){if(batchBusy||!confirm(w("confirmTerminal")))return;try{if(!d.terminal?.close)throw Error("terminal_pending");await d.terminal.close();closeDoc(d,true)}catch(e){operationError("terminal.close",e)}}
 function closeDoc(d,force=false){if(!force&&(batchBusy||d.pending||d.loadingChunk))return;if(d.dirty&&!force&&!confirm(w("confirmDiscard")))return;const keys=[...docs.keys()],index=keys.indexOf(d.key);docs.delete(d.key);d.view?.dispose();d.tab.remove();d.panel.remove();if(active===d.key)active=keys[index+1]||keys[index-1]||null;paintActive()}
 async function reload(d){const id=epoch,version=d.version,rootId=d.rootId,path=d.path,original=d.area.value,clean=()=>id===epoch&&opened&&valid()&&document.visibilityState==="visible"&&docs.get(d.key)===d&&d.version===version&&d.rootId===rootId&&d.path===path&&!d.dirty&&!d.pending&&!d.loadingChunk&&d.area.value===original&&sync.checked&&!batchBusy&&!naming;const value=await readDocument(link,rootId,path,()=>id===epoch&&docs.get(d.key)===d);if(!clean()){if(docs.get(d.key)===d){d.conflict=true;if(d.key===active)setState("unsynced")}return false}const {selectionStart,selectionEnd,scrollTop,scrollLeft}=d.area;Object.assign(d,value,{conflict:false});d.area.value=d.text;d.area.setSelectionRange(Math.min(selectionStart,d.text.length),Math.min(selectionEnd,d.text.length));d.area.scrollTop=scrollTop;d.area.scrollLeft=scrollLeft;d.view?.setPage(d.syntaxState,d.lineOffset);d.area.readOnly=!d.editable;d.updatePage?.();paintActive();return true}
 async function save(d=docs.get(active)){if(!d||d.isTerminal||!d.dirty)return true;if(!d.editable||d.area.readOnly||d.pending||d.loadingChunk)return false;const value=d.area.value;d.pending=true;setState("reading");try{const content=encodeText(value,d.lineStyle);const result=await link.request(d.large?"file.patch":"file.write",{rootId:d.rootId,path:d.path,version:d.version,content,...(d.large?{offset:d.start,length:d.end-d.start}:{encoding:"base64"})});d.version=result.version;d.size=result.size;if(d.large){d.end=d.start+result.replacementBytes;d.next=d.end<d.size?d.end:null;d.updatePage?.()}d.text=value;d.dirty=d.area.value!==value;d.conflict=false;paintActive();return !d.dirty}catch(e){d.conflict=true;operationError("file.save",e);return false}finally{d.pending=false}}
 async function saveBatch(){let saved=0,failed=0;for(const d of [...docs.values()])if(!d.isTerminal&&d.dirty){if(await save(d))saved++;else failed++}return {saved,failed}}
 async function runBatch(operation,fn){if(batchBusy)return false;batchBusy=true;const chain=beginInteraction(record,C.events.action);let result={ok:false};try{result=await fn();return result.ok}finally{batchBusy=false;record(result.ok?"ui":"error",C.events.action,{chainId:chain.chainId,operation,...result,durationMs:Math.round(performance.now()-chain.start)});finishInteraction(record,chain,result.ok?"complete":"error");observeFrame(record,chain,()=>opened&&valid())}}
 async function saveAll(){return runBatch("tabs.save_all",async()=>{const r=await saveBatch();if(r.failed)setState("error",w("batchSaveFailed")+" ("+r.failed+")");else setState("synced",w("allSaved"));return {...r,ok:r.failed===0}})}
 async function closeAll(){return runBatch("tabs.close_all",async()=>{
  if(openingFiles.size||[...docs.values()].some(d=>d.pending||d.loadingChunk||d.isTerminal&&!d.terminal?.close)){setState("error",w("batchPending"));return {ok:false}}
  if([...docs.values()].some(d=>d.dirty)){if(!confirm(w("saveBeforeCloseAll")))return {ok:false,cancelled:true};const r=await saveBatch();if(r.failed||[...docs.values()].some(d=>d.dirty)){setState("error",w("batchSaveFailed"));return {...r,ok:false}}}
  if([...docs.values()].some(d=>d.isTerminal)&&!confirm(w("confirmCloseAllTerminal")))return {ok:false,cancelled:true};
  let closed=0,failed=0;for(const d of [...docs.values()]){if(d.dirty||d.pending){failed++;continue}try{if(d.isTerminal)await d.terminal.close();closeDoc(d,true);closed++}catch(e){failed++;operationError("terminal.close",e)}}
  if(failed)setState("error",w("batchCloseFailed")+" ("+failed+")");return {closed,failed,ok:failed===0}
 })}
 sync.onchange=()=>{if(sync.checked&&!confirm(w("syncWarning")))sync.checked=false;record("ui",C.events.action,{operation:"sync.toggle",ok:true,enabled:sync.checked});if(sync.checked){forceReconcile=true;schedule(0)}};
 function clear(force=true){if(!force&&naming?.pending)return false;if(!force&&[...docs.values()].some(d=>d.dirty)&&!confirm(w("confirmDiscard")))return false;if(!force&&[...docs.values()].some(d=>d.isTerminal)&&!confirm(w("confirmTerminal")))return false;hideTools();writer.cancel();for(const item of transferControls.values())item.writer.cancel();schedulerState=null;manualViewer?.close();clearTimeout(toastTimer);failureToast.hidden=true;cancelNaming(true);dock?.unmount();epoch++;treeGeneration++;picker.cancel();requested=false;opened=false;clearTimeout(timer);loadingScreen.hide();gateSerial++;gateConfirmation.cancel();if(gate.open)gate.close();for(const root of roots.values()){void link.request("root.close",{rootId:root.rootId}).catch(()=>{});root.node.remove()}roots.clear();empty.hidden=false;selectedRoot=null;for(const d of docs.values()){d.terminal?.dispose?.();d.view?.dispose();d.tab.remove();d.panel.remove()}docs.clear();fileRows.clear();selectedFileRow=null;clipboard=null;contextMenu.hidden=true;openingFiles.clear();active=null;owner=null;scopeAtOpen=null;storageAtOpen=null;pane.hidden=true;tool.hidden=true;tools.hidden=true;delete document.body.dataset.agentWorkspace;record("ui",C.events.close,{ok:true});onClose();return true}
 document.getElementById("repoBrandHome").addEventListener("click",e=>{if(opened){e.preventDefault();e.stopImmediatePropagation();clear(false)}},true);
 document.addEventListener("keydown",e=>{if(!opened||dock?.contains(e.target))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="s"){e.preventDefault();if(!batchBusy)void (e.shiftKey?saveAll():save())}if(e.ctrlKey&&e.key==="Tab"&&docs.size>1){e.preventDefault();const keys=[...docs.keys()],i=keys.indexOf(active);active=keys[(i+(e.shiftKey?keys.length-1:1))%keys.length];paintActive()}if(e.key==="Escape"&&!tools.hidden)hideTools()});
 foot.append(btn("save",()=>void save(),"save"));
 document.addEventListener("click",e=>{if(!contextMenu.contains(e.target)&&!e.target.closest?.("[data-aw-menu]"))contextMenu.hidden=true;if(!tools.hidden&&!tools.contains(e.target)&&!tool.contains(e.target))hideTools()});
 document.addEventListener("localechange",()=>{for(const [n,k] of labels)if(n.isConnected)n.textContent=w(k);else labels.delete(n);for(const n of document.querySelectorAll("[data-aw-label]")){n.title=w(n.dataset.awLabel);n.setAttribute("aria-label",n.title)}if(opened){const d=docs.get(active);crumb.textContent=d?d.path:w("empty");setState(state,stateDetail)}paintScheduler();for(const item of transferControls.values())paintTransfer(item);picker.localize();dock?.localize();if(gate.open)renderGate()});
 document.addEventListener("agentrepositorysync",()=>{if((opened||requested)&&!valid()){clear();return}if(requested&&!busy&&!opened&&!gate.open&&!document.querySelector("dialog[open]"))void open()});
 const routeObserver=new MutationObserver(()=>{if(![CORE.routes.home,CORE.routes.workspace].includes(document.body.dataset.page)&&(opened||requested))clear()});routeObserver.observe(document.body,{attributes:true,attributeFilter:["data-page"]});
 document.addEventListener("visibilitychange",()=>{if(opened){forceReconcile=true;schedule(0)}});window.addEventListener("resize",layout,{passive:true});const headerObserver=new ResizeObserver(layout);headerObserver.observe(header);
 function agentContext(){if(!opened||!valid())return null;const id=epoch,deviceId=device;const live=()=>opened&&id===epoch&&valid();const available=()=>[...docs.values()].filter(d=>!d.isTerminal&&!d.conflict&&roots.has(d.rootId));
  return {deviceId,valid:live,async path(name,args={},chatPath){if(!live())throw Error("scope_expired");return link.request("chat.path",{name,parameters:args,chatPath})},async ps(name,args={}){if(!live()||!["ps_status","ps_execute","ps_task_status","ps_task_output","ps_cancel","ps_history","ps_session_list","ps_session_close"].includes(name))throw Error("scope_expired");return link.request("chat."+name,args)},async call(name,args={}){if(!live())throw Error("scope_expired");const start=performance.now();let bytes=0,ok=false;try{
   const info=await link.request("local.status");if(!live()||!info.authorized||info.deviceId!==deviceId)throw Error("workspace_permission_required");
   if(name==="workspace_roots"){const result=await link.request("root.list",{});if(!live())throw Error("scope_expired");ok=true;return {roots:result.roots.filter(r=>roots.has(r.rootId))}}
   if(name==="workspace_list_files"){ok=true;return {files:available().filter(d=>info.roots?.some(r=>r.rootId===d.rootId)).map(d=>({id:d.key,path:d.path,size:d.size,active:d.key===active,dirty:!!d.dirty,version:d.version}))}}
   const d=available().find(v=>v.key===args.id&&info.roots?.some(r=>r.rootId===v.rootId));if(!d)throw Error("workspace_file_not_open");
   const offset=args.offset??0;if(!Number.isSafeInteger(offset)||offset<0)throw Error("invalid_range");
   const meta=await link.request("file.stat",{rootId:d.rootId,path:d.path});if(!live()||docs.get(d.key)!==d||meta.version!==d.version)throw Error("file_conflict");
   if(name==="workspace_read_buffer"){const value=d.area.value;if(offset>value.length)throw Error("invalid_range");const text=value.slice(offset,offset+C.chatDock.readChars);bytes=new TextEncoder().encode(text).length;ok=true;return {id:d.key,text,offset,next:offset+text.length<value.length?offset+text.length:null,bufferStartByte:d.start,bufferEndByte:d.end,dirty:!!d.dirty,partial:d.large}}
   if(name!=="workspace_read_file")throw Error("invalid_operation");
   if(offset>meta.size)throw Error("invalid_range");
   const page=await readPage(link,d.rootId,d.path,meta,offset,Math.min(C.chunkBytes,C.chatDock.readChars));if(!live()||docs.get(d.key)!==d)throw Error("scope_expired");bytes=page.end-page.start;ok=true;return {id:d.key,text:page.text,offset,next:page.next,version:meta.version}
  }finally{const durationMs=Math.round(performance.now()-start);record(ok?"storage":"error",C.events.action,{operation:name,ok,bytes,durationMs,KBps:durationMs>0?bytes/1024*1000/durationMs:undefined})}}};
 }
 return {open,clear,agentContext,opened:()=>opened,route:()=>dock?.route(),back(){if(manualViewer?.opened){manualViewer.back();return true}if(picker.visible()){picker.cancel();return true}if(loadingScreen.visible()||gate.open){clear();return true}if(!opened)return false;if(!contextMenu.hidden){contextMenu.hidden=true;return true}if(!tools.hidden){hideTools();return true}if(dock?.back())return true;clear(false);return true}};
}
