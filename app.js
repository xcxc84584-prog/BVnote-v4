import {CORE} from "./linkcore.js?v=0016";
import {initLanguage,t} from "./language.js?v=0016";
import {initPalette} from "./palette.js?v=0016";
import {signIn} from "./auth.js?v=0016";
import {savedRoot,bindRoot,chooseRoot,pendingRoot,savePendingRoot,clearPendingRoot,probeManagement} from "./storage.js?v=0016";
import {startJournal,stopJournal,record,ownSummary,clearOwnEvents} from "./journal.js?v=0016";
import {initRepositories} from "./repository-ui.js?v=0016";
const $=id=>document.getElementById(id);
document.title=CORE.name;document.querySelectorAll("[data-brand]").forEach(e=>e.textContent=CORE.name);
$("version").textContent="v"+CORE.version;
let user=null,root=null,pending=null,capabilities=null,message="",repositoryMessage="",busy=false,repoUI=null;
function status(k=""){message=k;$("status").textContent=k?t(k):""}
function repositoryStatus(k=""){repositoryMessage=k;$("repositoryStatus").textContent=k?t(k):""}
function refreshRepository(){$("repositoryName").textContent=(user?root||pending:pending)?.name||t("unselected");repositoryStatus(repositoryMessage)}
document.addEventListener("localechange",()=>{status(message);refreshRepository()});
function page(id){document.body.dataset.page=id;$("menuLogout").hidden=!user;$("journal").hidden=!user;record("ui","route:"+id);for(const n of Object.values(CORE.routes))$(n).hidden=n!==id;status();if(repoUI)repoUI.route(id)}
function menu(open){$("menu").hidden=!open;$("settings").setAttribute("aria-expanded",String(open))}
$("settings").onclick=()=>menu($("menu").hidden);
document.addEventListener("click",e=>{if(!e.target.closest("#menu,#settings"))menu(false)});
document.addEventListener("keydown",e=>{if(e.key==="Escape")menu(false)});
for(const n of ["language","palette","repository","journal"])$(n).onclick=()=>{menu(false);if(n==="repository")refreshRepository();if(n==="journal"){$("journalClearStatus").textContent="";renderJournal()}$(n+"Dialog").showModal()};
document.querySelectorAll("dialog .close").forEach(b=>b.onclick=()=>b.closest("dialog").close());
document.querySelectorAll("dialog").forEach(d=>{let outside=false;d.addEventListener("pointerdown",e=>{const r=d.getBoundingClientRect();outside=e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)});d.addEventListener("click",e=>{if(outside&&e.target===d)d.close();outside=false})});
function errorKey(e){return e.name==="NotAllowedError"?"managementPermission":["config","unsupported","mismatch"].includes(e.message)?e.message:"failed"}
function fail(e){if(e.name!=="AbortError"){record("error",errorKey(e));status(errorKey(e))}}
async function exclusive(fn,onError=fail){if(busy||repoUI?.saving)return;busy=true;for(const id of ["signin","choose","restore","repositoryChoose"])$(id).disabled=true;document.querySelectorAll(".logout").forEach(b=>b.disabled=true);try{await fn()}catch(e){onError(e)}finally{busy=false;for(const id of ["signin","choose","restore","repositoryChoose"])$(id).disabled=false;document.querySelectorAll(".logout").forEach(b=>b.disabled=false)}}
const loadPending=Promise.resolve().then(()=>pendingRoot()).then(h=>{if(!pending&&h){pending=h;refreshRepository()}}).catch(()=>{});
async function ready(h){root=h;capabilities=await probeManagement(h);record("storage","storage_management_probe",{ok:capabilities.create&&capabilities.read&&capabilities.update&&capabilities.deleteFile&&capabilities.deleteDirectory,...capabilities});record("ui","storage_bound");page("home");refreshRepository();if(repoUI)await repoUI.load(h,user.sub);if(!(capabilities.create&&capabilities.read&&capabilities.update&&capabilities.deleteFile&&capabilities.deleteDirectory))status("managementPermission")}
async function activate(h,create){await bindRoot(h,user.sub,create);if(pending){pending=null;try{await clearPendingRoot()}catch{}}repositoryStatus();await ready(h)}
$("signin").onclick=()=>exclusive(async()=>{user=await signIn();startJournal(user.sub);record("http","google_userinfo",{status:user.httpStatus,ok:true});await loadPending;$("account").textContent=user.email;page("setup");if(!window.showDirectoryPicker){status("unsupported");return}root=await savedRoot(user.sub);const candidate=pending||root;$("restore").hidden=!candidate;if(candidate&&await candidate.queryPermission({mode:"readwrite"})==="granted"){await activate(candidate,Boolean(pending))}});
$("choose").onclick=()=>exclusive(async()=>{if(user)await activate(await chooseRoot(),true)});
$("restore").onclick=()=>exclusive(async()=>{if(user&&(pending||root))await activate(pending||root,Boolean(pending))});
$("repositoryChoose").onclick=()=>exclusive(async()=>{const h=await chooseRoot();if(user){await activate(h,true);$("repositoryDialog").close()}else{await loadPending;await savePendingRoot(h);pending=h;repositoryStatus("pending");refreshRepository()}},e=>{if(e.name!=="AbortError")repositoryStatus(errorKey(e))});
document.querySelectorAll(".logout").forEach(b=>b.onclick=()=>{if(repoUI?.saving||journalClearing)return;record("ui","logout");stopJournal();menu(false);$("journalDialog").close();$("journalRows").replaceChildren();$("journalTotal").textContent="";if(repoUI)repoUI.clear();user=null;root=null;capabilities=null;$("account").textContent="";$("restore").hidden=true;repositoryStatus();page("login")});
// Optional initialization must never prevent core event registration.
try{initLanguage()}catch(e){console.error("Language initialization",e)}
try{initPalette()}catch(e){console.error("Palette initialization",e)}

// Whitelisted UI action identifiers only; no text input, filenames, tokens or coordinates.
const uiIds=new Set(["settings","language","palette","repository","journal","menuLogout","choose","restore","repositoryChoose","journalRefresh","journalExport"]);
document.addEventListener("click",e=>{const b=e.target.closest("button");if(b&&uiIds.has(b.id))record("ui",b.id);else if(b?.closest("#languages"))record("ui","language_select");else if(b?.classList.contains("close"))record("ui","dialog_close")},true);
for(const id of ["plane","hue"])$(id).addEventListener("pointerup",()=>record("ui","palette_change"));
document.addEventListener("localechange",()=>{if($("journalDialog").open)renderJournal()});
let journalClearing=false,journalViewEpoch=0;
async function renderJournal(){if(journalClearing)return;const epoch=++journalViewEpoch,current=user;if(!current)return;try{const {durationMs,rows}=await ownSummary();if(user!==current||epoch!==journalViewEpoch)return;$("journalTotal").textContent=t("usageTotal")+": "+Math.floor(durationMs/3600000)+"h "+Math.floor(durationMs/60000)%60+"m "+Math.floor(durationMs/1000)%60+"s";$("journalRows").replaceChildren();for(const r of rows.slice(-CORE.journal.maxView).reverse()){const tr=document.createElement("tr");for(const value of [r.ts,r.kind+" / "+r.event,r.kind==="http"?(r.status??"network error"):r.kind==="usage"?r.durationMs+" ms":r.kind==="storage"?(r.ok?"OK":"FAIL")+(r.errors?.length?" / "+r.errors.map(e=>e.code+" @ "+e.stage).join(", "):""):"—"]){const td=document.createElement("td");td.textContent=String(value);tr.append(td)}$("journalRows").append(tr)}}catch(e){if(user===current)$("journalTotal").textContent=t("failed")}}
$("journalRefresh").onclick=renderJournal;
$("journalClear").onclick=async()=>{if(!user||journalClearing||!window.confirm(t("journalClearWarning")))return;const current=user;journalClearing=true;++journalViewEpoch;for(const id of ["journalRefresh","journalExport","journalClear"])$(id).disabled=true;try{await clearOwnEvents();if(user!==current)return;$("journalRows").replaceChildren();$("journalTotal").textContent=t("usageTotal")+": 0h 0m 0s";$("journalClearStatus").textContent=t("journalCleared")}catch{if(user===current)$("journalClearStatus").textContent=t("journalClearFailed")}finally{journalClearing=false;for(const id of ["journalRefresh","journalExport","journalClear"])$(id).disabled=false}};
$("journalExport").onclick=async()=>{const current=user,epoch=journalViewEpoch;if(!current||journalClearing)return;try{const data=await ownSummary();if(user!==current||journalClearing||epoch!==journalViewEpoch)return;const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="cluster-note-activity.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){if(user===current)$("journalTotal").textContent=t("failed")}};

for(const id of ["rgbR","rgbG","rgbB"])$(id).addEventListener("change",()=>record("ui","palette_rgb_change"));

$("repoManage").onclick=()=>{menu(false);repoUI?.enterManage()};
repoUI=initRepositories({t,page,record,context:()=>({user,root,busy}),status});repoUI.route(document.body.dataset.page||"login");
