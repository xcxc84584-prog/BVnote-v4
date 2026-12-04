import {CORE} from "./linkcore.js?v=0090";
import {REMOTE_AGENT as C} from "./remote-agent-protocol.js?v=0090";
import {beginInteraction,observeFrame,finishInteraction,readRateKBps} from "./foreground-performance.js?v=0090";
import {perf} from "./performance-monitor.js?v=0090";
const words={
 "zh-TW":["遠端裝置","重新整理","連線此裝置","撤銷","有效分鐘","直到取消","允許此裝置連上遠端服務？不會自動開啟 PowerShell 執行權限。","在線","離線","已撤銷","操作失敗","執行狀態","撤銷此裝置的遠端授權？","處理中","尚無裝置","憑證已到期"],
 en:["Remote devices","Refresh","Connect this device","Revoke","Valid minutes","Until revoked","Allow this device to connect remotely? This does not enable PowerShell execution.","Online","Offline","Revoked","Operation failed","Execution status","Revoke remote access for this device?","Working","No devices","Expired"],
 fr:["Appareils distants","Actualiser","Connecter cet appareil","Révoquer","Minutes de validité","Jusqu'à révocation","Autoriser la connexion distante ? Cela n'active pas PowerShell.","En ligne","Hors ligne","Révoqué","Échec","État d'exécution","Révoquer l'accès distant ?","En cours","Aucun appareil","Expiré"],
 ja:["リモート端末","更新","この端末を接続","取り消す","有効期間（分）","取り消すまで","リモート接続を許可しますか？PowerShell 実行は有効になりません。","オンライン","オフライン","取り消し済み","操作に失敗","実行状態","この端末のリモート権限を取り消しますか？","処理中","端末なし","期限切れ"],
 es:["Dispositivos remotos","Actualizar","Conectar este dispositivo","Revocar","Minutos de validez","Hasta revocar","¿Permitir la conexión remota? No habilita PowerShell.","En línea","Sin conexión","Revocado","Error","Estado de ejecución","¿Revocar el acceso remoto?","Procesando","Sin dispositivos","Caducado"],
 hi:["दूरस्थ डिवाइस","रीफ़्रेश","इस डिवाइस को जोड़ें","रद्द करें","वैध मिनट","रद्द करने तक","दूरस्थ कनेक्शन की अनुमति दें? इससे PowerShell निष्पादन सक्षम नहीं होता।","ऑनलाइन","ऑफ़लाइन","रद्द","कार्रवाई विफल","निष्पादन स्थिति","दूरस्थ पहुँच रद्द करें?","प्रक्रिया जारी","कोई डिवाइस नहीं","समाप्त"]
};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
export function createRemoteAgentPanel({record,context,loginCredential,recoverLogin,confirm,active,paired}){
 const P=CORE.agentAPI.localPS,E=P.events;let rows=[],notice="",busy=false,epoch=0,container=null,duration="60",permanent=false;
 const tr=i=>(words[document.documentElement.lang]||words.en)[i];
 const control=(label,fn)=>{const b=el("button",label);b.type="button";b.disabled=busy;b.onclick=fn;return b};
 async function cloud(path,data,owner,chain){
  let c=await loginCredential?.(owner);if(!c?.token)c=await recoverLogin?.(owner);
  if(!c?.token||context().user?.sub!==owner||!active())throw Error("unauthorized");
  return request(CORE.apiOrigin+path,c.token,data,chain);
 }
 async function request(url,token,data,chain){
  const started=performance.now(),raw=JSON.stringify(data),bytesIn=new TextEncoder().encode(raw).length;let status=0,bytesOut=0,ok=false;
  try{const r=await fetch(url,{method:"POST",cache:"no-store",redirect:"error",credentials:"omit",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:raw,signal:AbortSignal.timeout(C.taskTimeoutMs+P.timeoutMs)});status=r.status;const result=await r.text();bytesOut=new TextEncoder().encode(result).length;if(!r.ok)throw Error("remote_http");ok=true;return JSON.parse(result)}
  finally{const ms=performance.now()-started,rate=readRateKBps(bytesIn+bytesOut,ms);record("http",E.http,{chainId:chain.chainId,operation:"remote",status,ok,durationMs:Math.round(ms),bytesIn,bytesOut,KBps:rate===null?undefined:Math.round(rate)});perf.observe(P.metrics.http,ms);if(rate!==null)perf.observe(P.metrics.rate,rate)}
 }
 const local=(path,p,data,chain)=>request("http://"+P.host+":"+p.port+path,p.token,data,chain);
 async function run(fn){
  if(busy||!active())return;const id=epoch,owner=context().user?.sub,chain=beginInteraction(record,E.step);busy=true;notice="";paint();let ok=false;
  try{await fn(owner,chain,()=>id===epoch&&active()&&context().user?.sub===owner);ok=true}
  catch{if(id===epoch)notice="error";record("error",E.error,{chainId:chain.chainId,ok:false})}
  finally{if(id===epoch){busy=false;paint();observeFrame(record,chain,()=>!!container?.isConnected)}finishInteraction(record,chain,ok?"complete":"error")}
 }
 async function refresh(owner,chain,valid){
  const result=await cloud(C.paths.device,{action:"list"},owner,chain);const next=[];
  for(const row of (result.devices||[]).slice(0,100)){if(!valid())return;const expired=row.expires_at&&Date.parse(row.expires_at)<=Date.now();let online=false;
   if(!row.revoked_at&&!expired){try{const s=await cloud(C.paths.status,{deviceId:row.device_id},owner,chain);online=s.online===true}catch{}}
   next.push({...row,expired,online})}
  if(valid())rows=next;
 }
 async function connect(){
  if(busy||!paired()||!await confirm(tr(6)))return;
  const p=paired(),minutes=permanent?null:Number(duration);
  if(!p||minutes!==null&&(!Number.isInteger(minutes)||minutes<1||minutes>C.maxGrantMinutes)){notice="error";paint();return}
  await run(async(owner,chain,valid)=>{
   const grant=await cloud(C.paths.device,{action:"issue",deviceId:p.deviceId,durationMinutes:minutes,confirm:true},owner,chain);
   try{if(!valid())throw Error("cancelled");await local(C.paths.localConnect,p,{owner,deviceId:p.deviceId,credential:grant.credential,confirm:true},chain)}
   catch(e){if(valid())await cloud(C.paths.device,{action:"revoke",deviceId:p.deviceId},owner,chain);throw e}
   await refresh(owner,chain,valid);
  });
 }
 async function revoke(id){if(busy||!await confirm(tr(12)))return;await run(async(owner,chain,valid)=>{await cloud(C.paths.device,{action:"revoke",deviceId:id},owner,chain);const p=paired();if(p?.deviceId===id)try{await local(C.paths.localDisconnect,p,{},chain)}catch{}await refresh(owner,chain,valid)})}
 function paint(){
  if(!container)return;container.replaceChildren(el("strong",tr(0)),control(tr(1),()=>run(refresh)));
  const p=paired();if(p){const label=el("label",undefined,"permissionField"),input=el("input");input.type="number";input.min=1;input.max=C.maxGrantMinutes;input.value=duration;input.disabled=busy||permanent;input.oninput=()=>{duration=input.value};label.append(el("span",tr(4)),input);const check=el("label"),box=el("input");box.type="checkbox";box.checked=permanent;box.disabled=busy;box.onchange=()=>{permanent=box.checked;paint()};check.append(box,document.createTextNode(tr(5)));container.append(label,check,control(tr(2),connect))}
  if(!rows.length)container.append(el("small",tr(14)));
  for(const row of rows){const item=el("div",undefined,"permissionGroup");item.append(el("small",row.device_id),el("strong",tr(row.revoked_at?9:row.expired?15:row.online?7:8)));if(!row.revoked_at){item.append(control(tr(3),()=>revoke(row.device_id)));if(row.online)item.append(control(tr(11),()=>run(async(owner,chain,valid)=>{const s=await cloud(C.paths.task,{deviceId:row.device_id,operation:"ps_status",arguments:{}},owner,chain);if(valid()){notice=s.value?.executionReady===true?"enabled":"disabled"}})))}container.append(item)}
  if(notice||busy){const text=el("small",busy?tr(13):notice==="error"?tr(10):tr(11)+": "+(notice==="enabled"?"✓":"—"),"permissionRequestState");text.setAttribute("role","status");container.append(text)}
 }
 return {render(){container=el("section",undefined,"permissionGroup");paint();return container},clear(){epoch++;rows=[];busy=false;notice="";container=null}};
}
