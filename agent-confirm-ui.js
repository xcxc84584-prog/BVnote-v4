// Shared Agent confirmation dialog. No native browser dialogs; validate context after consent.
export function createAgentConfirmation({t,record,active}){
 let popup=null;
 function cancel(){if(popup?.open)popup.close("cancel")}
 function ask(message,{inform=false,title="",fields=[],cancelKey="agentBack",variant=""}={}){if(popup||!active())return Promise.resolve(false);
 return new Promise(resolve=>{const d=document.createElement("dialog");d.className="agentConfirmDialog"+(variant==="account"?" accountConfirmDialog":"");popup=d;const p=document.createElement("p");p.textContent=message;const row=document.createElement("div");row.className="agentActions";
 const button=(key,value,cls)=>{const b=document.createElement("button");b.type="button";b.textContent=t(key);if(cls)b.className=cls;b.onclick=()=>d.close(value);return b};
 if(title){const head=document.createElement("div"),h=document.createElement("h2"),close=document.createElement("button");head.className="accountConfirmHeading";h.textContent=title;h.id="agentConfirmTitle";d.setAttribute("aria-labelledby",h.id);close.type="button";close.className="accountConfirmClose";close.textContent="×";close.setAttribute("aria-label",t("close"));close.onclick=()=>d.close("cancel");head.append(h,close);d.append(head)}if(fields.length){const details=document.createElement("div");details.className="accountConfirmFields";for(const [label,value] of fields){const field=document.createElement("div"),name=document.createElement("span"),v=document.createElement("strong");field.className="accountConfirmField";name.textContent=label;v.textContent=value;field.append(name,v);details.append(field)}d.append(details)}if(!inform)row.append(button(cancelKey,"cancel"));row.append(button("agentConfirmAction","ok","agentPrimary"));d.append(p,row);document.body.append(d);
 d.addEventListener("close",()=>{const approved=d.returnValue==="ok"&&active();if(popup===d)popup=null;d.remove();record("ui","agent_confirm",{ok:approved});resolve(approved)},{once:true});
 try{d.showModal()}catch{popup=null;d.remove();resolve(false)}
 });
 }
 return {ask,cancel,notify:message=>ask(message,{inform:true})};
}
