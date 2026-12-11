import {CORE} from "./linkcore.js?v=0128";
import {beginInteraction,observeFrame,finishInteraction} from "./foreground-performance.js?v=0128";
import {perf} from "./performance-monitor.js?v=0128";
const words={
"zh-TW":["Agent 權限確認","讀取文件","修改文件","執行指令","刪除文件","目標路徑","詳細資訊","請求有效時間","拒絕","允許本次","僅授權本次操作","新增文件","建立資料夾","列出資料夾","文件資訊"],
en:["Agent approval","Read file","Modify file","Execute command","Delete file","Target path","Details","Time remaining","Deny","Allow once","Only this operation is authorized","Create file","Create folder","List folder","File information"],
fr:["Autorisation Agent","Lire","Modifier","Exécuter","Supprimer","Chemin cible","Détails","Temps restant","Refuser","Autoriser une fois","Cette opération uniquement","Créer un fichier","Créer un dossier","Lister le dossier","Informations"],
ja:["Agent 権限確認","読み取り","変更","実行","削除","対象パス","詳細","残り時間","拒否","今回のみ許可","今回の操作のみ許可","ファイル作成","フォルダ作成","一覧","ファイル情報"],
es:["Autorización Agent","Leer","Modificar","Ejecutar","Eliminar","Ruta de destino","Detalles","Tiempo restante","Denegar","Permitir una vez","Solo esta operación","Crear archivo","Crear carpeta","Listar carpeta","Información"],
hi:["Agent अनुमति","पढ़ें","बदलें","चलाएँ","हटाएँ","लक्ष्य पथ","विवरण","शेष समय","अस्वीकार","एक बार अनुमति","केवल इस क्रिया की अनुमति","फ़ाइल बनाएँ","फ़ोल्डर बनाएँ","सूची","फ़ाइल जानकारी"]};
const opIndex={fs_read:1,fs_write:2,fs_delete:4,fs_create:11,fs_mkdir:12,fs_list:13,fs_stat:14,fs_upload_start:2};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
export function createPathApprovalDialog({record=()=>{},active=()=>true,glyph}={}){
 let current=null;
 function cancel(){current?.close("deny")}
 function ask(request){if(current||!active()||!request||!Object.hasOwn(opIndex,request.operation)||!Number.isFinite(request.expiresAt)||request.expiresAt<=Date.now())return Promise.resolve(false);
 return new Promise(resolve=>{
 const chain=beginInteraction(record,"path_approval_ui"),start=performance.now(),w=words[document.documentElement.lang]||words[CORE.fallback],d=el("dialog",undefined,"agentConfirmDialog pathApprovalDialog"),head=el("div",undefined,"dialogHead"),title=el("h2",w[0]);current=d;title.id="pathApprovalTitle";d.setAttribute("aria-labelledby",title.id);
 const button=(label,value,cls)=>{const b=el("button",label,cls);b.type="button";b.onclick=()=>d.close(value);return b};
 if(glyph)head.append(glyph("plug"));const close=button("×","deny","permissionIcon");close.setAttribute("aria-label",w[8]);head.append(title,close);
 const body=el("div",undefined,"permissionBody"),operation=el("div",undefined,"permissionSettingRow");operation.append(el("strong",w[opIndex[request.operation]]),el("code",CORE.agentAPI.permissionPolicy.bits.map((b,i)=>request.mask&b?CORE.agentAPI.permissionPolicy.rights[i]:"-").join("")));
 const target=el("div",undefined,"pathApprovalTarget");target.append(el("small",w[5]),el("code",request.path));
 const details=el("details"),summary=el("summary",w[6]);details.append(summary,el("code",request.id));if(request.summary)details.append(el("p",request.summary));
 const clock=el("small",undefined,"pathApprovalClock");clock.setAttribute("role","timer");
 const row=el("div",undefined,"permissionActionRow"),deny=button(w[8],"deny","permissionSecondary"),allow=button(w[9],"allow","permissionPrimary");row.append(deny,allow);body.append(operation,target,details,clock,row,el("small",w[10]));d.append(head,body);document.body.append(d);
 let timer;const tick=()=>{const seconds=Math.max(0,Math.ceil((request.expiresAt-Date.now())/1000));clock.textContent=w[7]+" · "+Math.floor(seconds/60)+":"+String(seconds%60).padStart(2,"0");if(!seconds||!active())d.close("deny")};
 const finish=()=>{clearInterval(timer);const ok=d.returnValue==="allow"&&active()&&Date.now()<request.expiresAt;current=null;d.remove();record("ui","path_approval_decision",{chainId:chain.chainId,trace:request.trace,ok,durationMs:Math.round(performance.now()-start)});finishInteraction(record,chain,ok?"complete":"abort");resolve(ok)};
 d.addEventListener("cancel",e=>{e.preventDefault();d.close("deny")});d.addEventListener("close",finish,{once:true});
 try{d.showModal();timer=setInterval(tick,1000);tick();perf.observe(CORE.agentAPI.localPS.metrics.render,performance.now()-start);observeFrame(record,chain,()=>d.open)}catch{finish()}
 });
 }
 return {ask,cancel};
}
