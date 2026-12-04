import {CORE} from "./linkcore.js?v=0086";
// Measure actual wrapped text rather than counting characters.
export function resizeComposer(input){
 if(!input.clientWidth)return;
 const style=getComputedStyle(input),border=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);
 input.style.overflowY="hidden";
 input.style.height="0px";
 const needed=input.scrollHeight+border;
 input.style.height=needed+"px";
 input.style.overflowY=input.scrollHeight>input.clientHeight+1?"auto":"hidden";
}


 
// Composer actions are a local overlay: do not rebuild chat rows or touch storage.
export function initComposerActions({trigger,dialog,t,record,config,available,onUpload,onDownload=null,canDownload=()=>true,onAgent=()=>true,measure=(event,apply)=>apply(),doc=document}){
 const create=(tag,cls)=>{const n=doc.createElement(tag);if(cls)n.className=cls;return n};
 const wrapper=create("div","wsComposerActions"),menu=create("div","wsComposerActionMenu");
 menu.id="wsComposerActionMenu";menu.hidden=true;menu.setAttribute("role","group");
 trigger.type="button";trigger.classList.add("wsComposerActionTrigger");trigger.setAttribute("aria-controls",menu.id);trigger.setAttribute("aria-expanded","false");
 const plus=create("span","wsComposerPlus");plus.textContent="+";plus.setAttribute("aria-hidden","true");trigger.replaceChildren(plus);
 const svg=(path)=>{const s=doc.createElementNS("http://www.w3.org/2000/svg","svg"),p=doc.createElementNS("http://www.w3.org/2000/svg","path");for(const [k,v] of Object.entries({viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"1.7","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"}))s.setAttribute(k,v);p.setAttribute("d",path);s.append(p);return s};
 const makeAction=(path,key)=>{const b=create("button","wsComposerActionRow"),label=create("span");b.type="button";b.append(svg(path),label,svg("m10 6 6 6-6 6"));return {button:b,label,key}};
 const upload=makeAction("m20 11-8 8a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a1.5 1.5 0 0 1-2-2l8-8","ws_uploadAttachment");
 const agent=makeAction(CORE.workspace.messages.agentIcon,"ws_agentManagement");
 const download=onDownload?makeAction("M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4","ws_downloadChat"):null;
 const actions=(download?[download,agent,upload]:[upload,agent]);
 menu.append(...actions.map(action=>action.button));
 wrapper.append(trigger,menu);
 for(const [key,value] of Object.entries({"--ws-action-ms":config.animationMs+"ms","--ws-action-gap":config.gapPx+"px","--ws-action-inset":config.insetPx+"px","--ws-action-width":config.menuWidthPx+"px","--ws-action-row":config.menuRowPx+"px","--ws-action-icon":config.iconPx+"px","--ws-action-radius":config.menuRadiusPx+"px","--ws-action-rotate":config.rotateDeg+"deg"}))wrapper.style.setProperty(key,value);
 dialog.style.setProperty("--ws-agent-management-width",config.dialogWidthPx+"px");dialog.style.setProperty("--ws-agent-management-body",config.dialogBodyPx+"px");
 function labels(){const name=t("ws_composerActions");trigger.title=name;trigger.setAttribute("aria-label",name);menu.setAttribute("aria-label",name);for(const a of actions)a.label.textContent=t(a.key)}
 function closeMenu(reason,focus=false){if(menu.hidden)return false;measure("workspace_composer_menu_close",()=>{menu.hidden=true;trigger.setAttribute("aria-expanded","false");record("ui","workspace_composer_menu_close",{reason});if(focus&&available())trigger.focus({preventScroll:true})});return true}
 function openMenu(keyboard=false){if(!available()||dialog.open||!menu.hidden)return false;if(download)download.button.disabled=!canDownload();measure("workspace_composer_menu_open",()=>{menu.hidden=false;trigger.setAttribute("aria-expanded","true");record("ui","workspace_composer_menu_open");if(keyboard)actions.find(a=>!a.button.disabled)?.button.focus({preventScroll:true})});return true}
 trigger.onclick=e=>{if(!closeMenu("toggle",true))openMenu(e.detail===0)};
 upload.button.onclick=()=>{if(menu.hidden||!available())return;closeMenu("upload",true);record("ui","workspace_composer_upload_select");onUpload()}; // synchronous native picker activation
 if(download)download.button.onclick=()=>{
  if(menu.hidden||!available()||!canDownload())return;
  closeMenu("download",true);
  onDownload();
 };
 let restoreDialogFocus=true;
 function openAgent(){if(!available()||dialog.open)return false;restoreDialogFocus=true;measure("workspace_agent_management_open",()=>{dialog.showModal();record("ui","workspace_agent_management_open")});return true}
 agent.button.onclick=()=>{if(menu.hidden||!available()||dialog.open)return;closeMenu("agent",true);if(onAgent()!==false)openAgent()};
 dialog.addEventListener("close",()=>{record("ui","workspace_agent_management_close");if(restoreDialogFocus&&available())trigger.focus({preventScroll:true})});
 doc.addEventListener("pointerdown",e=>{if(!menu.hidden&&!wrapper.contains(e.target))closeMenu("outside")});
 doc.addEventListener("focusin",e=>{if(!menu.hidden&&!wrapper.contains(e.target))closeMenu("focus_out")});
 wrapper.addEventListener("keydown",e=>{if(e.key==="Escape"&&closeMenu("escape",true)){e.preventDefault();e.stopPropagation()}});
 function dismiss(reason){closeMenu(reason);if(dialog.open){restoreDialogFocus=false;dialog.close()}}
 function back(){if(dialog.open){dialog.close();return true}return closeMenu("back",true)}
 labels();return {element:wrapper,labels,dismiss,back,openAgent};
}
