import {CORE} from "../linkcore.js?v=0122";
const C=CORE.adminLogs;
export function createAccountLists({call,t,active}){
 const $=id=>document.getElementById(id),d=$("accountListDialog"),rows=$("accountListRows"),filter=$("accountListFilter"),search=$("accountListSearch"),more=$("accountListMore"),status=$("accountListNotice");
 let list="members",cursor=null,generation=0,busy=false,timer=null;
 const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=String(value);return n};
 function label(){const key=list==="members"?"membersList":"blockedList";$("accountListHeading").textContent=t(key);filter.options[0].dataset.t=key;filter.options[0].textContent=t(key)}
 function stop(){generation++;clearTimeout(timer);busy=false;cursor=null;rows.replaceChildren();if(d.open)d.close()}
 async function load(append=false){if(!active()||!d.open||append&&busy)return;const g=++generation;busy=true;more.disabled=true;status.textContent="";if(!append){cursor=null;rows.replaceChildren()}try{
 const q=new URLSearchParams({list:filter.value==="all"?"all":list,q:search.value});if(cursor)q.set("cursor",cursor);const v=await call("/admin/accounts?"+q);if(g!==generation||!active()||!d.open)return;cursor=v.cursor;
 for(const u of v.rows){const row=el("div"),info=el("div"),name=el("strong",u.name||u.id),id=el("small",u.id),state=el("small",u.blacklisted_at?t("accountBlocked"):u.member_since?t("accountActive"):"—"),button=el("button",t((list==="members"?u.member_since:u.blacklisted_at)?"accountRemove":"accountAdd"));row.className="accountListRow";info.append(name,id,state);button.type="button";button.onclick=async()=>{if(!active()||busy||!d.open||!confirm(t("accountChangeConfirm")))return;button.disabled=true;try{await call("/admin/accounts","PUT",{id:u.id,list,enabled:!(list==="members"?u.member_since:u.blacklisted_at)});if(d.open&&active())await load()}catch(e){if(d.open)status.textContent=e.message}finally{button.disabled=false}};row.append(info,button);rows.append(row)}
 if(!rows.childElementCount)rows.append(el("p",t("empty")));more.hidden=!cursor;
 }catch(e){if(g===generation)status.textContent=e.message}finally{if(g===generation){busy=false;more.disabled=false}}}
 function open(next){stop();list=next;filter.value="selected";search.value="";label();d.showModal();void load()}
 $("manageMembers").onclick=()=>open("members");$("manageBlocked").onclick=()=>open("blocked");$("accountListClose").onclick=stop;d.addEventListener("close",()=>{if(!d.open){generation++;clearTimeout(timer)}});filter.onchange=()=>void load();search.maxLength=C.queryMax;search.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>void load(),C.searchDebounceMs)};more.onclick=()=>void load(true);
 return {stop,localize(){label();if(d.open)void load()}};
}
