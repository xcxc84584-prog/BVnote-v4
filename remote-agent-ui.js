import {CORE} from "./linkcore.js?v=0157";
import {REMOTE_AGENT as C} from "./remote-agent-protocol.js?v=0157";
import {beginInteraction,observeFrame,finishInteraction,readRateKBps} from "./foreground-performance.js?v=0157";
import {perf} from "./performance-monitor.js?v=0157";
const words={
 "zh-TW":["遠端裝置","重新整理","連線此裝置","撤銷","有效分鐘","直到取消","允許此裝置連上遠端服務？不會自動開啟 PowerShell 執行權限。","在線","離線","已撤銷","操作失敗","執行狀態","撤銷此裝置的遠端授權？","處理中","尚無裝置","憑證已到期"],
 en:["Remote devices","Refresh","Connect this device","Revoke","Valid minutes","Until revoked","Allow this device to connect remotely? This does not enable PowerShell execution.","Online","Offline","Revoked","Operation failed","Execution status","Revoke remote access for this device?","Working","No devices","Expired"],
 fr:["Appareils distants","Actualiser","Connecter cet appareil","Révoquer","Minutes de validité","Jusqu'à révocation","Autoriser la connexion distante ? Cela n'active pas PowerShell.","En ligne","Hors ligne","Révoqué","Échec","État d'exécution","Révoquer l'accès distant ?","En cours","Aucun appareil","Expiré"],
 ja:["リモート端末","更新","この端末を接続","取り消す","有効期間（分）","取り消すまで","リモート接続を許可しますか？PowerShell 実行は有効になりません。","オンライン","オフライン","取り消し済み","操作に失敗","実行状態","この端末のリモート権限を取り消しますか？","処理中","端末なし","期限切れ"],
 es:["Dispositivos remotos","Actualizar","Conectar este dispositivo","Revocar","Minutos de validez","Hasta revocar","¿Permitir la conexión remota? No habilita PowerShell.","En línea","Sin conexión","Revocado","Error","Estado de ejecución","¿Revocar el acceso remoto?","Procesando","Sin dispositivos","Caducado"],
 hi:["दूरस्थ डिवाइस","रीफ़्रेश","इस डिवाइस को जोड़ें","रद्द करें","वैध मिनट","रद्द करने तक","दूरस्थ कनेक्शन की अनुमति दें? इससे PowerShell निष्पादन सक्षम नहीं होता।","ऑनलाइन","ऑफ़लाइन","रद्द","कार्रवाई विफल","निष्पादन स्थिति","दूरस्थ पहुँच रद्द करें?","प्रक्रिया जारी","कोई डिवाइस नहीं","समाप्त"]
};
export const remoteResetWords=Object.freeze({"zh-TW":["重製所有","確定將遠端裝置配置初始化？所有遠端裝置、授權及憑證將被清除，現有遠端連線將中斷。此操作無法復原。","遠端裝置配置已初始化。所有裝置須重新取得遠端授權。","重製失敗，請重新整理以確認目前狀態。","遠端授權已清除，但部分連線關閉或清單更新尚未確認，請重新整理。"],"en":["Reset all","Reset remote device configuration? All remote devices, grants and credentials will be removed and remote connections will end. This cannot be undone.","Remote device configuration reset. All devices need new remote authorization.","Reset failed. Refresh to verify the current state.","Remote grants were removed, but some disconnections or the refreshed list could not be confirmed. Please refresh."],"fr":["Tout réinitialiser","Réinitialiser la configuration distante ? Tous les appareils, autorisations et identifiants distants seront supprimés et les connexions interrompues. Cette action est irréversible.","Configuration distante réinitialisée. Une nouvelle autorisation est nécessaire.","Échec de la réinitialisation. Actualisez pour vérifier l’état actuel.","Autorisations supprimées, mais certaines déconnexions ou la liste actualisée restent à confirmer. Actualisez."],"ja":["すべて初期化","リモート端末設定を初期化しますか？すべての端末、権限、認証情報が削除され、接続が切断されます。この操作は元に戻せません。","リモート端末設定を初期化しました。再認証が必要です。","初期化に失敗しました。更新して現在の状態を確認してください。","権限は削除されましたが、一部の切断または一覧の更新を確認できません。更新してください。"],"es":["Restablecer todo","¿Restablecer la configuración remota? Se eliminarán todos los dispositivos, permisos y credenciales remotos y se cerrarán las conexiones. Esta acción es irreversible.","Configuración remota restablecida. Todos los dispositivos necesitan una nueva autorización.","No se pudo restablecer. Actualiza para comprobar el estado actual.","Se eliminaron los permisos remotos, pero no se confirmaron algunas desconexiones o la lista actualizada. Actualiza."],"hi":["सब रीसेट करें","दूरस्थ डिवाइस सेटिंग रीसेट करें? सभी दूरस्थ डिवाइस, अनुमतियाँ और क्रेडेंशियल हटेंगे और कनेक्शन बंद होंगे। इसे वापस नहीं किया जा सकता।","दूरस्थ डिवाइस सेटिंग रीसेट हो गई। सभी डिवाइस को नई अनुमति चाहिए।","रीसेट विफल। वर्तमान स्थिति जाँचने के लिए रीफ़्रेश करें।","दूरस्थ अनुमतियाँ हटा दी गईं, लेकिन कुछ कनेक्शन बंद होने या सूची अपडेट की पुष्टि नहीं हुई। रीफ़्रेश करें।"]});
const taskWords={
 "zh-TW":["診斷命令","執行","任務狀態","讀取輸出","取消任務","執行已選定的診斷命令？","僅支援本機授權的固定診斷命令。","已啟用","未啟用","日期時間","版本","目前目錄"],
 en:["Diagnostic command","Run","Task status","Read output","Cancel task","Run the selected diagnostic command?","Only fixed, locally authorized diagnostic commands are supported.","Enabled","Disabled","Date/time","Version","Current directory"],
 fr:["Commande de diagnostic","Exécuter","État de la tâche","Lire la sortie","Annuler","Exécuter le diagnostic sélectionné ?","Seules les commandes de diagnostic fixes autorisées localement sont prises en charge.","Activé","Désactivé","Date/heure","Version","Dossier actuel"],
 ja:["診断コマンド","実行","タスク状態","出力を読む","タスク取消","選択した診断コマンドを実行しますか？","ローカルで許可された固定診断コマンドのみ対応します。","有効","無効","日時","バージョン","現在のディレクトリ"],
 es:["Comando de diagnóstico","Ejecutar","Estado de tarea","Leer salida","Cancelar tarea","¿Ejecutar el diagnóstico seleccionado?","Solo se admiten comandos fijos autorizados localmente.","Activado","Desactivado","Fecha/hora","Versión","Directorio actual"],
 hi:["निदान कमांड","चलाएँ","कार्य स्थिति","आउटपुट पढ़ें","कार्य रद्द करें","चुना गया निदान कमांड चलाएँ?","केवल स्थानीय रूप से अधिकृत निश्चित निदान कमांड समर्थित हैं।","सक्षम","अक्षम","दिनांक/समय","संस्करण","वर्तमान निर्देशिका"]
};
const layoutWords={"zh-TW":["遠端連線授權","授權有效期","裝置詳情","已配對裝置","重新連線","狀態未知","自訂時間","正在等待裝置上線"],en:["Remote authorization","Authorization expiry","Device details","Paired device","Reconnect","Unknown status","Custom time","Waiting for device"],fr:["Autorisation distante","Expiration","Détails","Appareil associé","Reconnecter","État inconnu","Durée personnalisée","En attente de l’appareil"],ja:["リモート認証","有効期限","端末詳細","ペアリング済み端末","再接続","状態不明","期間を指定","端末を待機中"],es:["Autorización remota","Caducidad","Detalles","Dispositivo vinculado","Reconectar","Estado desconocido","Tiempo personalizado","Esperando dispositivo"],hi:["दूरस्थ अनुमति","समाप्ति","डिवाइस विवरण","जुड़ा डिवाइस","फिर जोड़ें","अज्ञात स्थिति","कस्टम समय","डिवाइस की प्रतीक्षा"]};
const authHints={"zh-TW":"請在電腦停止 Local Agent，再以 --enable-ps-diagnostics 參數啟動，重新連線後才可執行固定診斷。",en:"Stop the Local Agent, restart with --enable-ps-diagnostics, then reconnect to authorize fixed diagnostics.",fr:"Arrêtez l’agent local, redémarrez avec --enable-ps-diagnostics, puis reconnectez-vous.",ja:"Local Agent を停止し、--enable-ps-diagnostics で再起動して再接続してください。",es:"Detén el agente local, reinicia con --enable-ps-diagnostics y vuelve a conectar.",hi:"स्थानीय एजेंट रोकें, --enable-ps-diagnostics के साथ पुनः शुरू करें और फिर जोड़ें।"};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
export function createRemoteAgentPanel({record,context,loginCredential,recoverLogin,confirm,notify,active,paired}){
 const P=CORE.agentAPI.localPS,E=P.events,A=C.deviceActions;let rows=[],notice="",busy=false,epoch=0,container=null,duration=String(C.defaultGrantMinutes),permanent=false,taskState=new Map(),commandState=new Map(),expanded=new Set(),refreshTimer=null;
 const tr=i=>(words[document.documentElement.lang]||words.en)[i];
 const rw=i=>(remoteResetWords[document.documentElement.lang]||remoteResetWords.en)[i];
 const lw=i=>(layoutWords[document.documentElement.lang]||layoutWords.en)[i];
 const tw=i=>(taskWords[document.documentElement.lang]||taskWords.en)[i];
 const control=(label,fn)=>{const b=el("button",label);b.type="button";b.disabled=busy;b.onclick=fn;return b};
 async function cloud(path,data,owner,chain){
  let c=await loginCredential?.(owner);if(!c?.token)c=await recoverLogin?.(owner);
  if(!c?.token||context().user?.sub!==owner||!active())throw Error("unauthorized");
  return request(CORE.apiOrigin+path,c.token,data,chain);
 }
 async function request(url,token,data,chain){
  const started=performance.now(),raw=JSON.stringify(data),bytesIn=new TextEncoder().encode(raw).length;let status=0,bytesOut=0,ok=false;
  try{const r=await fetch(url,{method:"POST",cache:"no-store",redirect:"error",credentials:"omit",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:raw,...(url.startsWith("http://"+P.host+":")?{mode:"cors",targetAddressSpace:"loopback"}:{}),signal:AbortSignal.timeout(C.taskTimeoutMs+P.timeoutMs)});status=r.status;const result=await r.text();bytesOut=new TextEncoder().encode(result).length;let parsed;try{parsed=JSON.parse(result)}catch{throw Error("invalid_response")}if(!r.ok||parsed.ok===false)throw Error(parsed.value?.error||parsed.error||"remote_http");ok=true;return parsed}
  finally{const ms=performance.now()-started,rate=readRateKBps(bytesIn+bytesOut,ms);record("http",E.http,{chainId:chain.chainId,operation:chain.event===E.remoteReset?E.remoteReset:"remote",status,ok,durationMs:Math.round(ms),bytesIn,bytesOut,KBps:rate===null?undefined:Math.round(rate)});perf.observe(P.metrics.http,ms);if(rate!==null)perf.observe(P.metrics.rate,rate)}
 }
 const local=(path,p,data,chain)=>request("http://"+P.host+":"+p.port+path,p.token,data,chain);
 async function run(fn,event=E.step){
  if(busy||!active())return;const id=epoch,owner=context().user?.sub,chain=beginInteraction(record,event);busy=true;notice="";paint();let ok=false,cancelled=false;
  try{const result=await fn(owner,chain,()=>id===epoch&&active()&&context().user?.sub===owner);cancelled=result===false;ok=!cancelled;return result}
  catch(e){if(id===epoch&&event!==E.remoteReset)notice="error:"+(/^[a-z0-9_]+$/.test(e?.message||"")?e.message:"remote_http");record("error",E.error,{chainId:chain.chainId,ok:false})}
  finally{if(id===epoch){busy=false;paint();observeFrame(record,chain,()=>!!container?.isConnected)}finishInteraction(record,chain,cancelled?"abort":ok?"complete":"error")}
 }
 async function refresh(owner,chain,valid){
  const result=await cloud(C.paths.device,{action:A.list},owner,chain);const next=[];
  const devices=(result.devices||[]).slice(0,100);
  for(let i=0;i<devices.length;i+=C.statusBatch){if(!valid())return;
   const batch=await Promise.all(devices.slice(i,i+C.statusBatch).map(async row=>{const expired=row.expires_at&&Date.parse(row.expires_at)<=Date.now();let online=false,unknown=false;if(!row.revoked_at&&!expired){try{const status=await cloud(C.paths.status,{deviceId:row.device_id},owner,chain);online=status.online===true}catch{unknown=true}}return {...row,expired,online,unknown}}));next.push(...batch)
  }
  if(valid()){
   rows=next;
   // Recover the latest task by authenticated actor rather than browser memory.
   for(const row of rows.filter(r=>r.online&&!r.expired&&!r.revoked_at&&expanded.has(r.device_id))){
    try{const response=await cloud(C.paths.task,{deviceId:row.device_id,operation:"ps_history",arguments:{limit:1}},owner,chain);
     const t=response.value?.tasks?.[0];if(valid()&&t){const previous=taskState.get(row.device_id);taskState.set(row.device_id,{...t,output:previous?.id===t.id?previous.output:""})}
    }catch{}
   }
  }
 }
 async function connect(){
  if(busy||!paired()||!await confirm(tr(6)))return;
  const p=paired(),minutes=permanent?null:Number(duration);
  if(!p||minutes!==null&&(!Number.isInteger(minutes)||minutes<1||minutes>C.maxGrantMinutes)){notice="error:invalid_duration";paint();return}
  await run(async(owner,chain,valid)=>{
   const grant=await cloud(C.paths.device,{action:A.issue,deviceId:p.deviceId,durationMinutes:minutes,confirm:true},owner,chain);
   try{if(!valid())throw Error("cancelled");await local(C.paths.localConnect,p,{owner,deviceId:p.deviceId,credential:grant.credential,confirm:true},chain)}
   catch(e){if(valid())await cloud(C.paths.device,{action:A.revoke,deviceId:p.deviceId},owner,chain);throw e}
   await refresh(owner,chain,valid);
  });
 }
 async function revoke(id){if(busy||!await confirm(tr(12)))return;await run(async(owner,chain,valid)=>{await cloud(C.paths.device,{action:A.revoke,deviceId:id},owner,chain);const p=paired();if(p?.deviceId===id)try{await local(C.paths.localDisconnect,p,{},chain)}catch{}await refresh(owner,chain,valid)})}
 async function reset(){
  if(busy||!active())return;
  const id=epoch,owner=context().user?.sub;
  let result="failed",cancelled=false;
  await run(async(owner,chain,valid)=>{
   if(!await confirm(rw(1))||!valid()){
    cancelled=true;record("ui",E.remoteResetCancel,{chainId:chain.chainId,ok:true});return false;
   }
   record("ui",E.remoteResetConfirm,{chainId:chain.chainId,ok:true});
   const response=await cloud(C.paths.device,{action:A.reset,confirm:true},owner,chain);
   if(response.ok!==true||!Number.isSafeInteger(response.removed)||response.removed<0)throw Error("invalid_response");
   result=response.invalidationPending>0?"partial":"success";
   if(valid()){
    rows=[];taskState.clear();commandState.clear();expanded.clear();duration=String(C.defaultGrantMinutes);permanent=false;notice="";
    try{await refresh(owner,chain,valid)}catch{result="partial"}
   }
   record("ui",E.remoteResetResult,{chainId:chain.chainId,ok:true,removed:response.removed,outcome:result});
  },E.remoteReset);
  if(!cancelled&&id===epoch&&active()&&context().user?.sub===owner)await notify(rw(result==="success"?2:result==="partial"?4:3));
 }
 async function task(row,operation,args={},requireConfirm=false){
  if(busy||requireConfirm&&!await confirm(tw(5)))return;
  await run(async(owner,chain,valid)=>{
   const requestId=operation==="ps_execute"?crypto.randomUUID():null;
   if(requestId)taskState.set(row.device_id,{id:requestId,state:"unknown",output:""});
   const response=await cloud(C.paths.task,{deviceId:row.device_id,operation,arguments:args,...(requestId?{requestId}:{}),...(requireConfirm?{confirm:true}:{})},owner,chain);
   if(!valid())return;
   const v=response.value||{};
   if(operation==="ps_status"){notice=v.executionReady===true?"enabled":"disabled";taskState.set(row.device_id,{...taskState.get(row.device_id),executionReady:v.executionReady===true});return}
   const prev=taskState.get(row.device_id)||{};
   let output=prev.output||"";
   if(operation==="ps_execute")output="";
   if(operation==="ps_task_output"&&typeof v.contentBase64==="string"){const bytes=Uint8Array.from(atob(v.contentBase64),c=>c.charCodeAt(0));output=new TextDecoder().decode(bytes)}
   taskState.set(row.device_id,{...prev,id:v.id||prev.id,state:v.state||prev.state,exitCode:v.exitCode??prev.exitCode,error:v.error??prev.error,output});
  });
 }
 function renderTasks(item,row){
  const commands=Object.keys(CORE.agentAPI.powershellExecution.commands);
  const label=el("label",undefined,"permissionField"),select=el("select",undefined,"remoteAgentInput");select.disabled=busy;for(const [i,k] of commands.entries()){const opt=el("option",tw(9+i));opt.value=k;select.append(opt)}select.value=commandState.get(row.device_id)||commands[0];select.onchange=()=>commandState.set(row.device_id,select.value);label.append(el("span",tw(0)),select);
  const actions=el("div",undefined,"remoteAgentRow remoteAgentTaskActions");actions.append(label,control(tw(1),()=>task(row,"ps_execute",{command:select.value},true)));item.append(el("small",tw(6)),actions);
  const current=taskState.get(row.device_id);if(current?.executionReady===false||notice==="error:execution_not_authorized")item.append(el("small",authHints[document.documentElement.lang]||authHints.en));if(!current?.id)return;
  const actions2=el("div",undefined,"remoteAgentRow remoteAgentTaskActions");actions2.append(control(tw(2),()=>task(row,"ps_task_status",{id:current.id})),control(tw(3),()=>task(row,"ps_task_output",{id:current.id,offset:0})),control(tw(4),()=>task(row,"ps_cancel",{id:current.id})));item.append(el("small",tw(2)+": "+String(current.state||"")+(current.exitCode==null?"":" · Exit "+current.exitCode)+(current.error?" · "+current.error:"")),actions2);
  if(current.output)item.append(el("pre",current.output,"permissionCode"));
 }
 function paint(){
  if(!container)return;
  container.replaceChildren();
  const head=el("div",undefined,"remoteAgentRow"),refreshButton=control("↻",()=>run(refresh));
  refreshButton.title=tr(1);refreshButton.setAttribute("aria-label",tr(1));
  const titleGroup=el("div",undefined,"remoteAgentTitleGroup"),resetButton=control(rw(0),reset);resetButton.className="remoteAgentReset";titleGroup.append(el("strong",tr(0)),resetButton);
  head.append(titleGroup,el("small",rows.filter(r=>r.online&&!r.revoked_at&&!r.expired).length+" / "+rows.length),refreshButton);container.append(head);
  const table=el("table",undefined,"remoteAgentTable"),thead=el("thead"),header=el("tr"),tbody=el("tbody");
  const headings={"zh-TW":["裝置 ID","狀態","有效期","操作"],en:["Device ID","Status","Expiry","Actions"],fr:["ID appareil","État","Expiration","Actions"],ja:["端末 ID","状態","期限","操作"],es:["ID dispositivo","Estado","Caducidad","Acciones"],hi:["डिवाइस ID","स्थिति","समाप्ति","कार्रवाई"]};
  for(const label of headings[document.documentElement.lang]||headings.en){const th=el("th",label);th.scope="col";header.append(th)}thead.append(header);table.append(thead,tbody);
  const cell=(row,...nodes)=>{const td=el("td");td.append(...nodes);row.append(td);return td};
  if(!rows.length){const line=el("tr");cell(line,el("small",tr(14))).colSpan=4;tbody.append(line)}
  for(const row of rows){
   const id=String(row.device_id),line=el("tr"),short=el("small",id.length>18?id.slice(0,8)+"…"+id.slice(-5):id);short.title=id;
   const state=el("strong",row.unknown?lw(5):tr(row.revoked_at?9:row.expired?15:row.online?7:8),"remoteAgentState");state.dataset.online=String(row.online&&!row.revoked_at&&!row.expired);
   cell(line,short);cell(line,state);cell(line,el("small",row.expires_at?new Date(row.expires_at).toLocaleString(document.documentElement.lang):tr(5)));
   const detailsRow=el("tr",undefined,"remoteAgentDetailRow"),details=el("div",undefined,"remoteAgentDetailContent");detailsRow.hidden=!expanded.has(id);
   const toggle=control(lw(2),()=>{if(expanded.has(id))expanded.delete(id);else{expanded.add(id);void run(refresh)}detailsRow.hidden=!expanded.has(id);toggle.setAttribute("aria-expanded",String(expanded.has(id)))});toggle.setAttribute("aria-expanded",String(expanded.has(id)));
   const actions=el("div",undefined,"remoteAgentTableActions");actions.append(toggle);if(!row.revoked_at)actions.append(control(tr(3),()=>revoke(row.device_id)));cell(line,actions);
   details.append(el("small",id));if(!row.online&&!row.expired&&!row.revoked_at)details.append(el("small",lw(7)));if(!row.revoked_at&&row.online&&!row.expired){details.append(control(tr(11),()=>task(row,"ps_status")));renderTasks(details,row)}
   cell(detailsRow,details).colSpan=4;tbody.append(line,detailsRow);
  }
  container.append(table);
  const p=paired();if(p){
   const grant=el("table",undefined,"remoteAgentTable remoteAgentGrantTable"),body=el("tbody"),line=el("tr"),mode=el("select",undefined,"remoteAgentInput");
   for(const [value,label] of [["timed",lw(6)],["forever",tr(5)]]){const opt=el("option",label);opt.value=value;mode.append(opt)}mode.value=permanent?"forever":"timed";mode.disabled=busy;mode.setAttribute("aria-label",lw(1));mode.onchange=()=>{permanent=mode.value==="forever";paint()};
   const current=rows.find(r=>r.device_id===p.deviceId&&!r.revoked_at&&!r.expired);const connectButton=control(current&&!current.online?lw(4):tr(2),connect);connectButton.disabled=busy||current?.online===true;
   container.append(el("strong",lw(0)));cell(line,el("small",lw(1)));cell(line,mode);cell(line,connectButton);body.append(line);
   if(!permanent){const durationRow=el("tr"),input=el("input",undefined,"remoteAgentInput");input.type="number";input.min=1;input.max=C.maxGrantMinutes;input.value=duration;input.disabled=busy;input.setAttribute("aria-label",tr(4));input.oninput=()=>{duration=input.value};cell(durationRow,el("small",tr(4)));cell(durationRow,input).colSpan=2;body.append(durationRow)}
   grant.append(body);container.append(grant);
  }
  if(notice||busy){const status=el("small",busy?tr(13):notice.startsWith("error")?tr(10)+(notice.includes(":")?" · "+notice.split(":")[1]:""):tr(11)+": "+(notice==="enabled"?tw(7):tw(8)),"permissionRequestState");status.setAttribute("role","status");container.append(status)}
 }
 function poll(){clearTimeout(refreshTimer);refreshTimer=null;if(!container?.isConnected||!active())return;if(!busy&&document.visibilityState==="visible")void run(refresh);refreshTimer=setTimeout(poll,expanded.size?C.recoveryHeartbeatMs:CORE.storage.backup.pollMs)}
 return {render(){container=el("section",undefined,"remoteAgentPanel");paint();clearTimeout(refreshTimer);refreshTimer=setTimeout(poll,0);return container},clear(){clearTimeout(refreshTimer);refreshTimer=null;epoch++;rows=[];taskState.clear();commandState.clear();expanded.clear();busy=false;notice="";container=null}};
}
