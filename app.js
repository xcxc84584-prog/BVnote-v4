import {initPerformanceSettings} from "./performance-settings.js?v=0066";
import {connectRemote,restoreRemote,beginRemote,endRemote,revokeRemote,clearRemote,remoteEnabled,setRemoteEnabled,remoteConnected} from "./journal-sync.js?v=0066";
import {createRepoAttention} from "./repo-attention.js?v=0066";
import {createAttention} from "./attention.js?v=0066";
import {CORE} from "./linkcore.js?v=0066";
import {initLanguage,t} from "./language.js?v=0066";
import {initPalette} from "./palette.js?v=0066";
import {currentBrowser,externalBrowserUrl,compatibilityEvent,takeCompatibilityEvents} from "./browser-compat.js?v=0066";
import {signIn,rememberLocalSession,forgetLocalSession,restoreLocalSession} from "./auth.js?v=0066";
import {savedRoot,bindRoot,chooseRoot,pendingRoot,savePendingRoot,clearPendingRoot,probeManagement} from "./storage.js?v=0066";
import {startJournal,stopJournal,record,ownSummary,clearOwnEvents,loggedFetch} from "./journal.js?v=0066";
import {installNativeBack} from "./native-back.js?v=0066";
import {initRepositories} from "./repository-ui.js?v=0066";
const $=id=>document.getElementById(id);
// Sticky toolbars must sit below the actual responsive header height.
const appHeader=document.querySelector("header");
function syncHeaderHeight(){document.documentElement.style.setProperty("--app-header-height",appHeader.getBoundingClientRect().height+"px")}
syncHeaderHeight();
if(typeof ResizeObserver==="function"){const headerObserver=new ResizeObserver(syncHeaderHeight);headerObserver.observe(appHeader)}
window.addEventListener("resize",syncHeaderHeight);

const attention=createAttention(()=>localStorage);
function refreshLoginAttention(){const login=document.body.dataset.page==="login";for(const id of ["settings","language"])$(id).classList.toggle("attention",login&&!attention.seen(id))}
function dismissAttention(id){attention.dismiss(id);$(id).classList.remove("attention")}
const repoAttention=createRepoAttention({paint:on=>$("repoAdd").classList.toggle("attention",on)});
document.title=CORE.name;document.querySelectorAll("[data-brand]").forEach(e=>e.textContent=CORE.name);
$("version").textContent="v"+CORE.version;
let user=null,root=null,pending=null,capabilities=null,message="",repositoryMessage="",busy=false,repoUI=null;
const browserEnvironment=currentBrowser();let compatMessage="";const compat=$("browserCompat");compat.style.setProperty("--compat-gap",CORE.auth.compatGapPx+"px");compat.style.setProperty("--compat-width",CORE.auth.compatWidthPx+"px");compat.style.setProperty("--compat-icon",CORE.auth.compatIconPx+"px");function paintCompatibility(){const reason=browserEnvironment.reason;compat.hidden=!reason;$("signin").hidden=!!reason;document.querySelector(".rememberDevice").hidden=!!reason;$("browserCompatReason").textContent=reason?t(({embedded:"browserEmbedded",storage:"browserStorage",insecure:"browserInsecure"})[reason]):"";$("browserExternal").hidden=reason!=="embedded";$("browserCompatStatus").textContent=compatMessage?t(compatMessage):""}function compatStatus(key){compatMessage=key;paintCompatibility()}function authDiagnostic(event){compatibilityEvent(event,browserEnvironment)}function drainAuthDiagnostics(){for(const row of takeCompatibilityEvents()){if(typeof row.event==="string"&&typeof row.environment==="string"&&/^[a-zA-Z0-9_]+$/.test(row.event)&&/^[a-zA-Z0-9_]+$/.test(row.environment))record("ui","auth:"+row.event+":"+row.environment,{diagnosticTs:row.ts})}}function manualLink(){const input=$("browserLink");input.value=externalBrowserUrl(location.href);input.hidden=false;input.focus();input.select();compatStatus("browserManual")} $("browserExternal").onclick=()=>{authDiagnostic("external_requested");if(browserEnvironment.embedded==="line"){const url=externalBrowserUrl(location.href);if(url!==location.href){try{location.assign(url);return}catch{}}}manualLink()};$("browserCopy").onclick=async()=>{authDiagnostic("copy_requested");try{await navigator.clipboard.writeText(externalBrowserUrl(location.href));compatStatus("browserCopied")}catch{manualLink()}};document.addEventListener("localechange",paintCompatibility);
function status(k=""){message=k;$("status").textContent=k?t(k):""}
function repositoryStatus(k=""){repositoryMessage=k;$("repositoryStatus").textContent=k?t(k):""}
function refreshRepository(){$("repositoryName").textContent=(user?root||pending:pending)?.name||t("unselected");repositoryStatus(repositoryMessage)}
document.addEventListener("localechange",()=>{status(message);refreshRepository()});
function page(id){repoUI?.beforeRoute?.(id);menu(false);repoMenu(false);if(id==="login")attention.enterLogin();document.body.dataset.page=id;refreshLoginAttention();$("menuLogout").hidden=!user;$("logoutSeparator").hidden=!user;$("journal").hidden=!user;$("performanceSettings").hidden=!user;$("feedback").hidden=!user;record("ui","route:"+id);for(const n of Object.values(CORE.routes))$(n).hidden=n!==id;status();if(repoUI)repoUI.route(id)}
function menu(open){if(open)repoMenu(false);$("menu").hidden=!open;$("settings").setAttribute("aria-expanded",String(open))}
function repoMenu(open){if(open){if($("repoAdd").hidden||$("repoAdd").disabled)return;repoUI?.syncMenuState();menu(false)}$("repoMenu").hidden=!open;$("repoAdd").setAttribute("aria-expanded",String(open))}
$("settings").onclick=()=>{if(document.body.dataset.page==="login")dismissAttention("settings");menu($("menu").hidden)};
$("repoAdd").onclick=()=>{if($("repoAdd").disabled||$("repoAdd").hidden)return;repoAttention.dismiss();repoMenu($("repoMenu").hidden)};
document.addEventListener("click",e=>{if(!e.target.closest("#menu,#settings"))menu(false);if(!e.target.closest("#repoMenu,#repoAdd"))repoMenu(false)});
document.addEventListener("keydown",e=>{const pairs=[["repoMenu","repoAdd"],["menu","settings"]];for(const [id,trigger] of pairs){const panel=$(id),button=$(trigger);if(panel.hidden)continue;const items=[...panel.querySelectorAll("button:not([hidden]):not(:disabled)")];if(e.key==="Escape"){e.preventDefault();menu(false);repoMenu(false);button.focus();return}if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)&&(panel.contains(document.activeElement)||document.activeElement===button)){e.preventDefault();const index=items.indexOf(document.activeElement),next=e.key==="Home"?0:e.key==="End"?items.length-1:e.key==="ArrowDown"?(index+1)%items.length:index<0?items.length-1:(index-1+items.length)%items.length;items[next]?.focus();return}}});
document.addEventListener("focusin",e=>{if(!e.target.closest("#menu,#settings"))menu(false);if(!e.target.closest("#repoMenu,#repoAdd"))repoMenu(false)});
for(const n of ["language","palette","repository","journal"])$(n).onclick=()=>{if(n==="language"&&document.body.dataset.page==="login")dismissAttention("language");menu(false);if(n==="repository")refreshRepository();if(n==="journal"){$("journalClearStatus").textContent="";$("remoteSync").checked=remoteEnabled(user.sub);$("remoteStatus").textContent=remoteEnabled(user.sub)&&!remoteConnected(user.sub)?t("remoteReauth"):"";renderJournal()}$(n+"Dialog").showModal()};
document.querySelectorAll("dialog .close").forEach(b=>b.onclick=()=>b.closest("dialog").close());
document.querySelectorAll("dialog").forEach(d=>{let outside=false;d.addEventListener("pointerdown",e=>{const r=d.getBoundingClientRect();outside=e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)});d.addEventListener("click",e=>{if(outside&&e.target===d&&!(d.id==="feedbackDialog"&&feedbackBusy))d.close();outside=false})});
function errorKey(e){return e.name==="NotAllowedError"?"managementPermission":["config","unsupported","mismatch","authTimeout","authPopupClosed","authPopupBlocked","authFailed"].includes(e.message)?e.message:"failed"}
function fail(e){if(e.name!=="AbortError"){record("error",errorKey(e));status(errorKey(e))}}
async function exclusive(fn,onError=fail){if(busy||repoUI?.saving)return;busy=true;for(const id of ["signin","choose","restore","repositoryChoose"])$(id).disabled=true;document.querySelectorAll(".logout").forEach(b=>b.disabled=true);try{await fn()}catch(e){onError(e)}finally{busy=false;repoUI?.syncMenuState();for(const id of ["signin","choose","restore","repositoryChoose"])$(id).disabled=false;document.querySelectorAll(".logout").forEach(b=>b.disabled=false)}}
const loadPending=Promise.resolve().then(()=>pendingRoot()).then(h=>{if(!pending&&h){pending=h;refreshRepository()}}).catch(()=>{});
async function ready(h){root=h;capabilities=await probeManagement(h);record("storage","storage_management_probe",{ok:capabilities.create&&capabilities.read&&capabilities.update&&capabilities.deleteFile&&capabilities.deleteDirectory,...capabilities});record("ui","storage_bound");page("home");refreshRepository();if(repoUI)await repoUI.load(h,user.sub);if(!(capabilities.create&&capabilities.read&&capabilities.update&&capabilities.deleteFile&&capabilities.deleteDirectory))status("managementPermission")}
async function activate(h,create){await bindRoot(h,user.sub,create);if(pending){pending=null;try{await clearPendingRoot()}catch{}}repositoryStatus();await ready(h)}
async function enterSession(profile){user=profile;startJournal(user.sub);record("ui","auth:environment:"+(browserEnvironment.embedded||browserEnvironment.reason||"supported"));drainAuthDiagnostics();if(profile.localSession)restoreRemote(user.sub);beginRemote(user.sub);if(profile.localSession)record("session","local_restore");else record("http","google_userinfo",{status:user.httpStatus,ok:true});await loadPending;$("account").textContent=user.email;page("setup");if(!window.showDirectoryPicker){status("unsupported");return}root=await savedRoot(user.sub);const candidate=profile.localSession?root:(pending||root);$("restore").hidden=!candidate;if(candidate&&await candidate.queryPermission({mode:"readwrite"})==="granted"){await activate(candidate,!profile.localSession&&Boolean(pending))}}
$("signin").onclick=()=>{if(browserEnvironment.reason){paintCompatibility();return}return exclusive(async()=>{authDiagnostic("signin_requested");const profile=await signIn();authDiagnostic("signin_success");if(remoteEnabled(profile.sub))void connectRemote(profile,$("rememberDevice").checked);else revokeRemote(profile.sub);delete profile.accessToken;try{if($("rememberDevice").checked)rememberLocalSession(profile);else forgetLocalSession()}catch{status("sessionSaveFailed")}await enterSession(profile)},e=>{authDiagnostic(errorKey(e));fail(e)})};
$("choose").onclick=()=>exclusive(async()=>{if(user)await activate(await chooseRoot(),true)});
$("restore").onclick=()=>exclusive(async()=>{if(user&&(user.localSession?root:(pending||root)))await activate(user.localSession?root:(pending||root),!user.localSession&&Boolean(pending))});
$("repositoryChoose").onclick=()=>exclusive(async()=>{const h=await chooseRoot();if(user){await activate(h,true);$("repositoryDialog").close()}else{await loadPending;await savePendingRoot(h);pending=h;repositoryStatus("pending");refreshRepository()}},e=>{if(e.name!=="AbortError")repositoryStatus(errorKey(e))});
document.querySelectorAll(".logout").forEach(b=>b.onclick=()=>{if(repoUI?.saving||journalClearing)return;try{forgetLocalSession()}catch{status("sessionSaveFailed");return}record("ui","logout");stopJournal();endRemote();feedbackEpoch++;feedbackSession=null;feedbackRequestId=null;feedbackRating=0;$("feedbackDialog").close();$("feedbackForm").reset();menu(false);$("journalDialog").close();$("journalRows").replaceChildren();$("journalTotal").textContent="";if(repoUI)repoUI.clear();user=null;root=null;capabilities=null;$("account").textContent="";$("restore").hidden=true;repositoryStatus();page("login")});
// Optional initialization must never prevent core event registration.
try{initLanguage()}catch(e){console.error("Language initialization",e)}
try{initPalette()}catch(e){console.error("Palette initialization",e)}

// Whitelisted UI action identifiers only; no text input, filenames, tokens or coordinates.
const uiIds=new Set(["settings","language","palette","repository","journal","feedback","menuLogout","choose","restore","repositoryChoose","journalRefresh","journalExport"]);
document.addEventListener("click",e=>{const b=e.target.closest("button");if(b&&uiIds.has(b.id))record("ui",b.id);else if(b?.closest("#languages"))record("ui","language_select");else if(b?.classList.contains("close"))record("ui","dialog_close")},true);
for(const id of ["plane","hue"])$(id).addEventListener("pointerup",()=>record("ui","palette_change"));
document.addEventListener("localechange",()=>{if($("journalDialog").open)renderJournal()});
let journalClearing=false,journalViewEpoch=0;
async function renderJournal(){if(journalClearing)return;const epoch=++journalViewEpoch,current=user;if(!current)return;try{const {durationMs,rows}=await ownSummary();if(user!==current||epoch!==journalViewEpoch)return;$("journalTotal").textContent=t("usageTotal")+": "+Math.floor(durationMs/3600000)+"h "+Math.floor(durationMs/60000)%60+"m "+Math.floor(durationMs/1000)%60+"s";$("journalRows").replaceChildren();for(const r of rows.slice(-CORE.journal.maxView).reverse()){const tr=document.createElement("tr");for(const value of [r.ts,r.kind+" / "+r.event,r.kind==="http"?(r.status??"network error"):r.kind==="usage"?r.durationMs+" ms":r.kind==="storage"?(r.ok?"OK":"FAIL")+(r.errors?.length?" / "+r.errors.map(e=>e.code+" @ "+e.stage).join(", "):""):"—"]){const td=document.createElement("td");td.textContent=String(value);tr.append(td)}$("journalRows").append(tr)}}catch(e){if(user===current)$("journalTotal").textContent=t("failed")}}
$("journalRefresh").onclick=renderJournal;
$("journalClear").onclick=async()=>{if(!user||journalClearing||!window.confirm(t("journalClearWarning")))return;const current=user;journalClearing=true;++journalViewEpoch;for(const id of ["journalRefresh","journalExport","journalClear"])$(id).disabled=true;try{await clearRemote(current.sub);await clearOwnEvents();if(user!==current)return;$("journalRows").replaceChildren();$("journalTotal").textContent=t("usageTotal")+": 0h 0m 0s";$("journalClearStatus").textContent=t("journalCleared")}catch{if(user===current)$("journalClearStatus").textContent=t("journalClearFailed")}finally{journalClearing=false;for(const id of ["journalRefresh","journalExport","journalClear"])$(id).disabled=false}};
$("journalExport").onclick=async()=>{const current=user,epoch=journalViewEpoch;if(!current||journalClearing)return;try{const data=await ownSummary();if(user!==current||journalClearing||epoch!==journalViewEpoch)return;const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));const link=document.createElement("a");link.href=url;link.download="cluster-note-activity.json";link.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}catch(e){if(user===current)$("journalTotal").textContent=t("failed")}};

for(const id of ["rgbR","rgbG","rgbB"])$(id).addEventListener("change",()=>record("ui","palette_rgb_change"));

$("repoMenuCreate").onclick=()=>{repoMenu(false);repoUI?.openCreate()};
$("repoMenuRefresh").onclick=()=>{repoMenu(false);void repoUI?.refresh()};
for(const [id,mode] of [["repoMenuDelete","delete"],["repoMenuEdit","edit"],["repoMenuMove","move"]])$(id).onclick=()=>{repoMenu(false);repoUI?.enterManage(mode)};

repoUI=initRepositories({t,page,record,context:()=>({user,root,busy}),status,repoAttention});page("login");
const nativeBack=installNativeBack(window,()=>{if(!user)return false;const dialog=[...document.querySelectorAll("dialog[open]")].at(-1);if(dialog){const event=new Event("cancel",{cancelable:true});if(dialog.dispatchEvent(event))dialog.close();return true}if(! $("menu").hidden||!$("repoMenu").hidden){menu(false);repoMenu(false);return true}if(repoUI.closeWorkspaceMenu())return true;return repoUI.back()});
document.addEventListener("click",()=>{if(user&&document.body.dataset.page!=="login")nativeBack.arm()},{capture:true});
paintCompatibility();if(browserEnvironment.reason)authDiagnostic("environment_blocked");else{const remembered=restoreLocalSession();if(remembered)exclusive(()=>enterSession(remembered))}
window.addEventListener("storage",e=>{if(e.key===CORE.keys.session&&user?.localSession){const current=restoreLocalSession();if(!current||current.sub!==user.sub)location.reload()}});

window.addEventListener("pageshow",e=>{if(e.persisted&&document.body.dataset.page==="login"){attention.enterLogin();refreshLoginAttention()}});

$("remoteSync").onchange=()=>{if(!user)return;try{setRemoteEnabled(user.sub,$("remoteSync").checked);$("remoteStatus").textContent=$("remoteSync").checked&&!remoteConnected(user.sub)?t("remoteReauth"):"";}catch{$("remoteSync").checked=remoteEnabled(user.sub);$("remoteStatus").textContent=t("failed")}};

const feedbackConfig=CORE.feedback;let feedbackSession=null,feedbackEpoch=0,feedbackRating=0,feedbackRequestId=null,feedbackBusy=false,feedbackMessage="";
async function authorizeFeedback(profile){const epoch=feedbackEpoch;try{const response=await loggedFetch("feedback.auth",CORE.apiOrigin+"/auth/user",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accessToken:profile.accessToken,remember:false})});if(!response.ok)return;const data=await response.json();if(epoch===feedbackEpoch&&data.sub===profile.sub)feedbackSession={sub:data.sub,token:data.token}}catch{}}
function feedbackStatus(key=""){feedbackMessage=key;$("feedbackStatus").textContent=key?t(key):""}
function paintFeedback(){for(const b of $("feedbackStars").children){const value=Number(b.dataset.rating);b.textContent=value<=feedbackRating?"★":"☆";b.setAttribute("aria-pressed",String(value===feedbackRating));b.setAttribute("aria-label",t("feedbackRating")+" "+value)}}
for(let n=feedbackConfig.ratingMin;n<=feedbackConfig.ratingMax;n++){const b=document.createElement("button");b.type="button";b.dataset.rating=n;b.onclick=()=>{feedbackRating=n;feedbackRequestId=null;paintFeedback()};$("feedbackStars").append(b)}
$("feedbackSubject").maxLength=feedbackConfig.subjectMax;$("feedbackContent").maxLength=feedbackConfig.contentMax;
$("feedbackForm").addEventListener("input",()=>{feedbackRequestId=null});
$("feedback").onclick=()=>{if(!user||feedbackBusy)return;menu(false);feedbackStatus();paintFeedback();$("feedbackDialog").showModal()};
$("feedbackCancel").onclick=()=>$("feedbackDialog").close();
$("feedbackDialog").addEventListener("cancel",e=>{if(feedbackBusy)e.preventDefault()});
document.addEventListener("localechange",()=>{paintFeedback();feedbackStatus(feedbackMessage)});
$("feedbackForm").onsubmit=async e=>{e.preventDefault();if(!user||feedbackBusy)return;const current=user,epoch=feedbackEpoch,subject=$("feedbackSubject").value.trim(),content=$("feedbackContent").value.trim();if(!subject||!content||feedbackRating<feedbackConfig.ratingMin){feedbackStatus("feedbackFailed");return}feedbackBusy=true;for(const b of $("feedbackForm").querySelectorAll("button,input,textarea"))b.disabled=true;try{if(feedbackSession?.sub!==current.sub){const profile=await signIn();if(profile.sub!==current.sub)throw Error("feedbackReauth");await authorizeFeedback(profile)}if(epoch!==feedbackEpoch||user!==current)return;if(feedbackSession?.sub!==current.sub)throw Error("feedbackReauth");feedbackRequestId??=crypto.randomUUID();const response=await loggedFetch("feedback.submit",CORE.apiOrigin+"/user/feedback",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+feedbackSession.token},body:JSON.stringify({id:feedbackRequestId,rating:feedbackRating,subject,content})});if(epoch!==feedbackEpoch||user!==current)return;if(response.status===401){feedbackSession=null;throw Error("feedbackReauth")}if(!response.ok)throw Error("feedbackFailed");$("feedbackForm").reset();feedbackRating=0;feedbackRequestId=null;paintFeedback();$("feedbackDialog").close();status("feedbackSent")}catch(error){if(epoch===feedbackEpoch)feedbackStatus(error.message==="feedbackReauth"?"feedbackReauth":"feedbackFailed")}finally{feedbackBusy=false;for(const b of $("feedbackForm").querySelectorAll("button,input,textarea"))b.disabled=false}};

initPerformanceSettings({record,openMenu:menu});
