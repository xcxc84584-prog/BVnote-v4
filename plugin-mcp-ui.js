import {loggedFetch} from "./journal.js?v=0089";
import {CORE} from "./linkcore.js?v=0089";
const P=CORE.agentAPI.pluginMCP;
const translations={
"zh-TW":["MCP Server URL","複製","前往 ChatGPT Plugins","配置教學","複製網址，加入自訂 MCP Server。完成 OAuth 帳號授權。","驗證連線","尚未驗證連線","返回","已複製","複製失敗"],
en:["MCP Server URL","Copy","Open ChatGPT Plugins","Setup guide","Copy the URL and add a custom MCP server. Complete OAuth account authorization.","Verify connection","Connection not verified","Back","Copied","Copy failed"],
fr:["URL du serveur MCP","Copier","Ouvrir ChatGPT Plugins","Guide","Copiez l’URL et ajoutez un serveur MCP. Terminez l’autorisation OAuth.","Vérifier","Connexion non vérifiée","Retour","Copié","Échec de copie"],
ja:["MCP サーバー URL","コピー","ChatGPT Plugins を開く","設定ガイド","URL をコピーしてカスタム MCP サーバーを追加します。OAuth 認可を完了してください。","接続確認","接続未確認","戻る","コピー済み","コピー失敗"],
es:["URL del servidor MCP","Copiar","Abrir ChatGPT Plugins","Guía","Copia la URL y añade un servidor MCP. Completa la autorización OAuth.","Verificar conexión","Conexión sin verificar","Volver","Copiado","Error al copiar"],
hi:["MCP सर्वर URL","कॉपी करें","ChatGPT Plugins खोलें","सेटअप गाइड","URL कॉपी करके कस्टम MCP सर्वर जोड़ें। OAuth अनुमति पूरी करें।","कनेक्शन जाँचें","कनेक्शन असत्यापित","वापस","कॉपी किया","कॉपी विफल"]};
for(const [lang,labels] of Object.entries({"zh-TW":["MCP 路由可用（尚未驗證帳號授權）","MCP 路由驗證失敗"],"en":["MCP endpoint available (account authorization unverified)","MCP endpoint check failed"],"fr":["MCP disponible (autorisation non vérifiée)","Échec de vérification MCP"],"ja":["MCP 接続可能（認可未確認）","MCP 接続確認失敗"],"es":["MCP disponible (autorización sin verificar)","Error al verificar MCP"],"hi":["MCP उपलब्ध (खाता अनुमति असत्यापित)","MCP जाँच विफल"]}))translations[lang].push(...labels);
export function initPluginMcp({record,choose,onBack}){
 const panel=document.createElement("section");panel.hidden=true;panel.className="pluginMcpSetup";
 const button=document.createElement("button");button.type="button";button.className="pluginMcpChoice";button.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 3v5m6-5v5M6 8h12v4a6 6 0 0 1-12 0zm6 10v4"/></svg><span>ChatGPT Plugin MCP</span><span aria-hidden="true">›</span>';
 choose.append(button);choose.after(panel);
 panel.innerHTML='<label><span data-p="0"></span><input readonly></label><button type="button" data-p="1"></button><button type="button" data-p="2"></button><details><summary data-p="3"></summary><p data-p="4"></p></details><p role="status" aria-live="polite"></p><div class="aiAgentActions"><button type="button" data-p="7"></button><button type="button" data-p="5"></button></div>';
 const el=i=>panel.querySelector('[data-p="'+i+'"]'),status=panel.querySelector('[role=status]'),input=panel.querySelector("input");
 let statusIndex=6;
 const paint=()=>{const a=translations[document.documentElement.lang]||translations.en;for(const n of panel.querySelectorAll("[data-p]"))n.textContent=a[Number(n.dataset.p)];status.textContent=a[statusIndex];input.value=P.url};
 const close=()=>{panel.hidden=true;statusIndex=6;paint()};
 button.onclick=()=>{choose.hidden=true;panel.hidden=false;record("ui",P.events.open);paint()};
 el(7).onclick=()=>{close();onBack()};
 el(1).onclick=async()=>{try{await navigator.clipboard.writeText(P.url);statusIndex=8;record("ui",P.events.copy,{ok:true})}catch{statusIndex=9;record("ui",P.events.error,{ok:false})}paint()};
 el(2).onclick=()=>{record("ui",P.events.redirect);window.open(P.chatgptUrl,"_blank","noopener,noreferrer")};
 el(5).onclick=async()=>{const start=performance.now();el(5).disabled=true;let ok=false;try{const r=await loggedFetch(P.events.http,new URL(P.oauth.resourceMetadata,P.url).href,{cache:"no-store",signal:AbortSignal.timeout(P.timeoutMs)});const b=await r.json();ok=r.ok&&b.resource===P.url&&b.authorization_servers?.includes(new URL(P.url).origin);statusIndex=ok?10:11;record("ui",P.events.verify,{ok,status:r.status,durationMs:Math.round(performance.now()-start)})}catch{statusIndex=11;record("ui",P.events.error,{ok:false,durationMs:Math.round(performance.now()-start)})}finally{el(5).disabled=false;paint()}};
 document.addEventListener("localechange",paint);paint();return {close,visible:()=>!panel.hidden};
}
