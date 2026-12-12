import {loggedFetch} from "./journal.js?v=0132";
import {CORE} from "./linkcore.js?v=0132";
const {createMainRepoPicker,repoLabels,selectedAgentRepo,bindAgentRepository}=await import("./plugin-repository-picker.js?v="+CORE.version.replaceAll(".",""));
const P=CORE.agentAPI.pluginMCP;
const translations={
"zh-TW":["MCP Server URL","複製","前往 ChatGPT Plugins","配置教學","複製網址，加入自訂 MCP Server。完成 OAuth 帳號授權。","驗證連線","尚未驗證連線","返回","已複製","複製失敗"],
en:["MCP Server URL","Copy","Open ChatGPT Plugins","Setup guide","Copy the URL and add a custom MCP server. Complete OAuth account authorization.","Verify connection","Connection not verified","Back","Copied","Copy failed"],
fr:["URL du serveur MCP","Copier","Ouvrir ChatGPT Plugins","Guide","Copiez l’URL et ajoutez un serveur MCP. Terminez l’autorisation OAuth.","Vérifier","Connexion non vérifiée","Retour","Copié","Échec de copie"],
ja:["MCP サーバー URL","コピー","ChatGPT Plugins を開く","設定ガイド","URL をコピーしてカスタム MCP サーバーを追加します。OAuth 認可を完了してください。","接続確認","接続未確認","戻る","コピー済み","コピー失敗"],
es:["URL del servidor MCP","Copiar","Abrir ChatGPT Plugins","Guía","Copia la URL y añade un servidor MCP. Completa la autorización OAuth.","Verificar conexión","Conexión sin verificar","Volver","Copiado","Error al copiar"],
hi:["MCP सर्वर URL","कॉपी करें","ChatGPT Plugins खोलें","सेटअप गाइड","URL कॉपी करके कस्टम MCP सर्वर जोड़ें। OAuth अनुमति पूरी करें।","कनेक्शन जाँचें","कनेक्शन असत्यापित","वापस","कॉपी किया","कॉपी विफल"]};
for(const [lang,labels] of Object.entries({"zh-TW":["MCP 路由可用（尚未驗證帳號授權）","MCP 路由驗證失敗"],"en":["MCP endpoint available (account authorization unverified)","MCP endpoint check failed"],"fr":["MCP disponible (autorisation non vérifiée)","Échec de vérification MCP"],"ja":["MCP 接続可能（認可未確認）","MCP 接続確認失敗"],"es":["MCP disponible (autorización sin verificar)","Error al verificar MCP"],"hi":["MCP उपलब्ध (खाता अनुमति असत्यापित)","MCP जाँच विफल"]}))translations[lang].push(...labels);
const claudeLabels={"zh-TW":"前往 Claude 連接器",en:"Open Claude connectors",fr:"Ouvrir les connecteurs Claude",ja:"Claude コネクタを開く",es:"Abrir conectores Claude",hi:"Claude कनेक्टर खोलें"};for(const [lang,label] of Object.entries(claudeLabels))translations[lang].push(label);
const platformLabels={
"zh-TW":["其他","授權方式","ChatGPT 配置教學","Claude 配置教學","通用 MCP 配置教學","設定 → 應用程式 → 自訂 MCP。貼上 MCP URL 並完成授權。","Customize → Connectors → Add custom connector。貼上 MCP URL 並完成授權。","在支援 Remote MCP 的客戶端新增此網址並完成 OAuth 授權。","AI 平台"],
en:["Other","Authorization","ChatGPT setup","Claude setup","Generic MCP setup","Settings → Apps → custom MCP. Paste the MCP URL and authorize.","Customize → Connectors → Add custom connector. Paste the MCP URL and authorize.","Add this URL in a Remote MCP client and complete OAuth authorization.","AI platform"],
fr:["Autre","Autorisation","Configuration ChatGPT","Configuration Claude","Configuration MCP","Paramètres → Applications → MCP personnalisé. Collez l’URL et autorisez.","Customize → Connectors → Add custom connector. Collez l’URL et autorisez.","Ajoutez cette URL dans un client MCP distant et autorisez via OAuth.","Plateforme IA"],
ja:["その他","認可方式","ChatGPT の設定","Claude の設定","汎用 MCP の設定","設定 → アプリ → カスタム MCP。URL を貼り付けて認可します。","Customize → Connectors → Add custom connector。URL を貼り付けて認可します。","Remote MCP 対応クライアントに URL を追加し OAuth 認可を完了します。","AI プラットフォーム"],
es:["Otro","Autorización","Configurar ChatGPT","Configurar Claude","Configurar MCP","Ajustes → Aplicaciones → MCP personalizado. Pega la URL y autoriza.","Customize → Connectors → Add custom connector. Pega la URL y autoriza.","Añade esta URL a un cliente MCP remoto y completa OAuth.","Plataforma de IA"],
hi:["अन्य","अनुमति विधि","ChatGPT सेटअप","Claude सेटअप","सामान्य MCP सेटअप","सेटिंग्स → ऐप्स → कस्टम MCP। URL डालें और अनुमति दें।","Customize → Connectors → Add custom connector। URL डालें और अनुमति दें।","Remote MCP क्लाइंट में URL जोड़ें और OAuth अनुमति पूरी करें।","AI प्लेटफ़ॉर्म"]};
const management={"zh-TW":["授權管理","尚未授權","直到取消","撤銷全部授權","確定撤銷所有 AI Agent 的授權？","授權狀態取得失敗"],"en":["Manage access","Not authorized","Until revoked","Revoke all grants","Revoke all AI Agent grants?","Could not load authorization"],"fr":["Gérer les accès","Non autorisé","Jusqu’à révocation","Révoquer les accès","Révoquer tous les accès AI Agent ?","Échec du chargement"],"ja":["認可管理","未認可","取り消すまで","すべて取り消す","AI Agent の認可をすべて取り消しますか？","認可取得失敗"],"es":["Gestionar acceso","Sin autorización","Hasta revocar","Revocar todos","¿Revocar todos los accesos?","Error de autorización"],"hi":["अनुमति प्रबंधन","अनुमति नहीं","रद्द करने तक","सभी रद्द करें","सभी AI Agent अनुमतियाँ रद्द करें?","अनुमति लोड विफल"]};
export function initPluginMcp({t,record,choose,context,loginCredential,recoverLogin,onBack}){
 const panel=document.createElement("section");for(const [k,v] of Object.entries(P.layout))panel.style.setProperty("--plugin-"+k,v+"px");panel.hidden=true;panel.className="pluginMcpSetup";
 const button=document.createElement("button");button.type="button";button.className="pluginMcpChoice";button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3v5m6-5v5M6 8h12v4a6 6 0 0 1-12 0zm6 10v4"/></svg><span></span><span aria-hidden="true">›</span>';
 button.querySelector("span").textContent=P.label;const publicLabel=document.createElement("small");publicLabel.className="agentFeatureLabel";publicLabel.dataset.t="featurePublicLabel";publicLabel.textContent=t("featurePublicLabel");button.insertBefore(publicLabel,button.lastElementChild);choose.append(button);choose.after(panel);
 panel.innerHTML='<div class="pluginPlatforms" role="group"></div><div class="pluginUrlField"><label data-p="0" for="pluginMcpUrl"></label><div class="pluginUrlRow"><textarea id="pluginMcpUrl" readonly rows="2"></textarea><button type="button" data-p="1"></button></div></div><div class="pluginStatusRow pluginAuthMethod"><span></span><strong></strong></div><details class="pluginGuide"><summary><span data-p="3"></span><span class="pluginChevron" aria-hidden="true">›</span></summary><p data-p="4"></p><button type="button" data-p="2"></button><button type="button" data-p="12"></button></details><div class="pluginStatusRows"><div class="pluginStatusRow"><span data-s="0"></span><p role="status" aria-live="polite"></p></div><div class="pluginStatusRow"><span data-s="1"></span><span class="pluginExpiry"></span></div><p class="pluginCopyStatus" aria-live="polite"></p></div><details class="pluginGrantDetails"><summary><span data-m="0"></span><span class="pluginChevron" aria-hidden="true">›</span></summary><div class="pluginGrantList"></div><button type="button" data-m="3" hidden></button></details><div class="aiAgentActions"><button type="button" data-p="7"></button><button type="button" data-p="5"></button></div>';
 const configuration=document.createElement("div");configuration.className="pluginRepoConfiguration";configuration.append(...panel.childNodes);panel.append(configuration);
 const bindingRow=document.createElement("div");bindingRow.className="pluginStatusRow pluginRepoBinding";const bindingName=document.createElement("span"),change=document.createElement("button");change.type="button";bindingRow.append(bindingName,change);configuration.prepend(bindingRow);
 let configuredRepo=null;const showConfig=v=>{configuredRepo=v;picker.close();configuration.hidden=false;bindingName.textContent=repoLabels()[9]+": "+v.names.join(" / ");change.textContent=repoLabels()[6];void manage()};
 const picker=createMainRepoPicker({context,record,onConfirm:showConfig,onBack:()=>{close();onBack()}});panel.prepend(picker.section);
 change.onclick=async()=>{configuration.hidden=true;try{await picker.open()}catch{picker.close();if(configuredRepo)showConfig(configuredRepo);else close();record("error","plugin_repo_restore",{ok:false})}};
 const el=i=>panel.querySelector('[data-p="'+i+'"]'),status=panel.querySelector('[role=status]'),input=panel.querySelector("textarea");
 let platform=P.defaultPlatform;const group=panel.querySelector(".pluginPlatforms"),guide=panel.querySelector(".pluginGuide"),auth=panel.querySelector(".pluginAuthMethod");const platformButtons=P.platforms.map(provider=>{const b=document.createElement("button");b.type="button";b.dataset.provider=provider;group.append(b);b.onclick=()=>{if(platform===provider)return;const start=performance.now();const chainId=crypto.randomUUID();platform=provider;paint();record("ui",P.events.platform,{provider,chainId,ok:true,durationMs:Math.round(performance.now()-start)})};return b});guide.ontoggle=()=>{if(!panel.hidden)record("ui",P.events.guide,{provider:platform,open:guide.open})};
 let statusIndex=6,copyIndex=null,grants=null,grantError=false,epoch=0;const m=()=>management[document.documentElement.lang]||management.en;const details=panel.querySelector(".pluginGrantDetails"),list=panel.querySelector(".pluginGrantList"),revoke=panel.querySelector('[data-m="3"]');
 async function manage(method="GET"){const ticket=epoch,sub=context().user?.sub;if(!sub)return;const chainId=crypto.randomUUID(),start=performance.now();try{let session=await loginCredential(sub);if(!session?.token||session.expiresAt<=Date.now())session=await recoverLogin(sub);if(!session?.token||ticket!==epoch||sub!==context().user?.sub)return;const response=await loggedFetch(P.events.status,CORE.apiOrigin+P.oauth.status,{method,headers:{Authorization:"Bearer "+session.token,...(method==="DELETE"?{"Content-Type":"application/json"}:{})},...(method==="DELETE"?{body:JSON.stringify({confirm:true})}:{}),signal:AbortSignal.timeout(P.timeoutMs)},{chainId});if(!response.ok)throw Error();const data=await response.json();if(ticket!==epoch||sub!==context().user?.sub)return;grants=method==="DELETE"?[]:data.grants;grantError=false;record("ui",method==="DELETE"?P.events.revoke:P.events.status,{chainId,ok:true,durationMs:Math.round(performance.now()-start)})}catch{if(ticket===epoch){grantError=true;record("error",P.events.status,{chainId,ok:false})}}finally{if(ticket===epoch)paint()}}
 details.ontoggle=()=>{if(details.open&&!panel.hidden)void manage()};revoke.onclick=()=>{if(confirm(m()[4]))void manage("DELETE")};
 const statusLabels={"zh-TW":["連線狀態","授權有效期限"],en:["Connection","Authorization expiry"],fr:["Connexion","Expiration"],ja:["接続状態","認可期限"],es:["Conexión","Vencimiento"],hi:["कनेक्शन","अनुमति समाप्ति"]};
 const paint=()=>{if(configuredRepo){bindingName.textContent=repoLabels()[9]+": "+configuredRepo.names.join(" / ");change.textContent=repoLabels()[6]}const a=translations[document.documentElement.lang]||translations.en;for(const n of panel.querySelectorAll("[data-p]"))n.textContent=a[Number(n.dataset.p)];const labels=platformLabels[document.documentElement.lang]||platformLabels.en;const index=P.platforms.indexOf(platform);group.setAttribute("aria-label",labels[8]);platformButtons.forEach((b,i)=>{b.textContent=i===0?"ChatGPT":i===1?"Claude":labels[0];b.setAttribute("aria-pressed",String(i===index))});auth.firstElementChild.textContent=labels[1];auth.lastElementChild.textContent=P.authorizationLabel;el(3).textContent=labels[2+index];el(4).textContent=labels[5+index];el(2).hidden=platform!=="chatgpt";el(12).hidden=platform!=="claude";status.textContent=a[statusIndex];input.value=P.url;const sl=statusLabels[document.documentElement.lang]||statusLabels.en;for(const n of panel.querySelectorAll("[data-s]"))n.textContent=sl[Number(n.dataset.s)];panel.querySelector(".pluginCopyStatus").textContent=copyIndex===null?"":a[copyIndex];const expiry=panel.querySelector(".pluginExpiry");expiry.textContent=grantError?m()[5]:!grants?"—":!grants.length?m()[1]:grants.some(g=>!g.expires_at)?m()[2]:new Date(Math.max(...grants.map(g=>Date.parse(g.expires_at)))).toLocaleString(document.documentElement.lang);for(const n of panel.querySelectorAll("[data-m]"))n.textContent=m()[Number(n.dataset.m)];list.replaceChildren();if(grantError||!grants?.length){list.textContent=grantError?m()[5]:grants?m()[1]:"—"}else for(const g of grants){const row=document.createElement("p");row.textContent=g.expires_at?new Date(g.expires_at).toLocaleString(document.documentElement.lang):m()[2];list.append(row)}revoke.hidden=!grants?.length};
 const dialog=panel.closest("dialog");for(const [k,v] of Object.entries(P.layout))dialog.style.setProperty("--plugin-"+k,v+"px");const heading=dialog.querySelector("h2");const originalTitle=heading.dataset.t;const headingText=()=>{if(!panel.hidden){heading.removeAttribute("data-t");heading.replaceChildren(button.querySelector("svg").cloneNode(true),document.createTextNode(P.label))}};
 const quick=document.createElement("div");quick.className="studyPair";quick.hidden=true;panel.prepend(quick);
 const close=()=>{quick.hidden=true;epoch++;configuredRepo=null;grants=null;grantError=false;panel.hidden=true;picker.close();details.open=false;guide.open=false;panel.closest("dialog").classList.remove("pluginMcpActive");if(!heading.hasAttribute("data-t")){heading.dataset.t=originalTitle;heading.textContent=t(originalTitle);}statusIndex=6;copyIndex=null;el(5).disabled=false;paint()};
 async function quickPair(c,ticket){
  const target=c.chatMatch,chainId=crypto.randomUUID(),started=performance.now();
  const trace=(event,extra={})=>record(extra.ok===false?"error":"ui",event,{chainId,durationMs:Math.round(performance.now()-started),...extra});
  const current=()=>ticket===epoch&&!panel.hidden&&context().user?.sub===c.user.sub&&context().localRoot===c.localRoot&&context().chatMatch===target;
  const previous=selectedAgentRepo(c),prior=previous?.ids.join("/");
  const valid=()=>current()&&selectedAgentRepo(c)?.ids.join("/")===prior;
  const cancel=()=>{trace("mcp.pair.cancel");close();onBack()};
  const actions=(message,label,action)=>{
   const text=document.createElement("p"),buttons=document.createElement("div");
   text.textContent=message;buttons.className="pluginRepoActions";
   for(const [name,fn] of [[t("repoCancel"),cancel],[label,action]]){
    const b=document.createElement("button");b.type="button";b.textContent=name;b.onclick=fn;buttons.append(b);
   }
   quick.replaceChildren(text,buttons);
  };
  const loading=()=>{quick.hidden=false;quick.textContent=repoLabels()[10]};
  const fail=e=>{
   if(!current())return;
   trace("mcp.pair.fail",{ok:false,code:e.message==="local_unavailable"?"local_unavailable":"pair_failed"});
   actions(e.message==="local_unavailable"?t("studyOffline"):repoLabels()[7],t("studyRetry"),()=>quickPair(c,ticket));
  };
  async function verify(){
   const {childRepositoryScope}=await import("./repositories.js?v=0132");
   let scope=c.localRoot;
   for(const id of target.ids)scope=await childRepositoryScope(scope,c.user.sub,id);
   if(!valid())throw Error("context_changed");
  }
  async function confirmPair(){
   if(!current())return;
   loading();trace("mcp.pair.confirm");
   try{
    await verify();trace("mcp.pair.request");
    const result=await c.control.pair(target.path,valid,()=>bindAgentRepository(c,target.ids,target.names),chainId);
    if(!current())return;
    if(!c.control.matched(target.path)||selectedAgentRepo(c)?.ids.join("/")!==target.path)throw Error("context_changed");
    trace("mcp.pair.commit",{ok:true});quick.hidden=true;showConfig(result);trace("mcp.config.open");
   }catch(e){fail(e)}
  }
  loading();
  try{
   await verify();
   if(!c.control.connected())throw Error("local_unavailable");
   const matched=prior===target.path&&c.control.matched(target.path);
   trace("mcp.pair.detect",{matched});
   if(matched){quick.hidden=true;showConfig(target);trace("mcp.config.open");return}
   trace("mcp.pair.prompt");
   const describe=r=>r.names.join(" / ")+" · "+r.ids.at(-1).slice(-8);
   actions(repoLabels()[9]+" · "+describe(target)+"\n"+t("studyPrevious")+" · "+(previous?describe(previous):t("studyNone")),t("studyPair"),confirmPair);
  }catch(e){fail(e)}
 }
 button.onclick=async()=>{choose.hidden=true;panel.hidden=false;configuration.hidden=true;panel.closest("dialog").classList.add("pluginMcpActive");headingText();record("ui",P.events.open);paint();const ticket=++epoch,c=context();if(c.chatMatch&&c.localRoot)return quickPair(c,ticket);try{if(await picker.open()&&ticket===epoch&&!panel.hidden){const v=selectedAgentRepo(context());if(v)showConfig({...v,names:picker.current()})}}catch{if(ticket===epoch){close();onBack();record("error","plugin_repo_restore",{ok:false})}}};
 el(7).onclick=()=>{close();onBack()};
 el(1).onclick=async()=>{try{await navigator.clipboard.writeText(P.url);copyIndex=8;record("ui",P.events.copy,{ok:true})}catch{copyIndex=9;record("ui",P.events.error,{ok:false})}paint()};
 el(2).onclick=()=>{record("ui",P.events.redirect,{provider:"chatgpt"});window.open(P.chatgptUrl,"_blank","noopener,noreferrer")};
 el(12).onclick=()=>{record("ui",P.events.redirect,{provider:"claude"});window.open(P.claudeUrl,"_blank","noopener,noreferrer")};
 el(5).onclick=async()=>{const ticket=epoch,chainId=crypto.randomUUID(),start=performance.now();el(5).disabled=true;let ok=false;try{const r=await loggedFetch(P.events.http,new URL(P.oauth.resourceMetadata,P.url).href,{cache:"no-store",signal:AbortSignal.timeout(P.timeoutMs)},{chainId});const b=await r.json();if(ticket!==epoch)return;ok=r.ok&&b.resource===P.url&&b.authorization_servers?.includes(new URL(P.url).origin);statusIndex=ok?10:11;record("ui",P.events.verify,{chainId,ok,status:r.status,durationMs:Math.round(performance.now()-start)})}catch{if(ticket!==epoch)return;statusIndex=11;record("ui",P.events.error,{chainId,ok:false,durationMs:Math.round(performance.now()-start)})}finally{if(ticket===epoch){el(5).disabled=false;paint()}}};
 document.addEventListener("localechange",()=>{publicLabel.textContent=t("featurePublicLabel");paint()});paint();return {close,visible:()=>!panel.hidden};
}
