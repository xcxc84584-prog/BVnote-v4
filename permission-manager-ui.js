import {CORE} from "./linkcore.js?v=0088";
import {permissionText} from "./permission-language.js?v=0088";
import {emptyPolicy,permissionCode,validatePolicy} from "./agent-permission-policy.js?v=0088";
import {beginInteraction,observeFrame,finishInteraction,readRateKBps} from "./foreground-performance.js?v=0088";
import {perf} from "./performance-monitor.js?v=0088";
const C=CORE.agentAPI.permissionPolicy;
const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
export function initPermissionManager({t,record,context,loginCredential,recoverLogin,invalidateLogin,openLegacy,openAI}){
 const dialog=el("dialog",undefined,"permissionDialog responsiveConfigDialog");dialog.id="permissionManagerDialog";dialog.setAttribute("aria-labelledby","permissionManagerTitle");document.body.append(dialog);
 let page="home",owner=null,scope=null,policy=emptyPolicy(),revision=0,draft=null,index=-1,loaded=false,busy=false,error="",audit=[],epoch=0,controller=null;
 const tr=k=>permissionText(document.documentElement.lang,k);
 function button(label,fn,cls="",disabled=false){const n=el("button",label,cls);n.type="button";n.disabled=disabled;n.onclick=fn;return n}
 function active(id){const c=context();return dialog.open&&id===epoch&&c.user?.sub===owner&&c.scope?.id===scope?.id}
 function close(){epoch++;controller?.abort();controller=null;busy=false;loaded=false;draft=null;policy=emptyPolicy();audit=[];owner=null;scope=null;if(dialog.open)dialog.close()}
 function go(v){page=v;error="";render();if(v==="ps"&&!loaded&&!busy)void request("list");if(v==="audit"&&!busy)void request("audit")}
 function item(icon,title,subtitle,fn){const b=button("",fn,"permissionRow",busy),label=el("span",undefined,"permissionRowLabel");label.append(el("strong",title),el("small",subtitle));b.append(el("span",icon,"permissionGlyph"),label,el("span","›","permissionChevron"));return b}
 function bits(r){const g=el("span",undefined,"permissionBits");for(const [i,bit] of C.bits.entries()){const n=el("span",C.rights[i]);n.dataset.on=String(r.enabled&&!!(r.mask&bit));g.append(n)}return g}
 function field(label,node,cls="permissionField"){const w=el("label",undefined,cls);w.append(el("span",label),node);return w}
 function trackEdit(control){record("ui","permission_editor_change",{operation:control,ok:true})}
 function render(){
 if(!dialog.open)return;const start=performance.now(),chain=beginInteraction(record,"permission_render"),head=el("div",undefined,"dialogHead"),title=el("h2",page==="home"?t("agentMenuGrants"):page==="ps"?"PowerShell":page==="edit"?tr(index<0?"new":"edit"):page==="audit"?tr("audit"):page==="device"?tr("device"):"ChatGPT Plugin MCP");title.id="permissionManagerTitle";
 if(page!=="home"){const b=button("‹",()=>go(page==="edit"?"ps":"home"),"permissionIcon",busy);b.setAttribute("aria-label",tr("back"));head.append(b)}const x=button("×",close,"permissionIcon");x.setAttribute("aria-label",t("close"));head.append(title,x);
 const body=el("div",undefined,"permissionBody"),group=()=>el("div",undefined,"permissionGroup");
 if(page==="home"){
 const g=group();g.append(item("◈","Google Drive",t("agentMenuStorage"),()=>{close();openLegacy()}),item("⌘","ChatGPT API-KEY-MCP",t("agentMenuAI"),()=>{close();openAI()}),item("⇄","ChatGPT Plugin MCP",tr("planned"),()=>go("plugin")),item(">_","PowerShell",tr("draft"),()=>go("ps")));const a=group();a.append(item("▣",tr("device"),tr("offline"),()=>go("device")),item("◷",tr("audit"),"",()=>go("audit")));body.append(el("small",tr("services")),g,el("small",tr("security")),a);
 }else if(page==="plugin"||page==="device"){body.append(el("p",tr(page==="plugin"?"planned":"offline")),el("small",tr("policyOnly")),button("PowerShell",()=>go("ps")))}
 else if(page==="ps"){
 body.append(el("small",tr("scope")+": "+(scope?.name||t("agentRoot"))),el("small",tr("policyOnly")));
 if(loaded){const toggle=button(policy.enabled?tr("enabled"):tr("paused"),()=>{if(window.confirm(tr("confirmSave")))void save({...policy,enabled:!policy.enabled})},"permissionToggle",busy);toggle.setAttribute("aria-pressed",String(policy.enabled));body.append(toggle);
 const bar=el("div",undefined,"permissionBar");bar.append(el("strong",tr("paths")+" · "+policy.rules.length),button("＋ "+tr("new"),()=>{index=-1;draft={path:"",mask:8,mode:"allow",durationMinutes:C.defaultMinutes,enabled:true};go("edit")},"",busy||policy.rules.length>=C.maxRules));body.append(bar);
 const rows=group();for(const [i,r] of policy.rules.entries()){const b=button("",()=>{index=i;draft={...r};go("edit")},"permissionRow",busy),label=el("span",undefined,"permissionRowLabel");label.append(el("strong",r.path),bits(r),el("small",(r.enabled?tr(r.mode):tr("paused"))+" · "+(r.durationMinutes===null?tr("forever"):r.durationMinutes+" "+tr("minutes"))));b.append(el("span","▱","permissionGlyph"),label,el("span","›","permissionChevron"));rows.append(b)}if(!policy.rules.length)rows.append(el("small",tr("empty"),"permissionEmpty"));body.append(rows,el("small",tr("noAccess")))}
 body.append(button(tr("refresh"),()=>request("list"),"",busy));
 }else if(page==="edit"&&draft){
 const p=el("input",undefined,"permissionPathInput");p.id="permissionAbsolutePath";p.value=draft.path;p.maxLength=C.maxPath;p.disabled=busy||index>=0;p.placeholder="D:\\Workspace";p.autocomplete="off";p.spellcheck=false;p.autocapitalize="off";p.oninput=()=>{draft.path=p.value;update()};p.onchange=()=>trackEdit("path");
 const pr=el("div",undefined,"permissionPathRow"),wrap=el("div",undefined,"permissionPathBox"),pathLabel=el("label",tr("absolute"),"permissionSectionLabel");pathLabel.htmlFor=p.id;
 const folder=document.createElementNS("http://www.w3.org/2000/svg","svg");folder.setAttribute("viewBox","0 0 24 24");folder.setAttribute("aria-hidden","true");const shape=document.createElementNS("http://www.w3.org/2000/svg","path");shape.setAttribute("d","M3 7V5h6l3 3h9v12H3Z");folder.append(shape);wrap.append(folder,p);
 const allBtn=button("ALL",()=>{draft.path="ALL";p.value="ALL";trackEdit("all");update()},"permissionAll",busy||index>=0);allBtn.setAttribute("aria-label","ALL");pr.append(wrap,allBtn);body.append(pathLabel,pr);
 const grid=el("div",undefined,"permissionEditBits");for(const [i,bit] of C.bits.entries()){const b=button("",()=>{draft.mask^=bit;b.setAttribute("aria-pressed",String(!!(draft.mask&bit)));trackEdit("rights");update()},"",busy);b.append(el("strong",C.rights[i]),el("small",tr(["read","write","execute","delete"][i])));b.setAttribute("aria-pressed",String(!!(draft.mask&bit)));grid.append(b)}body.append(grid);
 const modes=el("div",undefined,"permissionSegments");for(const m of ["auto","allow"]){const b=button(tr(m),()=>{draft.mode=m;for(const n of modes.children)n.setAttribute("aria-pressed",String(n===b));trackEdit("mode");update()},"",busy);b.setAttribute("aria-pressed",String(draft.mode===m));modes.append(b)}body.append(modes);
 const d=el("input",undefined,"permissionDuration");d.type="number";d.inputMode="numeric";d.min=CORE.agentAPI.minGrantMinutes;d.max=CORE.agentAPI.maxGrantMinutes;d.value=draft.durationMinutes??C.defaultMinutes;d.disabled=busy||draft.durationMinutes===null;d.setAttribute("aria-label",tr("expiry")+" · "+tr("minutes"));d.oninput=()=>{draft.durationMinutes=Number(d.value);update()};d.onchange=()=>trackEdit("duration");
 const f=el("input",undefined,"permissionSwitch");f.type="checkbox";f.setAttribute("role","switch");f.checked=draft.durationMinutes===null;f.disabled=busy;f.onchange=()=>{draft.durationMinutes=f.checked?null:Number(d.value);d.disabled=f.checked;trackEdit("forever");update()};
 const on=el("input",undefined,"permissionSwitch");on.type="checkbox";on.setAttribute("role","switch");on.checked=draft.enabled;on.disabled=busy;on.onchange=()=>{draft.enabled=on.checked;trackEdit("enabled");update()};
 const settings=el("div",undefined,"permissionSettings"),durationRow=el("div",undefined,"permissionSettingRow"),durationControl=el("div",undefined,"permissionDurationControl");durationControl.append(d,el("span",tr("minutes")));durationRow.append(el("span",tr("expiry")),durationControl);settings.append(durationRow,field(tr("forever"),f,"permissionSettingRow"),field(tr("enable"),on,"permissionSettingRow"));body.append(settings);
 const code=el("code",undefined,"permissionCode"),warn=el("small",tr("warning")),saveBtn=button(tr("save"),()=>{if(!window.confirm(tr("confirmSave")))return;void save(nextPolicy())},"permissionPrimary",busy);
 function nextPolicy(){const rules=policy.rules.slice();if(index<0)rules.push(draft);else rules[index]=draft;return {...policy,rules}}
 function update(){allBtn.setAttribute("aria-pressed",String(draft.path==="ALL"));code.textContent=permissionCode({...draft,path:draft.path||"…"});warn.hidden=draft.path!=="ALL"&&!(draft.mask&3);let valid=true;try{validatePolicy(nextPolicy(),policy)}catch{valid=false}saveBtn.disabled=busy||!loaded||!valid}
 update();body.append(el("small",tr("code")),code,warn,saveBtn);if(index>=0)body.append(button(tr("revoke"),()=>{if(!window.confirm(tr("confirmRevoke")))return;const rules=policy.rules.slice();rules[index]={...rules[index],mask:0,enabled:false};void save({...policy,rules})},"permissionDanger",busy||!loaded));
 }else if(page==="audit"){const g=group();for(const r of audit){const n=el("div",undefined,"permissionRow");n.append(el("span",tr("save")),el("small",new Date(r.ts).toLocaleString(document.documentElement.lang)));g.append(n)}if(!audit.length)g.append(el("small",tr("noAudit"),"permissionEmpty"));body.append(g,button(tr("refresh"),()=>request("audit"),"",busy))}
 if(busy)body.append(el("small",tr("loading")));if(error)body.append(el("p",tr(error),"permissionError"));dialog.dataset.view=page;dialog.replaceChildren(head,body);
 const ms=performance.now()-start;perf.observe("agentRenderMs",ms);record("ui","permission_render",{chainId:chain.chainId,durationMs:Math.round(ms),ok:true});observeFrame(record,chain,()=>dialog.open);finishInteraction(record,chain);
 }
 async function request(action,extra={}){
 if(busy||!scope)return;const id=epoch,sub=owner,chain=beginInteraction(record,"permission_"+action),start=performance.now();busy=true;error="";controller=new AbortController();const ctrl=controller,timer=setTimeout(()=>ctrl.abort(),C.timeoutMs);render();let status=null,ok=false,bytesIn=0,bytesOut=0;
 try{let c=await loginCredential(sub);if(!c?.token)c=await recoverLogin(sub);if(!active(id)||!c?.token)throw Error("unauthorized");
 const payload=JSON.stringify({scope:scope.id,action,...extra});bytesIn=new TextEncoder().encode(payload).length;
 const res=await fetch(CORE.apiOrigin+C.path,{method:"POST",cache:"no-store",signal:ctrl.signal,headers:{"Content-Type":"application/json",Authorization:"Bearer "+c.token},body:payload});status=res.status;const raw=await res.text();bytesOut=new TextEncoder().encode(raw).length;if(!active(id))return;const data=JSON.parse(raw);if(!res.ok){if(status===401)invalidateLogin(c.token);throw Error(data.error||"http_error")}
 if(action==="audit")audit=Array.isArray(data.rows)?data.rows:[];else{revision=data.revision;policy=data.policy;loaded=true;if(action==="save")page="ps"}ok=true;
 }catch(e){if(active(id)){error=e.message==="revision_conflict"?"conflict":"error";if(error==="conflict"){loaded=false;page="ps"}record("error","permission_error",{chainId:chain.chainId,status,ok:false})}}
 finally{clearTimeout(timer);if(active(id)){const durationMs=performance.now()-start,KBps=readRateKBps(bytesIn+bytesOut,durationMs);record("http","permission_http",{chainId:chain.chainId,status,ok,durationMs:Math.round(durationMs),bytesIn,bytesOut,KBps:KBps===null?undefined:Math.round(KBps)});perf.observe("agentHttpLatencyMs",durationMs);if(KBps!==null)perf.observe("agentReadKBps",KBps);busy=false;controller=null;render();finishInteraction(record,chain,ok?"complete":"error")}}
 }
 async function save(next){await request("save",{revision,policy:next})}
 function open(view="home"){const c=context();if(!c.user||!c.scope)return;close();owner=c.user.sub;scope={...c.scope};page=view;error="";revision=0;dialog.showModal();render();if(view==="ps")void request("list")}
 dialog.addEventListener("cancel",ev=>{ev.preventDefault();close()});dialog.addEventListener("close",()=>{if(!dialog.open&&owner)close()});document.addEventListener("localechange",()=>{if(dialog.open)render()});
 return {open,close};
}
