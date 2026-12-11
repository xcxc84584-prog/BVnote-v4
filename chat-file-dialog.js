import {CORE} from "./linkcore.js?v=0128";
import {markdownFilename} from "./text-piece-document.js?v=0128";
export function createChatFileDialog({t,extension,maxLength,onSubmit}){
 const el=(tag,cls="",text="")=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text)node.textContent=text;return node};
 const dialog=el("dialog","wsEdit fileEditorPopup chatFileDialog"),form=el("form"),heading=el("h2","",t("ws_panelChatFile")),field=el("input"),label=el("label","chatFileLabel",t("fileEditorFilename")+"（"+extension+"）"),actions=el("div","chatFileActions"),cancel=el("button","",t("cancel")),submit=el("button","",t("fileEditorEdit"));
 for(const [key,value] of Object.entries(CORE.workspace.chatFile.layout))dialog.style.setProperty("--chat-file-"+key,value+"px");
 field.required=true;field.maxLength=maxLength;field.autocomplete="off";field.spellcheck=false;
 const filename=()=>markdownFilename(field.value.trim().replace(/\.md$/i,""));
 cancel.type="button";cancel.onclick=()=>dialog.close();submit.type="submit";submit.disabled=true;
 label.append(field);actions.append(cancel,submit);form.append(heading,label,actions);dialog.append(form);document.body.append(dialog);
 field.oninput=()=>{const ok=!!filename();submit.disabled=!ok;field.setAttribute("aria-invalid",String(!ok))};
 form.onsubmit=e=>{e.preventDefault();const name=filename();if(name)onSubmit(name)};
 return {dialog,field}
}
