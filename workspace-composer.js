import {CORE} from "./linkcore.js?v=0128";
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


 
const E=CORE.workspace.enterMode;
export function readEnterMode(owner,storage){if(!owner)return {mode:E.defaultMode,ok:true};try{const value=(storage??globalThis.localStorage).getItem(E.storagePrefix+owner);return {mode:value===E.newline?E.newline:E.defaultMode,ok:true}}catch{return {mode:E.defaultMode,ok:false}}}
export function saveEnterMode(owner,mode,storage){if(!owner)return false;try{(storage??globalThis.localStorage).setItem(E.storagePrefix+owner,mode);return true}catch{return false}}
export function shouldSendOnEnter(mode,event,composing=false){return mode===E.send&&event.key==="Enter"&&!event.shiftKey&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!composing&&!event.isComposing&&event.keyCode!==229}
export function bindComposerEnter(input,{getMode,submit}){
 let composing=false,handled=false,bypass=false;
 input.addEventListener("compositionstart",()=>{composing=true});
 input.addEventListener("compositionend",()=>{composing=false});
 input.addEventListener("keydown",e=>{if(e.key!=="Enter")return;handled=false;bypass=!shouldSendOnEnter(getMode(),e,composing);if(bypass)return;handled=true;e.preventDefault();if(!e.repeat)submit()});
 input.addEventListener("keyup",e=>{if(e.key==="Enter"){handled=false;bypass=false}});
 input.addEventListener("blur",()=>{handled=false;bypass=false;composing=false});
 // Mobile keyboards may emit a cancelable beforeinput without a keydown.
 input.addEventListener("beforeinput",e=>{if(getMode()!==E.send||bypass||composing||e.isComposing||!e.cancelable||!["insertLineBreak","insertParagraph"].includes(e.inputType))return;e.preventDefault();if(!handled)submit()});
}
// Composer actions are a bottom panel: do not rebuild chat rows or touch message storage.
export function initComposerActions({trigger,dialog,t,record,config,available,onUpload,onDownload=null,onImport=null,onChatFile=null,onPsLog=null,canDownload=()=>true,canImport=()=>true,canChatFile=()=>true,onAgent=()=>true,measure=(event,apply)=>apply(),input=null,doc=document}){
 const create=(tag,cls)=>{const n=doc.createElement(tag);if(cls)n.className=cls;return n};
 const wrapper=create("div","wsComposerActions"),menu=create("div","wsComposerActionMenu");
 menu.id="wsComposerActionMenu";menu.hidden=true;menu.setAttribute("role","group");
 trigger.type="button";trigger.classList.add("wsComposerActionTrigger");trigger.setAttribute("aria-controls",menu.id);trigger.setAttribute("aria-expanded","false");
 const plus=create("span","wsComposerPlus");plus.textContent="+";plus.setAttribute("aria-hidden","true");trigger.replaceChildren(plus);
 const svg=(path)=>{const s=doc.createElementNS("http://www.w3.org/2000/svg","svg"),p=doc.createElementNS("http://www.w3.org/2000/svg","path");for(const [k,v] of Object.entries({viewBox:"0 0 24 24",fill:"none",stroke:"currentColor","stroke-width":"1.7","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true"}))s.setAttribute(k,v);p.setAttribute("d",path);s.append(p);return s};
 const makeAction=(path,key)=>{const b=create("button","wsComposerActionRow"),label=create("span");b.type="button";b.append(svg(path),label);return {button:b,label,key}};
 const upload=makeAction("m20 11-8 8a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a1.5 1.5 0 0 1-2-2l8-8","ws_panelAttachment");
 const agent=makeAction(CORE.workspace.messages.agentIcon,"ws_panelAgent");const mark=create("span","wsAgentMatchMark"),iconWrap=create("span");iconWrap.style.cssText="position:relative;display:inline-flex";iconWrap.append(svg(CORE.workspace.messages.agentIcon),mark);agent.button.replaceChildren(iconWrap,agent.label);mark.style.cssText="position:absolute;top:-3px;right:-4px;font-size:"+CORE.workspace.agentToast.badgePx+"px;line-height:1;font-weight:bold;color:currentColor;background:inherit";mark.setAttribute("aria-hidden","true");let agentMatch=false,agentMatchLabel="";function setAgentMatch(matched,label=""){agentMatch=!!matched;agentMatchLabel=label;mark.textContent=agentMatch?"✓":"×";agent.button.title=label;agent.button.setAttribute("aria-label",t(agent.key)+(label?" · "+label:""))}setAgentMatch(false);
 const icons=config.chatMenuIcons||CORE.workspace.composerActions.chatMenuIcons;
 const chat=onImport&&onDownload?makeAction(icons.chat,"ws_panelDownload"):null;
 const download=onDownload?makeAction(chat?icons.export:"M12 3v12m-4-4 4 4 4-4M4 16v4h16v-4",chat?"ws_panelChatExport":"ws_panelDownload"):null;
 const importAction=chat?makeAction(icons.import,"ws_panelChatImport"):null;
 const returnAction=chat?makeAction(icons.back,"ws_panelChatBack"):null;
 const chatFile=chat&&onChatFile?makeAction(icons.file||CORE.workspace.composerActions.chatMenuIcons.file,"ws_panelChatFile"):null;
 let level=1;
 let owner=null,enterMode=E.defaultMode;
 const modeAction=makeAction(E.icons[enterMode],E.labels[enterMode]);
 const psLog=onPsLog?makeAction("M3 4h18v16H3zM6 8l4 4-4 4m7 0h5","ws_panelPsLog"):null;
 const actions=[upload,...(chat?[chat]:download?[download]:[]),...(psLog?[psLog]:[]),agent,modeAction];
 const secondary=chat?[returnAction,importAction,download,...(chatFile?[chatFile]:[])]:[];
 function paintMode(){modeAction.key=E.labels[enterMode];modeAction.button.replaceChildren(svg(E.icons[enterMode]),modeAction.label);modeAction.label.textContent=t(modeAction.key);modeAction.button.setAttribute("aria-label",t(modeAction.key));input?.setAttribute("enterkeyhint",E.hints[enterMode])}
 function restoreMode(nextOwner){if(owner===nextOwner)return;owner=nextOwner;const result=readEnterMode(owner);enterMode=result.mode;paintMode();if(owner)record(result.ok?"ui":"error",E.events.restore,{mode:enterMode,ok:result.ok})}
 modeAction.button.onclick=()=>{if(menu.hidden||!available())return;measure(E.events.change,()=>{enterMode=enterMode===E.send?E.newline:E.send;paintMode();record("ui",E.events.change,{mode:enterMode});const ok=saveEnterMode(owner,enterMode);record(ok?"ui":"error",E.events.save,{mode:enterMode,ok})})};
 menu.append(...actions.map(action=>action.button));
 wrapper.append(trigger,menu);
 for(const [key,value] of Object.entries({"--ws-action-ms":config.animationMs+"ms","--ws-action-gap":config.gapPx+"px","--ws-action-inset":config.insetPx+"px","--ws-action-width":config.menuWidthPx+"px","--ws-action-row":config.menuRowPx+"px","--ws-action-icon":config.iconPx+"px","--ws-action-radius":config.menuRadiusPx+"px","--ws-action-rotate":config.rotateDeg+"deg"})){wrapper.style.setProperty(key,value);menu.style.setProperty(key,value)}
 for(const [key,value] of Object.entries({"--ws-panel-columns":actions.length,"--ws-panel-padding":config.panelPaddingPx+"px","--ws-panel-gap":config.panelGapPx+"px","--ws-panel-touch":config.panelTouchPx+"px","--ws-panel-label":config.panelLabelPx+"px"}))menu.style.setProperty(key,value);
 dialog.style.setProperty("--ws-agent-management-width",config.dialogWidthPx+"px");dialog.style.setProperty("--ws-agent-management-body",config.dialogBodyPx+"px");
 function paintLevel(next,focus=false){level=next;const group=level===2?secondary:actions;menu.style.setProperty("--ws-panel-columns",group.length);menu.replaceChildren(...group.map(a=>a.button));if(chat){chat.button.setAttribute("aria-expanded",String(level===2));chat.button.setAttribute("aria-controls",menu.id);importAction.button.disabled=!canImport()}if(download)download.button.disabled=!canDownload();if(chatFile)chatFile.button.disabled=!canChatFile();if(focus)group.find(a=>!a.button.disabled)?.button.focus({preventScroll:true})}
 function switchLevel(next){if(menu.hidden||!available()||!chat||next===level)return false;measure("workspace_composer_menu_level",()=>{paintLevel(next,true);record("ui","workspace_composer_menu_level",{level:next})});return true}
 function labels(){const name=t("ws_composerActions");trigger.title=name;trigger.setAttribute("aria-label",name);menu.setAttribute("aria-label",name);for(const a of [...actions,...secondary]){a.label.textContent=t(a.key);a.button.setAttribute("aria-label",t(a.key))}setAgentMatch(agentMatch,agentMatchLabel);paintMode()}
 function closeMenu(reason,focus=false){if(menu.hidden)return false;measure("workspace_composer_menu_close",()=>{menu.hidden=true;paintLevel(1);trigger.setAttribute("aria-expanded","false");record("ui","workspace_composer_menu_close",{reason});if(focus&&available())trigger.focus({preventScroll:true})});return true}
 function openMenu(keyboard=false){if(!available()||dialog.open||!menu.hidden)return false;if(input&&doc.activeElement===input)input.blur();paintLevel(1);measure("workspace_composer_menu_open",()=>{menu.hidden=false;trigger.setAttribute("aria-expanded","true");record("ui","workspace_composer_menu_open");if(keyboard)actions.find(a=>!a.button.disabled)?.button.focus({preventScroll:true})});return true}
 trigger.onclick=e=>{if(!closeMenu("toggle",true))openMenu(e.detail===0)};
 upload.button.onclick=()=>{if(menu.hidden||!available())return;closeMenu("upload",true);record("ui","workspace_composer_upload_select");onUpload()}; // synchronous native picker activation
 if(chat){chat.button.onclick=()=>switchLevel(2);returnAction.button.onclick=()=>switchLevel(1);importAction.button.onclick=()=>{if(menu.hidden||level!==2||!available()||!canImport())return;closeMenu("import",true);record("ui","workspace_chat_zip_import_select");onImport()}}
 if(chatFile)chatFile.button.onclick=()=>{if(menu.hidden||level!==2||!available()||!canChatFile())return;closeMenu("chat_file",true);onChatFile()};
 if(download)download.button.onclick=()=>{
  if(menu.hidden||!available()||!canDownload()||(chat&&level!==2))return;
  closeMenu("download",true);
  onDownload();
 };
 if(psLog)psLog.button.onclick=()=>{if(menu.hidden||!available())return;closeMenu("ps_log",true);onPsLog()};
 let restoreDialogFocus=true;
 function openAgent(){if(!available()||dialog.open)return false;restoreDialogFocus=true;measure("workspace_agent_management_open",()=>{dialog.showModal();record("ui","workspace_agent_management_open")});return true}
 agent.button.onclick=()=>{if(menu.hidden||!available()||dialog.open)return;closeMenu("agent",true);if(onAgent()!==false)openAgent()};
 dialog.addEventListener("close",()=>{record("ui","workspace_agent_management_close");if(restoreDialogFocus&&available())trigger.focus({preventScroll:true})});
 doc.addEventListener("pointerdown",e=>{if(!menu.hidden&&!wrapper.contains(e.target)&&!menu.contains(e.target))closeMenu("outside")});
 doc.addEventListener("focusin",e=>{if(!menu.hidden&&!wrapper.contains(e.target)&&!menu.contains(e.target))closeMenu("focus_out")});
 for(const target of [wrapper,menu])target.addEventListener("keydown",e=>{if(e.key==="Escape"&&(level===2?switchLevel(1):closeMenu("escape",true))){e.preventDefault();e.stopPropagation()}});
 function dismiss(reason){closeMenu(reason);if(dialog.open){restoreDialogFocus=false;dialog.close()}}
 function back(){if(dialog.open){dialog.close();return true}return level===2?switchLevel(1):closeMenu("back",true)}
 labels();return {element:wrapper,panel:menu,labels,dismiss,closeMenu,back,openAgent,restoreMode,setAgentMatch,getMode:()=>enterMode};
}
