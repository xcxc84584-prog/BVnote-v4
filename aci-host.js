import {featureDenial} from "./feature-access.js?v=0135";
import {CORE} from "./linkcore.js?v=0135";
import {config as C,executeTask,encodeTaskResult} from "./aci.js?v=0135";
import {loggedFetch} from "./journal.js?v=0135";
import {repositoryStorageIdentity} from "./repositories.js?v=0135";
const labels={
 board:["任務看板","Task board","Tableau des tâches","タスクボード","Panel de tareas","कार्य बोर्ड"],
 join:["啟用協作","Enable collaboration","Activer la collaboration","連携を開始","Activar colaboración","सहयोग शुरू करें"],
 leave:["停止協作","Stop collaboration","Arrêter la collaboration","連携を停止","Detener colaboración","सहयोग रोकें"],
 hint:["選擇現有 MCP 授權。連線期間可讀取此倉庫、修改 MAP、調整 L1–L7 及自動使用 API 額度。","Choose an existing MCP grant. While connected it can read this repository, edit its map, set L1–L7 and use paid API calls automatically.","Cette autorisation MCP permet de lire le dépôt, modifier la carte, régler L1–L7 et lancer des appels API payants.","接続中は MCP が倉庫の閲覧、マップの編集、L1～L7 の設定、有料 API の自動利用を行えます。","MCP podrá leer el repositorio, editar el mapa, ajustar L1–L7 y usar la API de pago automáticamente.","MCP को संग्रह पढ़ने, नक्शा बदलने, L1–L7 चुनने और सशुल्क API चलाने की अनुमति दें।"],
 unavailable:["請先配對目前倉庫、啟用 Agent 並確認 MCP 讀寫與執行授權。","Pair this repository, enable Agent and check MCP read, write and execute access.","Associez le dépôt et vérifiez l’agent et les droits MCP.","倉庫のペアリング、Agent と MCP の権限を確認してください。","Vincula el repositorio y revisa el agente y los permisos MCP.","संग्रह जोड़ें और एजेंट व MCP अनुमतियाँ जाँचें।"],
 running:["執行中","Running","En cours","実行中","En curso","जारी"],
 pending:["待處理","Pending","En attente","待機中","Pendiente","लंबित"],
 done:["完成","Done","Terminé","完了","Hecho","पूर्ण"],
 failed:["失敗","Failed","Échec","失敗","Error","विफल"],
 cancelled:["已取消","Cancelled","Annulé","キャンセル済み","Cancelado","रद्द"],
 recovery:["待查證","Needs verification","À vérifier","要確認","Por verificar","जाँच आवश्यक"],
 waiting:["等待相依任務","Waiting for dependencies","En attente de dépendances","依存タスク待ち","En espera","निर्भरता की प्रतीक्षा"],
 refresh:["重新整理","Refresh","Actualiser","更新","Actualizar","रीफ़्रेश"],
 recoveryNote:["先核對實際資料，再填寫查證結果","Verify actual data, then describe the finding","Vérifiez les données puis indiquez le résultat","実データを確認して結果を記入","Verifica los datos e indica el resultado","वास्तविक डेटा जाँचकर परिणाम लिखें"],
 recoverDone:["確認已完成","Verified completed","Terminé et vérifié","完了確認済み","Finalización verificada","पूर्णता सत्यापित"],
 recoverFailed:["確認失敗","Verified failure","Échec vérifié","失敗確認済み","Fallo verificado","विफलता सत्यापित"],
 recoverRetry:["確認已停止且無副作用，重排","Verified stopped with no side effects; requeue","Arrêt sans effet vérifié ; relancer","停止と副作用なしを確認し再登録","Parada sin efectos verificada; reencolar","रुकना और दुष्प्रभाव न होना सत्यापित; फिर कतार में डालें"],
 recoveryWait:["舊租約尚未到期，暫不能重新指派","Previous lease has not expired; wait before reassignment","Le bail précédent est encore actif","以前のリースがまだ有効です","La concesión anterior sigue activa","पिछला लीज़ अभी सक्रिय है"],
 recoveryError:["查證提交失敗，請重新整理","Verification update failed; refresh","Échec de la vérification ; actualiser","確認結果の送信に失敗しました","Error de verificación; actualiza","सत्यापन विफल; रीफ़्रेश करें"],
 recent:["近期有 MCP 回應","Recent MCP activity","Activité MCP récente","最近の MCP 応答","Actividad reciente de MCP","हाल की MCP गतिविधि"],
 solo:["未偵測到近期 MCP 回應，可自行執行","No recent MCP response; self-execution available","Pas de réponse MCP récente ; exécution autonome","最近の MCP 応答なし・単独実行可能","Sin respuesta MCP reciente; ejecución autónoma","हाल की MCP प्रतिक्रिया नहीं; स्वयं चलाएँ"],
 previous:["上一頁","Previous","Précédent","前へ","Anterior","पिछला"],
 next:["下一頁","Next","Suivant","次へ","Siguiente","अगला"]
};
const word=k=>labels[k][CORE.languages.indexOf(document.documentElement.lang)]||labels[k][1];
const el=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
export function installBoard({context,match,loginCredential,selectedAgentRepo,verifyAgentPath,t,record,host}){
 const trigger=el("button"),dialog=el("dialog"),head=el("div"),title=el("h2"),close=el("button","×"),hint=el("p"),grant=el("select"),toggle=el("button"),list=el("div"),refresh=el("button"),status=el("p"),summary=el("small"),pages=el("div"),prev=el("button"),next=el("button"),pageLabel=el("span");
 trigger.type="button";dialog.className="aciBoard";head.className="dialogHead";head.append(title,close);
 document.getElementById("wsAgentResponseToggle").closest("label").after(trigger);
 pages.className="aciPages";pages.append(prev,pageLabel,next);dialog.append(head,hint,grant,toggle,status,summary,list,pages,refresh);document.body.append(dialog);
 let session=null,items=[],loading=false,listSignature="",recoveryDrafts=new Map(),cursor=0,total=0,boardInfo={};
 const valid=s=>!!s&&s===session&&s.match===match()&&context().user===s.user&&context().localRoot===s.root&&!featureDenial("collaboration",context().accountAccess)&&
  host.enabled()&&selectedAgentRepo(context())?.ids.join("/")===s.match.path;
 function paint(){
  trigger.textContent=title.textContent=word("board");close.setAttribute("aria-label",t("close"));
  toggle.textContent=word(session?"leave":"join");refresh.textContent=word("refresh");hint.textContent=word("hint");
  grant.setAttribute("aria-label",word("board"));grant.hidden=!!session;toggle.disabled=loading||!session&&!grant.value;
  status.textContent=session?session.match.names.join(" / ")+" · L"+host.level():!grant.value?word("unavailable"):"";
  summary.hidden=!session;summary.textContent=word(boardInfo.mcpRecentlySeen?"recent":"solo");
  pages.hidden=!session||total<=C.page;prev.textContent=word("previous");next.textContent=word("next");prev.disabled=cursor===0;next.disabled=cursor+C.page>=total;
  pageLabel.textContent=new Intl.NumberFormat(document.documentElement.lang).format(Math.min(cursor+1,total))+"–"+new Intl.NumberFormat(document.documentElement.lang).format(Math.min(cursor+C.page,total))+" / "+new Intl.NumberFormat(document.documentElement.lang).format(total);
  const signature=JSON.stringify([document.documentElement.lang,items,items.map(task=>task.state==="RECOVERY"&&task.expires>Date.now())]);if(signature===listSignature)return;listSignature=signature;
  list.replaceChildren(...items.map(task=>{
   const line=el("article"),state=el("strong",word(task.state.toLowerCase()));
   line.append(state,el("div",task.prompt||task.name),el("small",task.id));
   if(task.result)line.append(el("p",task.result));
   if(task.state==="RUNNING"){const p=el("progress");p.max=100;if(task.progress!=null)p.value=task.progress;line.append(p)}
   if(["RUNNING","PENDING","WAITING"].includes(task.state)){
    const b=el("button",t("cancel"));b.onclick=()=>void request(session,"task_cancel",{task_id:task.id}).then(update).catch(stop);line.append(b);
   }
   if(task.state==="RECOVERY"){
    const note=el("textarea");note.placeholder=word("recoveryNote");note.setAttribute("aria-label",word("recoveryNote"));note.maxLength=C.maxResult;note.value=recoveryDrafts.get(task.id)||"";
    const actions=el("div");actions.className="aciRecoveryActions";const error=el("small");const canResolve=()=>!task.expires||task.expires<=Date.now();if(!canResolve())error.textContent=word("recoveryWait");const buttons=[["DONE","recoverDone"],["FAILED","recoverFailed"],["PENDING","recoverRetry"]].map(([resolution,label])=>{
     const b=el("button",word(label));b.type="button";b.disabled=!note.value.trim()||!canResolve();b.onclick=async()=>{
      if(!note.value.trim()||!session||!canResolve())return;
      for(const btn of actions.children)btn.disabled=true;
      try{await request(session,"task_reconcile",{task_id:task.id,resolution,result:note.value.trim()});recoveryDrafts.delete(task.id);await update()}
      catch{error.textContent=word("recoveryError");for(const btn of actions.children)btn.disabled=!canResolve()}
     };return b;
    });actions.append(...buttons);note.oninput=()=>{recoveryDrafts.set(task.id,note.value);for(const b of buttons)b.disabled=!note.value.trim()||!canResolve()};line.append(note,error,actions);
   }
   return line;
  }));
 }
 async function post(user,path,body){
  const credential=await loginCredential(user.sub);
  if(!credential?.token||context().user!==user)throw Error("unauthorized");
  const started=performance.now(),chainId=crypto.randomUUID();
  const r=await loggedFetch("aci",CORE.apiOrigin+path,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+credential.token},body:JSON.stringify(body),signal:AbortSignal.timeout(C.timeout),redirect:"error",cache:"no-store"},{chainId});
  const data=await r.json(),ok=r.ok&&!data.error;
  const bytes=new TextEncoder().encode(JSON.stringify(data)).length,ms=performance.now()-started;
  record(ok?"ui":"error","aci.request",{chainId,operation:body.name,ok,status:r.status,durationMs:Math.round(ms),bytesIn:bytes,KBps:ms>0?Math.round(bytes/ms):undefined});
  if(!ok)throw Error("unavailable");return data;
 }
 async function request(s,name,args={},workOnly=false){
  if(!valid(s))throw Error("unpaired");
  const result=await post(s.user,C.path,{client:s.client,grant:s.grant,scope:s.scope,map:s.map,level:host.level(),name,args,...(workOnly?{workOnly:true}:{})});
  if(!valid(s))throw Error("unpaired");
  return result;
 }
 // Execute an operation published by the current model turn without waiting
 // for the idle-only background poller. The authoritative board still issues
 // the lease; the model never obtains the lease for a privileged MAP command.
 async function modelCall(name,args,signal){
  const s=session;if(signal?.aborted)throw Error("cancelled");
  if(name==="task_claim"){
   const result=await request(s,name,args,true);
   if(result.task){
    const ref={task_id:result.task.id,lease_id:result.task.lease};
    if(signal?.aborted){await request(s,"task_release",ref);throw Error("cancelled")}
    s.claims.set(ref.task_id,ref);
    if(!s.modelBeat)s.modelBeat=setInterval(()=>{
     for(const [id,lease] of s.claims)void request(s,"task_heartbeat",lease).catch(()=>{
      s.claims.delete(id);if(!s.claims.size){clearInterval(s.modelBeat);s.modelBeat=null}record("error","aci.lease.lost",{chainId:id,ok:false});
     });
    },C.poll);
   }
   return result;
  }
  if(["task_complete","task_fail","task_uncertain","task_release"].includes(name)){
   const result=await request(s,name,args);
   s.claims.delete(args.task_id);
   if(!s.claims.size){clearInterval(s.modelBeat);s.modelBeat=null}
   return result;
  }
  if(!name.startsWith("map_"))return request(s,name,args);
  const queued=await request(s,name,args);
  if(queued.state==="DONE")return queued;
  if(queued.state!=="PENDING")return queued;
  const {task}=await request(s,"task_claim",{task_id:queued.id});
  if(!task)return request(s,"task_result",{task_id:queued.id});
  const ref={task_id:task.id,lease_id:task.lease},started=performance.now();
  let leaseLost=false;
  const beat=setInterval(()=>request(s,"task_heartbeat",ref).catch(()=>{leaseLost=true}),C.poll);
  try{
   await verifyAgentPath(context(),s.match);await request(s,"task_heartbeat",ref);
   if(!valid(s)||leaseLost||signal?.aborted)throw Error("unpaired");
   const output=await host.mapCommand(task.name,task.args,signal);
   const result=encodeTaskResult(output);
   if(leaseLost||signal?.aborted)throw Error("stale_lease");
   const done=await request(s,"task_complete",{...ref,result});
   record("ui","aci.self.claim",{chainId:task.id,operation:task.name,ok:true,durationMs:Math.round(performance.now()-started)});
   return done;
  }catch{
   // A failed storage/transport operation may have committed; leave the lease
   // for recovery rather than falsely claiming the mutation did not occur.
   record("error","aci.self.claim",{chainId:task.id,operation:task.name,ok:false,durationMs:Math.round(performance.now()-started)});
   return request(s,"task_uncertain",{...ref,result:"operation_indeterminate"}).catch(()=>request(s,"task_result",{task_id:task.id}));
  }finally{clearInterval(beat)}
 }
 async function finishTurn(){
  const s=session;if(!s)return;
  const claims=[...s.claims.values()];s.claims.clear();clearInterval(s.modelBeat);s.modelBeat=null;
  // Do not recycle unfinished model work without checking its side effects.
  await Promise.allSettled(claims.map(ref=>request(s,"task_uncertain",{...ref,result:"turn_ended_without_result"})));
 }
 function stop(){
  const s=session;session=null;items=[];cursor=total=0;boardInfo={};recoveryDrafts.clear();grant.replaceChildren();
  if(s){
   clearTimeout(s.timer);clearInterval(s.beat);clearInterval(s.modelBeat);s.claims.clear();host.abort();
   void post(s.user,C.path,{client:s.client,grant:s.grant,scope:s.scope,name:"disconnect"}).catch(()=>{});
  }
  paint();
 }
 async function poll(s){
  if(s!==session)return;
  try{
   if(!valid(s))throw Error("unpaired");
   const {task}=host.idle()?await request(s,"task_claim"):await request(s,"agent_status");
   if(task){
    const ref={task_id:task.id,lease_id:task.lease};
    const heartbeat=()=>request(s,"task_heartbeat",ref);
    record("ui","aci.claim",{chainId:task.id,operation:task.name,durationMs:Math.max(0,task.updated-task.created)});
    s.beat=setInterval(()=>heartbeat().catch(()=>{if(s===session)stop()}),C.poll);
    let result,op="task_complete";
    try{
     await verifyAgentPath(context(),s.match);await heartbeat();
     if(!valid(s)||!host.idle())throw Error("busy");
     const output=await executeTask(task,host);
     result=encodeTaskResult(output);
    }catch{op="task_uncertain";result="operation_indeterminate"}
    clearInterval(s.beat);await request(s,op,{...ref,result});
    record(op==="task_complete"?"ui":"error","aci.finish",{chainId:task.id,operation:task.name,ok:op==="task_complete"});
   }
   if(dialog.open)await update();
   if(valid(s))s.timer=setTimeout(()=>poll(s),C.poll);else if(s===session)stop();
  }catch{if(s===session)stop()}
 }
 async function update(){
  if(session){const s=session,requested=cursor;const data=await request(s,"task_list",{cursor:requested,limit:C.page});if(s!==session||requested!==cursor)return;items=data.items;total=data.total??items.length;boardInfo=data;if(cursor>=total&&cursor>0){cursor=Math.max(0,Math.floor((total-1)/C.page)*C.page);return update()}}
  else{
   grant.replaceChildren();const c=context(),m=match();
   if(c.user&&c.localRoot&&m&&!featureDenial("collaboration",c.accountAccess)&&host.enabled()&&selectedAgentRepo(c)?.ids.join("/")===m.path){
    const {grants}=await post(c.user,CORE.agentAPI.grantsPath,{scope:"root"});
    if(m!==match()||session)return;
    for(const g of grants)if(["read","write","execute"].every(p=>g.permissions.includes(p)))grant.add(new Option(g.id.slice(0,8)+" · "+new Date(g.created_at).toLocaleString(),g.id));
   }
  }
  paint();
 }
 toggle.onclick=async()=>{
  if(session){stop();return}
  const c=context(),m=match();if(!m||!grant.value||loading)return;
  loading=true;paint();
  try{
   await verifyAgentPath(c,m);
   const key=JSON.stringify([repositoryStorageIdentity(c.localRoot,c.user.sub),m.ids]);
   const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(key));
   const s={claims:new Map(),modelBeat:null,client:crypto.randomUUID(),grant:grant.value,scope:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join(""),root:c.localRoot,user:c.user,match:m,map:c.study};
   session=s;await request(s,"connect");void poll(s);
  }catch{stop()}finally{loading=false;paint()}
 };
 prev.onclick=()=>{cursor=Math.max(0,cursor-C.page);void update().catch(stop)};
 next.onclick=()=>{if(cursor+C.page<total){cursor+=C.page;void update().catch(stop)}};
 refresh.onclick=()=>void update().catch(stop);
 close.onclick=()=>dialog.close();
 trigger.onclick=()=>{paint();dialog.showModal();void update().catch(stop)};
 document.addEventListener("localechange",paint);paint();
 return {stop(){if(dialog.open)dialog.close();stop()},map:()=>!!session?.map,active:()=>valid(session),call:modelCall,finishTurn};
}
