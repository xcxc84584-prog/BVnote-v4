import {CORE} from "./linkcore.js?v=0079";
import {createLocalAgentAPI,browserLocalAdapter} from "./local-agent-api.js?v=0079";
import {beginInteraction,finishInteraction,observeFrame} from "./foreground-performance.js?v=0079";
import {loggedFetch} from "./journal.js?v=0079";
const C=CORE.agentAPI.ai;
export function initAiAgentConfig({t,record,context,loginCredential,recoverLogin,trigger}){
 const $=id=>document.getElementById(id),dialog=$("aiAgentConfigDialog"),form=$("aiAgentConfigForm"),choose=$("aiAgentChoose"),setup=$("aiAgentSetup"),key=$("aiAgentKey"),verify=$("aiAgentVerify"),testRead=$("aiAgentReadTest"),status=$("aiAgentStatus"),readStatus=$("aiAgentReadStatus");
 let owner=null,selected=false,verified=false,epoch=0,controller=null,checking=false,reading=false,statusKey="",readKey="";
 key.maxLength=C.keyMax;dialog.style.setProperty("--ai-agent-width",C.dialogWidth+"px");
 function paint(){choose.hidden=selected;setup.hidden=!selected;key.disabled=verify.disabled=checking;testRead.disabled=reading;status.textContent=statusKey?t(statusKey):"";readStatus.textContent=readKey?t(readKey):"";$("aiAgentProfile").textContent=C.label;$("aiAgentModel").textContent=t("aiModel")+": "+C.model;$("aiAgentCli").textContent=C.cli+" --root <path> --owner <owner> mcp"}
 function active(id){return id===epoch&&dialog.open&&owner===context().user?.sub}
 function reset(){epoch++;controller?.abort();controller=null;key.value="";checking=reading=false;readKey=""}
 function open(){const current=context().user?.sub;if(!current||dialog.open)return;if(owner!==current){owner=current;selected=verified=false}statusKey=verified?"aiVerified":"";paint();dialog.showModal();record("ui","ai_agent_config_open")}
 function clear(){reset();owner=null;selected=verified=false;statusKey="";if(dialog.open)dialog.close();paint()}
 $("aiAgentProfile").onclick=()=>{selected=true;record("ui","ai_agent_profile_select",{profile:C.profile});paint();key.focus()};
 $("aiAgentBack").onclick=()=>{reset();selected=false;statusKey=verified?"aiVerified":"";paint()};
 form.onsubmit=async e=>{e.preventDefault();if(!selected||checking||!dialog.open)return;let secret=key.value.trim();key.value="";if(!secret||secret.length>C.keyMax){statusKey="aiVerifyFailed";paint();return}const id=epoch,abort=new AbortController(),chain=beginInteraction(record,"ai_agent_verify");controller=abort;checking=true;verified=false;statusKey="aiVerifying";paint();observeFrame(record,chain,()=>active(id));let ok=false;try{const c=await loginCredential(owner)||await recoverLogin(owner);if(!active(id))return;if(!c?.token){statusKey="aiSignIn";return}const response=await loggedFetch("ai_agent_verify",CORE.apiOrigin+C.verifyPath,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+c.token},body:JSON.stringify({profile:C.profile,key:secret}),signal:abort.signal});if(!active(id))return;ok=response.ok;verified=ok;statusKey=ok?"aiVerified":response.status===401?"aiSignIn":"aiVerifyFailed"}catch{if(active(id))statusKey="aiVerifyFailed"}finally{secret="";finishInteraction(record,chain,ok?"complete":"error");if(active(id)){checking=false;controller=null;paint()}}};
 testRead.onclick=async()=>{if(reading||!dialog.open)return;const root=context().localRoot,id=epoch,who=owner;readKey="";if(!root){readKey="aiNoLocal";paint();return}reading=true;paint();try{if(await root.queryPermission({mode:"read"})!=="granted"){if(await root.requestPermission({mode:"read"})!=="granted"){if(active(id))readKey="aiNoLocal";return}}const api=createLocalAgentAPI({adapter:browserLocalAdapter(root),owner:who,valid:()=>active(id)&&context().localRoot===root,record});await api.call("list_repositories",{path:""});if(active(id))readKey="aiReadOK"}catch{if(active(id))readKey="aiReadFailed"}finally{if(active(id)){reading=false;paint()}}};
 dialog.addEventListener("close",()=>{if(dialog.open)return;reset();statusKey=verified?"aiVerified":"";record("ui","ai_agent_config_close");if(!trigger.hidden&&!trigger.disabled)trigger.focus({preventScroll:true})});
 document.addEventListener("localechange",paint);paint();return {open,clear};
}
