// Shared Agent confirmation dialog. No native browser dialogs; validate context after consent.
export function createAgentConfirmation({t,record,active}){
 let popup=null;
 function cancel(){if(popup?.open)popup.close("cancel")}
 function ask(message,{inform=false}={}){if(popup||!active())return Promise.resolve(false);
 return new Promise(resolve=>{const d=document.createElement("dialog");d.className="agentConfirmDialog";popup=d;const p=document.createElement("p");p.textContent=message;const row=document.createElement("div");row.className="agentActions";
 const button=(key,value,cls)=>{const b=document.createElement("button");b.type="button";b.textContent=t(key);if(cls)b.className=cls;b.onclick=()=>d.close(value);return b};
 if(!inform)row.append(button("agentBack","cancel"));row.append(button("agentConfirmAction","ok","agentPrimary"));d.append(p,row);document.body.append(d);
 d.addEventListener("close",()=>{const approved=d.returnValue==="ok"&&active();if(popup===d)popup=null;d.remove();record("ui","agent_confirm",{ok:approved});resolve(approved)},{once:true});
 try{d.showModal()}catch{popup=null;d.remove();resolve(false)}
 });
 }
 return {ask,cancel,notify:message=>ask(message,{inform:true})};
}
