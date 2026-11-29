import {CORE} from "./linkcore.js";
import {initLanguage,t} from "./language.js";
import {initPalette} from "./palette.js";
import {signIn} from "./auth.js";
import {savedRoot,bindRoot,chooseRoot,pendingRoot,savePendingRoot,clearPendingRoot} from "./storage.js";
const $=id=>document.getElementById(id);
document.title=CORE.name;document.querySelectorAll("[data-brand]").forEach(e=>e.textContent=CORE.name);
$("version").textContent="v"+CORE.version;
let user=null,root=null,pending=null,message="",repositoryMessage="",busy=false;
function status(k=""){message=k;$("status").textContent=k?t(k):""}
function repositoryStatus(k=""){repositoryMessage=k;$("repositoryStatus").textContent=k?t(k):""}
function refreshRepository(){$("repositoryName").textContent=(user?root||pending:pending)?.name||t("unselected");repositoryStatus(repositoryMessage)}
document.addEventListener("localechange",()=>{status(message);refreshRepository()});
function page(id){for(const n of Object.values(CORE.routes))$(n).hidden=n!==id;status()}
function menu(open){$("menu").hidden=!open;$("settings").setAttribute("aria-expanded",String(open))}
$("settings").onclick=()=>menu($("menu").hidden);
document.addEventListener("click",e=>{if(!e.target.closest("#menu,#settings"))menu(false)});
document.addEventListener("keydown",e=>{if(e.key==="Escape")menu(false)});
for(const n of ["language","palette","repository"])$(n).onclick=()=>{menu(false);if(n==="repository")refreshRepository();$(n+"Dialog").showModal()};
document.querySelectorAll("dialog .close").forEach(b=>b.onclick=()=>b.closest("dialog").close());
document.querySelectorAll("dialog").forEach(d=>{let outside=false;d.addEventListener("pointerdown",e=>{const r=d.getBoundingClientRect();outside=e.target===d&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)});d.addEventListener("click",e=>{if(outside&&e.target===d)d.close();outside=false})});
function errorKey(e){return ["config","unsupported","mismatch"].includes(e.message)?e.message:"failed"}
function fail(e){if(e.name!=="AbortError")status(errorKey(e))}
async function exclusive(fn,onError=fail){if(busy)return;busy=true;for(const id of ["signin","choose","restore","repositoryChoose"])$(id).disabled=true;document.querySelectorAll(".logout").forEach(b=>b.disabled=true);try{await fn()}catch(e){onError(e)}finally{busy=false;for(const id of ["signin","choose","restore","repositoryChoose"])$(id).disabled=false;document.querySelectorAll(".logout").forEach(b=>b.disabled=false)}}
const loadPending=Promise.resolve().then(()=>pendingRoot()).then(h=>{if(!pending&&h){pending=h;refreshRepository()}}).catch(()=>{});
function ready(h){root=h;$("folder").textContent=h.name;page("home");refreshRepository()}
async function activate(h,create){await bindRoot(h,user.sub,create);if(pending){pending=null;try{await clearPendingRoot()}catch{}}repositoryStatus();ready(h)}
$("signin").onclick=()=>exclusive(async()=>{user=await signIn();await loadPending;$("account").textContent=user.email;page("setup");if(!window.showDirectoryPicker){status("unsupported");return}root=await savedRoot(user.sub);const candidate=pending||root;$("restore").hidden=!candidate;if(candidate&&await candidate.queryPermission({mode:"readwrite"})==="granted"){await activate(candidate,Boolean(pending))}});
$("choose").onclick=()=>exclusive(async()=>{if(user)await activate(await chooseRoot(),true)});
$("restore").onclick=()=>exclusive(async()=>{if(user&&(pending||root))await activate(pending||root,Boolean(pending))});
$("repositoryChoose").onclick=()=>exclusive(async()=>{const h=await chooseRoot();if(user){await activate(h,true);$("repositoryDialog").close()}else{await loadPending;await savePendingRoot(h);pending=h;repositoryStatus("pending");refreshRepository()}},e=>{if(e.name!=="AbortError")repositoryStatus(errorKey(e))});
document.querySelectorAll(".logout").forEach(b=>b.onclick=()=>{user=null;root=null;$("account").textContent="";$("folder").textContent="";$("restore").hidden=true;repositoryStatus();page("login")});
// Optional initialization must never prevent core event registration.
try{initLanguage()}catch(e){console.error("Language initialization",e)}
try{initPalette()}catch(e){console.error("Palette initialization",e)}
