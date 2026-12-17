/* Logical UI navigation model: stable IDs, no physical directory assumptions.
 * Pure state transitions can be shared by table and card navigation.
 */
import {validatePlacementIndex} from "./repository-placement.js?v=0155";
import {logicalBreadcrumb} from "./repository-placement-navigation.js?v=0155";
const fail=code=>{throw Error(code)};
export function logicalNavigation(index,currentId=null){
 const byId=validatePlacementIndex(index);
 if(currentId!==null&&!byId.has(currentId))fail("placement_repository_not_found");
 const path=logicalBreadcrumb(index,currentId);
 return {currentId,path,children:index.entries.filter(x=>x.parentId===currentId).map(x=>x.id)};
}
export function enterLogicalRepository(index,currentId,id){
 const state=logicalNavigation(index,currentId);
 if(!state.children.includes(id))fail("placement_navigation_not_child");
 return logicalNavigation(index,id);
}
export function leaveLogicalRepository(index,currentId){
 const state=logicalNavigation(index,currentId);
 if(!state.path.length)return state;
 const byId=validatePlacementIndex(index);
 return logicalNavigation(index,byId.get(currentId).parentId);
}
export function restoreLogicalNavigation(index,savedPath){
 if(!Array.isArray(savedPath))fail("placement_navigation_invalid");
 let state=logicalNavigation(index);
 for(const id of savedPath)state=enterLogicalRepository(index,state.currentId,id);
 return state;
}
