import {featureDenial} from "./feature-access.js?v=0156";
import {CORE} from "./linkcore.js?v=0156";
import {config as C,executeTask,encodeTaskResult,isMap} from "./aci.js?v=0156";
import {loggedFetch} from "./journal.js?v=0156";
import {repositoryStorageIdentity} from "./repositories.js?v=0156";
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
 mapJoin:["連接 MAP","Connect MAP","Connecter MAP","MAP に接続","Conectar MAP","MAP जोड़ें"],
 mapLeave:["中斷 MAP 連線","Disconnect MAP","Déconnecter MAP","MAP 接続解除","Desconectar MAP","MAP डिस्कनेक्ट करें"],
 mapOnline:["MAP 已連接","MAP connected","MAP connecté","MAP 接続済み","MAP conectado","MAP जुड़ा है"],
 mapChoose:["請選擇當前 MCP 授權","Select the current MCP grant","Sélectionnez l’autorisation MCP","現在の MCP 認可を選択","Selecciona la autorización MCP","वर्तमान MCP अनुमति चुनें"],
 mapHint:["MAP 連線不會啟用付費 Agent。付費協作須另外啟用。","MAP connection does not enable paid Agent calls. Enable collaboration separately.","La connexion MAP n’active pas les appels payants. Activez la collaboration séparément.","MAP 接続では有料 Agent を有効にしません。協力は別途有効にしてください。","La conexión MAP no activa llamadas de pago. Activa la colaboración por separado.","MAP कनेक्शन सशुल्क Agent चालू नहीं करता। सहयोग अलग से चालू करें।"],
 mapUnavailable:["請配對當前 MAP 並確認 MCP 讀取與執行授權。","Pair the current MAP and verify MCP read and execute permissions.","Associez la carte et vérifiez les droits MCP de lecture et d’exécution.","現在の MAP をペアリングし、MCP の読み取り・実行権限を確認してください。","Vincula el MAP y verifica los permisos MCP de lectura y ejecución.","MAP जोड़ें और MCP पढ़ने व निष्पादन की अनुमति जाँचें।"],
 pairError:["連線失敗","Connection failed","Échec de connexion","接続失敗","Error de conexión","कनेक्शन विफल"],
 next:["下一頁","Next","Suivant","次へ","Siguiente","अगला"]
};
const word=k=>labels[k][CORE.languages.indexOf(document.documentElement.lang)]||labels[k][1];
const el=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
export function installBoard({context,match,loginCredential,selectedAgentRepo,verifyAgentPath,t,record,host,localInstance=null}){
 const trigger=el("button"),dialog=el("dialog"),head=el("div"),title=el("h2"),close=el("button","×"),hint=el("p"),grant=el("select"),toggle=el("button"),list=el("div"),refresh=el("button"),status=el("p"),summary=el("small"),pages=el("div"),prev=el("button"),next=el("button"),pageLabel=el("span");
 trigger.type="button";trigger.id="wsAgentTaskBoard";dialog.className="aciBoard";head.className="dialogHead";head.append(title,close);
 const rematch=document.getElementById("wsAgentRematch"),actions=el("div");actions.className="wsAgentMatchActions";rematch.before(actions);actions.append(trigger,rematch);actions.parentElement.classList.add("wsAgentMatchRow");
 pages.className="aciPages";pages.append(prev,pageLabel,next);dialog.append(head,hint,grant,toggle,status,summary,list,pages,refresh);document.body.append(dialog);
 let session=null,items=[],loading=false,listSignature="",recoveryDrafts=new Map(),cursor=0,total=0,boardInfo={},lastError="",epoch=0,closing=Promise.resolve(),autoTimer=null,suppressed=null,autoChecking=false;
 const preferred=new Map(),mapJoin=el("button");mapJoin.type="button";toggle.before(mapJoin);
 const matched=(c,m)=>!!c.user&&!!c.localRoot&&!!m&&!featureDenial("collaboration",c.accountAccess)&&selectedAgentRepo(c)?.ids.join("/")===m.path;
 const mapReady=(c,m)=>matched(c,m)&&c.study&&host.mapAvailable();
 const identity=(c,m)=>JSON.stringify([repositoryStorageIdentity(c.localRoot,c.user.sub),m.ids]);
 const preferenceKey="cluster-note.aci.binding.v1";
 function storedPreference(c,m){const instance=localInstance?.();if(!instance||!m||!c.user||!c.localRoot)return null;try{const all=JSON.parse(localStorage.getItem(preferenceKey)||"{}");const entry=all[identity(c,m)];if(entry?.instance!==instance)return null;return entry}catch{return null}}
 function remember(c,m,id,mapOnly){const instance=localInstance?.();if(!instance)return;try{const all=JSON.parse(localStorage.getItem(preferenceKey)||"{}");const next=Object.fromEntries(Object.entries(all).filter(([,v])=>v?.instance===instance));next[identity(c,m)]={instance,id,mapOnly};localStorage.setItem(preferenceKey,JSON.stringify(next))}catch{}}
 function forget(c,m){if(!m||!c.user||!c.localRoot)return;try{const all=JSON.parse(localStorage.getItem(preferenceKey)||"{}");delete all[identity(c,m)];localStorage.setItem(preferenceKey,JSON.stringify(all))}catch{}}
 function revoked(){preferred.clear();suppressed=match();try{localStorage.removeItem(preferenceKey)}catch{}stop()}
 const valid=s=>!!s&&s===session&&s.match===match()&&context().user===s.user&&context().localRoot===s.root&&!featureDenial("collaboration",context().accountAccess)&&
  (s.mapOnly?host.mapAvailable():host.enabled())&&selectedAgentRepo(context())?.ids.join("/")===s.match.path;
 function paint(){
  trigger.textContent=title.textContent=word("board");close.setAttribute("aria-label",t("close"));
  toggle.textContent=word(session&&!session.mapOnly?"leave":"join");refresh.textContent=word("refresh");hint.textContent=(context().study?word("mapHint")+" ":"")+word("hint");
  mapJoin.textContent=word(session?.mapOnly?"mapLeave":"mapJoin");mapJoin.hidden=!!session&&!session.mapOnly||!mapReady(context(),match());mapJoin.disabled=loading||!session&&!grant.value;
  grant.setAttribute("aria-label",word("board"));grant.hidden=!!session;toggle.disabled=loading||session?.mapOnly&&!host.enabled()||!session&&(!grant.value||!host.enabled());
  status.textContent=lastError?word("pairError")+" · "+lastError:session?session.match.names.join(" / ")+" · "+(session.mapOnly?word("mapOnline"):"L"+host.level()):grant.options.length>1&&!grant.value?word("mapChoose"):!grant.value?word(context().study?"mapUnavailable":"unavailable"):"";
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
 async function post(user,path,body,method="POST"){
  const credential=await loginCredential(user.sub);
  if(!credential?.token||context().user!==user)throw Error("unauthorized");
  const started=performance.now(),chainId=crypto.randomUUID();
  const r=await loggedFetch("aci",CORE.apiOrigin+path,{method,headers:{"Content-Type":"application/json",Authorization:"Bearer "+credential.token},...(method==="POST"?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(C.timeout),redirect:"error",cache:"no-store"},{chainId});
  const data=await r.json(),ok=r.ok&&!data.error;
  const bytes=new TextEncoder().encode(JSON.stringify(data)).length,ms=performance.now()-started;
  record(ok?"ui":"error","aci.request",{chainId,operation:body.name,ok,status:r.status,durationMs:Math.round(ms),bytesIn:bytes,KBps:ms>0?Math.round(bytes/ms):undefined});
  if(!ok)throw Error(typeof data.error==="string"?data.error:"unavailable");return data;
 }
 async function request(s,name,args={},workOnly=false){
  if(!valid(s))throw Error("unpaired");
  const result=await post(s.user,C.path,{client:s.client,grant:s.grant,scope:s.scope,map:s.map,mapOnly:s.mapOnly,level:host.level(),name,args,...(workOnly?{workOnly:true}:{})});
  if(!valid(s))throw Error("unpaired");
  return result;
 }
 const permanent=e=>["grant_revoked","forbidden","host_busy","unauthorized","stale_lease"].includes(e?.message);
 const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 async function recover(s){
  if(!valid(s))throw Error("unpaired");
  if(!s.recovering){s.recovering=request(s,"connect").finally(()=>{s.recovering=null})}
  return s.recovering;
 }
 // Retry only transport/lease acknowledgements, never the underlying mutation.
 async function acknowledge(s,name,args){
  for(let n=0;;n++){
   try{return await request(s,name,args)}
   catch(e){
    if(!valid(s))throw e;
    if(e.message==="stale_lease"&&name!=="task_heartbeat"){
     const known=await request(s,"task_result",{task_id:args.task_id});
     const expected={task_complete:"DONE",task_fail:"FAILED",task_uncertain:"RECOVERY"}[name];
     if(expected&&known.state===expected&&known.owner===s.client&&known.result===args.result)return known;
     throw e;
    }
    if(permanent(e)||n>=2)throw e;
    await delay(C.retry*2**n);
    if(e.message==="unpaired"||e.message==="host_offline")await recover(s);
   }
  }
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
  s.executingMap=true;const beat=setInterval(()=>acknowledge(s,"task_heartbeat",ref).catch(e=>{if(permanent(e))leaseLost=true}),C.heartbeat);
  try{
   await verifyAgentPath(context(),s.match);await request(s,"task_heartbeat",ref);
   if(!valid(s)||leaseLost||signal?.aborted)throw Error("unpaired");
   const output=await host.mapCommand(task.name,task.args,signal);
   const result=encodeTaskResult(output);
   if(leaseLost||signal?.aborted)throw Error("stale_lease");
   const done=await acknowledge(s,"task_complete",{...ref,result});
   record("ui","aci.self.claim",{chainId:task.id,operation:task.name,ok:true,durationMs:Math.round(performance.now()-started)});
   return done;
  }catch{
   // A failed storage/transport operation may have committed; leave the lease
   // for recovery rather than falsely claiming the mutation did not occur.
   record("error","aci.self.claim",{chainId:task.id,operation:task.name,ok:false,durationMs:Math.round(performance.now()-started)});
   return request(s,"task_uncertain",{...ref,result:"operation_indeterminate"}).catch(()=>request(s,"task_result",{task_id:task.id}));
  }finally{clearInterval(beat);s.executingMap=false}
 }
 async function finishTurn(){
  const s=session;if(!s)return;
  const claims=[...s.claims.values()];s.claims.clear();clearInterval(s.modelBeat);s.modelBeat=null;
  // Do not recycle unfinished model work without checking its side effects.
  await Promise.allSettled(claims.map(ref=>request(s,"task_uncertain",{...ref,result:"turn_ended_without_result"})));
 }
 function stop(){
  epoch++;clearTimeout(autoTimer);autoTimer=null;
  const s=session;session=null;items=[];cursor=total=0;boardInfo={};recoveryDrafts.clear();grant.replaceChildren();
  if(s){
   clearTimeout(s.timer);clearInterval(s.beat);clearInterval(s.modelBeat);s.claims.clear();host.abort();
   closing=closing.then(()=>s.connecting?.catch(()=>{})).then(()=>post(s.user,C.path,{client:s.client,grant:s.grant,scope:s.scope,map:s.map,mapOnly:s.mapOnly,name:"disconnect"})).catch(()=>{});
  }
  paint();
 }
 async function poll(s){
  if(s!==session||s.polling)return;
  s.polling=true;let next=C.poll;
  try{
   if(!valid(s))throw Error("unpaired");
   const {task,revision}=host.idle()?await request(s,"task_claim"):await request(s,"agent_status");
   if(task){
    const ref={task_id:task.id,lease_id:task.lease};
    let leaseLost=false,beating=false;
    const heartbeat=async()=>{
     if(beating||leaseLost||!valid(s))return;
     beating=true;try{await acknowledge(s,"task_heartbeat",ref)}
     catch(e){if(permanent(e)||!valid(s))leaseLost=true;record("error","aci.heartbeat.fail",{chainId:task.id,code:e.message,ok:false})}
     finally{beating=false}
    };
    s.executingMap=isMap(task.name);
    record("ui","aci.claim",{chainId:task.id,operation:task.name,durationMs:Math.max(0,task.updated-task.created)});
    s.beat=setInterval(()=>void heartbeat(),C.heartbeat);
    let result,op="task_complete",started=false;
    try{
     await verifyAgentPath(context(),s.match);
     if(!valid(s)||leaseLost)throw Error("stale_lease");
     if(!host.idle()){
      if(s.executingMap){await acknowledge(s,"task_release",ref);next=C.activePoll;return}
      throw Error("busy");
     }
     started=true;
     const began=performance.now(),output=await executeTask(task,host);
     result=encodeTaskResult(output);
     record("ui","aci.execute",{chainId:task.id,operation:task.name,ok:true,durationMs:Math.round(performance.now()-began)});
    }catch(e){
     op="task_uncertain";result="operation_indeterminate";
     record("error","aci.execute.fail",{chainId:task.id,operation:task.name,code:e.message,started,ok:false});
    }
    if(leaseLost)throw Error("stale_lease");
    await acknowledge(s,op,{...ref,result});
    record(op==="task_complete"?"ui":"error","aci.finish",{chainId:task.id,operation:task.name,ok:op==="task_complete"});
    s.quiet=0;next=C.activePoll;
   }else{
    s.quiet=(s.quiet||0)+1;next=s.quiet>=3&&!dialog.open?C.idlePoll:C.poll;
   }
   s.failures=0;lastError="";
   if(dialog.open&&(task||revision!==boardInfo.revision))await update();
  }catch(e){
   if(s!==session)return;
   lastError=e.message;record("error","aci.poll.fail",{ok:false,code:e.message});
   if(!valid(s)||permanent(e)&&e.message!=="stale_lease"){stop();return}
   paint();s.failures=(s.failures||0)+1;next=Math.min(C.retryMax,C.retry*2**Math.min(s.failures,3));
   if(["unpaired","host_offline"].includes(e.message)){
    try{await recover(s);lastError=""}catch(err){if(permanent(err)){stop();if(s.mapOnly&&err.message==="host_busy")scheduleMap(C.offline);return}}
   }
  }finally{
   clearInterval(s.beat);s.beat=null;s.executingMap=false;s.polling=false;
   if(valid(s))s.timer=setTimeout(()=>poll(s),next);else if(s===session)stop();
  }
 }
 async function update(){
  if(session){const s=session,requested=cursor;const data=await request(s,"task_list",{cursor:requested,limit:C.page});if(s!==session||requested!==cursor)return;items=data.items;total=data.total??items.length;boardInfo=data;if(cursor>=total&&cursor>0){cursor=Math.max(0,Math.floor((total-1)/C.page)*C.page);return update()}}
  else{
   grant.replaceChildren();const c=context(),m=match();
   if(matched(c,m)&&(host.enabled()||mapReady(c,m))){
    const grants=(await eligible(c)).filter(g=>c.study||g.permissions.includes("write"));if(m!==match()||session)return;
    if(grants.length>1)grant.add(new Option(word("mapChoose"),""));
    for(const g of grants)grant.add(new Option(g.id.slice(0,8)+" · "+new Date(g.created_at).toLocaleString(),g.id));
    const prior=storedPreference(c,m)?.id||(!localInstance?preferred.get(identity(c,m)):null);if(prior&&grants.some(g=>g.id===prior))grant.value=prior;
   }
  }
  paint();
 }
 async function eligible(c){
  const data=await post(c.user,CORE.agentAPI.pluginMCP.oauth.status,{},"GET");
  return (data.grants||[]).filter(g=>["read","execute"].every(p=>g.permissions?.includes(p)));
 }
 async function connect(c,m,id,mapOnly,explicit=false){
  if(loading||session||!id||!matched(c,m)||!(mapOnly?mapReady(c,m):host.enabled()))return;
  const ticket=++epoch;loading=true;lastError="";paint();let s;
  try{
   await closing;await verifyAgentPath(c,m);
   const grants=await eligible(c),g=grants.find(x=>x.id===id);
   if(!g||!mapOnly&&!g.permissions.includes("write"))throw Error("grant_revoked");
   const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(identity(c,m)));
   if(ticket!==epoch||m!==match()||context().user!==c.user||context().localRoot!==c.localRoot||!matched(context(),m)||!(mapOnly?mapReady(context(),m):host.enabled()))return;
   s={instance:localInstance?.()??null,claims:new Map(),modelBeat:null,client:crypto.randomUUID(),grant:id,scope:Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,"0")).join(""),root:c.localRoot,user:c.user,match:m,map:!!c.study,mapOnly};
   session=s;s.connecting=request(s,"connect");await s.connecting;
   if(ticket!==epoch||!valid(s))return;
   if(explicit){preferred.set(identity(c,m),id);remember(c,m,id,mapOnly)}
   record("ui","aci.pair.ready",{ok:true,mapOnly});void poll(s);
  }catch(e){if(ticket===epoch){lastError=e.message;record("error","aci.pair.fail",{ok:false,code:e.message});if(s&&s===session)stop();if(mapOnly&&e.message==="host_busy")scheduleMap(C.offline)}}
  finally{loading=false;paint();if(ticket!==epoch&&match()!==m)scheduleMap()}
 }
 async function autoMap(){
  const c=context(),m=match();const saved=storedPreference(c,m),paid=!!saved&&!saved.mapOnly&&host.enabled();if(autoChecking||session||loading||suppressed===m||!(paid?matched(c,m):mapReady(c,m)))return;autoChecking=true;
  try{const grants=await eligible(c);if(m!==match()||session||loading||suppressed===m||!(paid?matched(context(),m):mapReady(context(),m)))return;
   const prior=saved?.id||(!localInstance?preferred.get(identity(c,m)):null),id=paid?grants.find(g=>g.id===prior&&g.permissions.includes("write"))?.id:grants.length===1?grants[0].id:grants.find(g=>g.id===prior)?.id;
   if(saved&&!grants.some(g=>g.id===saved.id))forget(c,m);
   if(id)await connect(c,m,id,!paid);else if(dialog.open)await update();
  }catch(e){lastError=e.message;paint()}finally{autoChecking=false;if(m!==match())scheduleMap()}
 }
 function scheduleMap(delay=0){clearTimeout(autoTimer);autoTimer=setTimeout(()=>void autoMap(),delay)}
 function syncMap(){if(session?.instance&&localInstance&&localInstance()!==session.instance){revoked();return}if(session&&!valid(session))stop();if(!session)scheduleMap()}
 async function switchMode(mapOnly){
  const c=context(),m=match(),id=session?.grant||grant.value;if(loading||!id)return;
  if(session?.mapOnly===mapOnly){forget(c,m);preferred.delete(identity(c,m));suppressed=m;stop();if(!mapOnly)scheduleMap();else void update().catch(()=>paint());return}
  if(!mapOnly&&!host.enabled())return;
  if(session){if(!host.idle()||session.beat||session.claims.size){lastError="host_busy";paint();return}stop()}
  suppressed=null;await connect(c,m,id,mapOnly,true);
 }
 toggle.onclick=()=>void switchMode(false);
 mapJoin.onclick=()=>void switchMode(true);
 grant.onchange=()=>paint();
 document.addEventListener("localagentoffline",revoked);
 for(const event of ["agentmainrepochange","agentchatmatchchange","agentrepositorysync","featureaccesschange","aiagentchange"])document.addEventListener(event,syncMap);
 prev.onclick=()=>{cursor=Math.max(0,cursor-C.page);void update().catch(stop)};
 next.onclick=()=>{if(cursor+C.page<total){cursor+=C.page;void update().catch(stop)}};
 refresh.onclick=()=>void update().catch(stop);
 close.onclick=()=>dialog.close();
 trigger.onclick=()=>{paint();dialog.showModal();void update().catch(stop)};
 document.addEventListener("localechange",paint);paint();
 return {stop(){if(dialog.open)dialog.close();stop()},leaveChat(){if(dialog.open)dialog.close();if(session&&!session.mapOnly)stop();if(!session)scheduleMap()},mapTaskBusy:()=>!!session?.executingMap,sync:syncMap,disablePaid(){if(session&&!session.mapOnly)stop();scheduleMap()},map:()=>!!session?.map,active:()=>valid(session),paid:()=>valid(session)&&!session.mapOnly,call:modelCall,finishTurn};
}
