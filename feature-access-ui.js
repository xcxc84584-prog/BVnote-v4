import {CORE} from "./linkcore.js?v=0128";
import {beginInteraction,finishInteraction} from "./foreground-performance.js?v=0128";
const E=CORE.features.events;
let popup=null;
export function showFeatureRestriction({t,record,reason,feature}){
 if(popup?.open)return;
 const d=document.createElement("dialog"),title=document.createElement("h2"),message=document.createElement("p"),icon=document.createElement("div"),ok=document.createElement("button"),close=document.createElement("button");
 d.className="agentConfirmDialog featureRestrictionDialog";d.setAttribute("aria-labelledby","featureRestrictionTitle");d.setAttribute("aria-describedby","featureRestrictionMessage");title.id="featureRestrictionTitle";message.id="featureRestrictionMessage";ok.autofocus=true;
 const member=reason==="member_required",unavailable=reason==="account_check_failed",blocked=reason==="account_blocked";
 const heading=unavailable?"featureCheckTitle":blocked?"accountDisabled":member?"featureMemberTitle":"featureUnavailableTitle",body=unavailable?"accountCheckFailed":blocked?"accountDisabled":member?"featureMemberBody":reason==="developer_required"?"featureDeveloperBody":"featureDisabledBody";
 icon.className="featureRestrictionIcon";icon.setAttribute("aria-hidden","true");icon.innerHTML=member?'<svg viewBox="0 0 48 48"><path d="M7 14l9 9 8-13 8 13 9-9-5 21H12Z M13 40h22"/></svg>':'<svg viewBox="0 0 48 48"><rect x="11" y="21" width="26" height="20" rx="4"/><path d="M17 21v-6a7 7 0 0 1 14 0v6M24 29v5"/></svg>';
 ok.type=close.type="button";ok.className="featureRestrictionOK";close.className="featureRestrictionClose";close.textContent="×";ok.onclick=close.onclick=()=>d.close();
 const paint=()=>{title.textContent=t(heading);message.textContent=t(body);ok.textContent=t("agentConfirmAction");close.setAttribute("aria-label",t("close"))};paint();
 d.append(close,icon,title,message,ok);document.body.append(d);popup=d;const chain=beginInteraction(record,E.popup);record("ui",E.denied,{chainId:chain.chainId,feature,reason,ok:false});
 document.addEventListener("localechange",paint);d.addEventListener("close",()=>{document.removeEventListener("localechange",paint);if(popup===d)popup=null;d.remove();record("ui",E.dismiss,{chainId:chain.chainId,feature,ok:true});finishInteraction(record,chain)},{once:true});
 try{d.showModal()}catch{document.removeEventListener("localechange",paint);popup=null;d.remove();finishInteraction(record,chain,"error")}
}
