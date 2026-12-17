import {CORE} from "./linkcore.js?v=0156";
export function featureDenial(feature,account){
 const level=CORE.features.access[feature],L=CORE.features.levels;
 if(account?.blocked===true)return "account_blocked";
 if(account?.visitor&&feature!=="study")return "feature_disabled";
 if(!account||!level||level===L.DISABLED)return "feature_disabled";
 if(level===L.MEMBER&&account.member!==true)return "member_required";
 if(level===L.DEVELOPER&&account.developer!==true)return "developer_required";
 return null;
}
export function featureAllowed(feature,account){return featureDenial(feature,account)===null}
