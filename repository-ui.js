import {readPlacement} from "./repository-placement-store.js?v=0155";
import {readLogicalRepositoryView,logicalWorkspaceDirectory} from "./repositories.js?v=0155";
import {prepareLogicalMove,commitLogicalMove} from "./repository-placement-ui-move.js?v=0155";
import {directoryView} from "./unified-directory.js?v=0155";
export function orderRepositoryHeader(settings,add,agent,root,back){
 const header=settings.parentNode;
 for(const node of [back,root,agent,add,settings])header.append(node);
}
import {foregroundGuard,beginInteraction,observeFrame,prefetchLimit,sameBranchRows,effectiveRenderLevel,finishInteraction} from "./foreground-performance.js?v=0155";
import {readNavigation,writeNavigation} from "./navigation-state.js?v=0155";
import {readBranchIndex,boundedIndexRead} from "./repository-branch-index.js?v=0155";
import {performanceController} from "./performance-controller.js?v=0155";
import {perf} from "./performance-monitor.js?v=0155";
import {PriorityScheduler} from "./priority-scheduler.js?v=0155";
import {initWorkspace,operationProgress,createAppLoadingScreen} from "./workspace.js?v=0155";
import {scrollY,scrollTo,viewportBottom,dockScrollHost} from "./agent-workspace/dock-scroll.js?v=0155";
import {registeredStorageDescriptor} from "./storage-provider.js?v=0155";
import {CORE} from "./linkcore.js?v=0155";
import {workspaceDirectory,listRepositories,createRepository,updateRepository,deleteRepositories,saveRepositoryOrder,loadRepositoryAvatar,childRepositoryScope,listChildRepositories,repositoryRoot,repositoryStorageIdentity,refreshBranchIndex,recoverRepositoryMoves} from "./repositories.js?v=0155";
import {errorCode} from "./task-scheduler.js?v=0155";
import {initTableDirectory} from "./table-directory-ui.js?v=0155";
import {directoryNode,directoryPage,invalidateDirectory,directoryRootMatches,directorySelectionIds} from "./table-directory-index.js?v=0155";
import {ensureTableDirectory,deleteTableRepositories,moveTableRepositories,moveRepositoriesInto} from "./repositories.js?v=0155";
import {createRepositoryMoveDialog} from "./repository-move-ui.js?v=0155";
import {RepositoryTree,viewportRange} from "./repository-tree.js?v=0155";
export function initRepositories({t,page,record,context:baseContext,authorizeStudy,status,repoAttention,agentStorage,getLocalWorkspace=()=>null,protectCloudDelete=()=>false,authorizeRelocation=async()=>!protectCloudDelete(),onRecoveryRequired=()=>{}}){
 const $=id=>document.getElementById(id),cfg=CORE.repositories;
 let rows=[],loaded=false,generation=0,selected=null,icon=cfg.icons[0],avatar=null,urls=[],saving=false,img=null,zoom=1,dx=0,dy=0,drag=null,createError="",mode="",picks=new Set(),editing=null,notice="",hold=null,dragging=false,drop=null,details="",nodes=new Map(),pictureCache=new WeakMap(),dateLocale="",dateFormatter=null,tree=new RepositoryTree(),filtered=null,frame=0,avatarPending=new Map(),avatarCache=new Map(),keepAvatar=false,movePending=null,moveTimer=null,moveFirst=0,moveWriting=false,moveCompletion=null;
 const branchScheduler=new PriorityScheduler(Math.min(cfg.explorer.readParallel,performanceController.config.parallel));performanceController.subscribe(c=>branchScheduler.configure(Math.min(cfg.explorer.readParallel,c.parallel)));let directoryY=0;let scope=null,parents=[],navigating=false,explorerEpoch=0,expanded=new Set(),branches=new Map(),explorerOwner="",explorerReturn=null;
 let view=null,cardNest="",cardParent=null,studyAncestors=[],nestedMap=false;
 const moveDialog=createRepositoryMoveDialog(t);
 const mapRow=r=>!!r&&(r.repositoryType==="Map"||!!view?.ids.has(r.id));
 const T=cfg.form.types,M=cfg.form.typeMenu,type=document.createElement("div"),typeButton=document.createElement("button"),typeMenu=document.createElement("div"),typeLabel=document.createElement("span");
 type.id="repoTypeWrap";type.hidden=true;typeButton.id="repoType";typeButton.type="button";typeButton.dataset.label="tableType";typeButton.setAttribute("aria-haspopup","menu");typeButton.setAttribute("aria-expanded","false");typeButton.setAttribute("aria-controls","repoTypeMenu");
 typeMenu.id="repoTypeMenu";typeMenu.hidden=true;typeMenu.setAttribute("role","menu");
 type.style.setProperty("--type-radius",M.radiusPx+"px");type.style.setProperty("--type-padding",M.paddingPx+"px");type.style.setProperty("--type-row",M.rowPx+"px");
 typeButton.append(typeLabel);typeButton.insertAdjacentHTML("beforeend",'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>');
 type.append(typeButton,typeMenu);$("repoName").before(type);
 let typeValue=T.chat;
 const options=Object.values(T).map(value=>{const b=document.createElement("button");b.type="button";b.setAttribute("role","menuitemradio");b.dataset.value=value;b.textContent=value;b.onclick=()=>{const chain=beginInteraction(record,M.events.select);typeValue=value;paintType();closeType(true);record("ui",M.events.select,{chainId:chain.chainId,repositoryType:value,ok:true});observeFrame(record,chain,()=>!type.hidden);finishInteraction(record,chain)};typeMenu.append(b);return b});
 function paintType(){typeLabel.textContent=typeValue;typeButton.setAttribute("aria-label",t("tableType")+": "+typeValue);typeMenu.setAttribute("aria-label",t("tableType"));for(const b of options)b.setAttribute("aria-checked",String(b.dataset.value===typeValue))}
 function closeType(focus=false){typeMenu.hidden=true;typeButton.setAttribute("aria-expanded","false");if(focus&&!type.hidden)typeButton.focus()}
 function openType(){if(type.hidden||saving)return;const chain=beginInteraction(record,M.events.open);typeMenu.hidden=false;typeButton.setAttribute("aria-expanded","true");options.find(b=>b.dataset.value===typeValue)?.focus();observeFrame(record,chain,()=>!typeMenu.hidden);finishInteraction(record,chain)}
 typeButton.onclick=()=>typeMenu.hidden?openType():closeType(true);
 typeButton.onkeydown=e=>{if(["ArrowDown","ArrowUp"].includes(e.key)){e.preventDefault();openType()}};
 typeMenu.onkeydown=e=>{const i=options.indexOf(document.activeElement);if(e.key==="Escape"){e.preventDefault();e.stopPropagation();closeType(true)}else if(["ArrowDown","ArrowUp","Home","End"].includes(e.key)){e.preventDefault();options[e.key==="Home"?0:e.key==="End"?options.length-1:(i+(e.key==="ArrowDown"?1:-1)+options.length)%options.length].focus()}else if(e.key==="Tab")closeType()};
 document.addEventListener("pointerdown",e=>{if(!type.contains(e.target))closeType()});paintType();
 let study=null,map=null,studyRow=null,parkedMap=null,mapLoading=null;
 function mapProgress(cached,chain=beginInteraction(record,"repository_map_open")){
  mapLoading?.close();
  const started=chain.start,chainId=chain.chainId,dock=dockScrollHost(),screen=createAppLoadingScreen(t,"studyLoading",{dockScoped:true}),keys=["studyMapOpening","studyStageVerifyRepo","studyStageMapData","studyStageView"];
  let frame,closed=false,stage=0;
  const close=(outcome="cancelled")=>{if(closed)return;closed=true;cancelAnimationFrame(frame);screen.destroy();if(mapLoading===progress)mapLoading=null;finishInteraction(record,chain,outcome)};
  const progress={close,update(i){if(closed||i<=stage)return;stage=i;screen.update(i*25,keys[Math.min(i,keys.length-1)]);record("ui","repository_open_stage",{chainId,stage:i,durationMs:Math.round(performance.now()-started),repositoryType:"Map"})},ready(cacheHit,nodeId){
   if(closed)return;progress.update(4);
   frame=requestAnimationFrame(()=>{close("complete");record("ui","learning.map.ready",{chainId,nodeId,cacheHit,dock:!!dock,durationMs:Math.round(performance.now()-started)})});
  }};
  screen.update(0,keys[0]);screen.show();mapLoading=progress;observeFrame(record,chain,()=>!closed&&screen.dialog.open);
  return progress;
 }
 const context=()=>{const c=baseContext();return study?{...c,root:study}:view?.base===c.root&&c.mapAllowed?{...c,root:view.root}:c};
 const scopedContext=()=>{const c=context();return {...c,root:scope||c.root}};
 let tableMode=cfg.tableDirectory.defaultMode==="table";
 const tableCfg=cfg.tableDirectory;
 const table=initTableDirectory({mapRow,study:()=>!!study,t,record,ensure:(force,onProgress,signal)=>{const {root,user}=context();if(!root||!user)throw Error("mismatch");return ensureTableDirectory(root,user.sub,{force,onProgress,signal})},open:openTableChat,canNavigate:()=>!navBusy()&&!table.management,canManage:()=>!navBusy()&&!document.getElementById("repoCreateDialog").open,onMode:()=>{$("repoSearch").value="";render();studyHeader()},edit:editTableRow,remove:deleteTableRows,move:moveTableRows,reparent:moveTableInto,onNavigate:()=>{$("repoSearch").value="";scope=null;parents=[];selected=null;rows=[];syncMenuState()},onState:()=>{syncMenuState();syncTableAttention()}});
 function tablePreference(owner){try{const saved=localStorage.getItem(tableCfg.modeKey+"."+owner);return (saved==="card"||saved==="table"?saved:tableCfg.defaultMode)==="table"}catch{return tableCfg.defaultMode==="table"}}
 function saveTablePreference(owner){try{localStorage.setItem(tableCfg.modeKey+"."+owner,tableMode?"table":"card")}catch{}}
 function clearCardDirectory(){resetBranches();for(const n of nodes.values()){releasePicture(n.av);n.wrap.remove()}nodes.clear();avatarCache.clear();avatarPending.clear();rows=[];tree=new RepositoryTree();treeRows=rows;treeLength=0;filtered=null;flatRows=[];flatIndex.clear();topSpace.style.height=bottomSpace.style.height="0px"}
 async function tableScope(path=table.path){const {root,user}=context();if(!root||!user)throw Error("mismatch");if(!study&&await readPlacement(repositoryRoot(root),user.sub))throw Error("placement_table_scope_not_ready");let current=root;const frames=[];for(const part of path){const row=await directoryNode(repositoryStorageIdentity(root,user.sub),part.id,frames.map(f=>f.row.id).join("/"));if(!row)throw Error("repoInvalid");frames.push({scope:frames.length?current:null,row,rows:[],search:"",y:0});current=await childRepositoryScope(current,user.sub,part.id)}return {current,frames}}
 async function editTableRow(row){const token=generation,{user,root}=context(),target=await tableScope();if(token!==generation||!tableMode||table.management!=="edit"||context().user!==user||context().root!==root)throw Error("mismatch");scope=target.frames.length?target.current:null;parents=target.frames;openEdit(row)}
 async function deleteTableRows(selection,revision,chainId){if(protectCloudDelete())throw Error("cloudManualRestricted");const token=generation,{root,user}=context(),target=await tableScope();if(token!==generation||!tableMode||table.management!=="delete"||context().root!==root||context().user!==user)throw Error("mismatch");if(target.current.queryPermission&&await target.current.queryPermission({mode:"readwrite"})!=="granted"&&await target.current.requestPermission({mode:"readwrite"})!=="granted")throw new DOMException("Denied","NotAllowedError");if(protectCloudDelete()||token!==generation||context().root!==root||context().user!==user)throw Error("mismatch");const result=await deleteTableRepositories(target.current,user.sub,selection,revision);workspace.invalidate();record("storage","repository_batch_delete",{chainId,ok:!result.failed.length&&result.orderSaved,succeeded:result.deleted.length,failed:result.failed.length,orderSaved:result.orderSaved,errors:result.errors});return result}
 async function moveTableRows(ids,op,revision,chainId,method){const token=generation,{root,user}=context(),target=await tableScope();if(token!==generation||!tableMode||table.management!=="move"||context().root!==root||context().user!==user)throw Error("mismatch");await moveTableRepositories(target.current,user.sub,ids,op,revision);record("storage","repository_reorder",{chainId,ok:true,method,count:ids.length});return true}
 async function moveInto(root,user,parent,picked,revision,chainId,pathRows){
  const token=generation,base=baseContext().root,valid=()=>token===generation&&baseContext().root===base&&baseContext().user===user;
  if(!await authorizeRelocation())throw Error("cloudManualRestricted");
  const placementRoot=repositoryRoot(root);
  const placement=await readPlacement(placementRoot,user.sub);
  if(placement){
   // Logical placement is rooted at the account storage, never a physical
   // child scope. The selected source must belong to the current logical path.
   const sourceParentId=pathRows.length?pathRows.at(-1).id:null;
   const source=await readLogicalRepositoryView(placementRoot,user.sub,sourceParentId);
   const ids=revision===undefined?picked:await directorySelectionIds(repositoryStorageIdentity(root,user.sub),pathRows.map(r=>r.id).join("/"),picked,revision);
   const selectedRows=source.rows.filter(row=>ids.includes(row.id));
   if(!valid()||selectedRows.length!==ids.length||!ids.length||mapRow(parent))throw Error("manageOrderChanged");
   const prepared=await prepareLogicalMove(placementRoot,user.sub,sourceParentId,parent.id,ids);
   const result=await moveDialog.show({path:[t("tableRoot"),...pathRows.map(r=>r.name),parent.name].join(" / "),rows:selectedRows},async(signal,onProgress)=>{
    if(!valid()||!await authorizeRelocation())throw Error("cloudManualRestricted");
    if(placementRoot.queryPermission&&await placementRoot.queryPermission({mode:"readwrite"})!=="granted"&&await placementRoot.requestPermission({mode:"readwrite"})!=="granted")throw new DOMException("Denied","NotAllowedError");
    signal?.throwIfAborted();
    onProgress({phase:"verify",done:0,total:1,detail:{stage:"verify"}});
    await commitLogicalMove(placementRoot,user.sub,prepared,{signal});
    onProgress({phase:"verify",done:1,total:1,detail:{stage:"verify"}});
    if(!valid())return;
    workspace.invalidate();resetBranches();
    record("storage","repository_reference_reparent",{chainId,ok:true,count:ids.length,revision:prepared.revision+1});
   });
   return result;
  }
  const siblings=await listRepositories(root,user.sub,false,{readOnly:true});
  const ids=revision===undefined?picked:await directorySelectionIds(repositoryStorageIdentity(root,user.sub),pathRows.map(r=>r.id).join("/"),picked,revision);
  const selectedRows=siblings.filter(r=>ids.includes(r.id));if(!valid()||selectedRows.length!==ids.length||!selectedRows.length||ids.includes(parent.id)||mapRow(parent))throw Error("manageOrderChanged");
  const {selectedAgentRepo,bindAgentRepository}=await import("./plugin-repository-picker.js?v=0155");
  const account={...baseContext(),localRoot:registeredStorageDescriptor(base)?.provider===CORE.storageProvider.providers.local?base:null},binding=selectedAgentRepo(account);
  let recoveryError=null;
  const result=await moveDialog.show({path:[t("tableRoot"),...pathRows.map(r=>r.name),parent.name].join(" / "),rows:selectedRows},async(signal,onProgress)=>{
   if(!valid()||!await authorizeRelocation())throw Error("cloudManualRestricted");
   if(root.queryPermission&&await root.queryPermission({mode:"readwrite"})!=="granted"&&await root.requestPermission({mode:"readwrite"})!=="granted")throw new DOMException("Denied","NotAllowedError");
   if(!valid()||!await authorizeRelocation())throw Error("cloudManualRestricted");
   try{await moveRepositoriesInto(root,user.sub,parent.id,ids,{revision,signal,onProgress})}catch(e){if(e.message==="moveRollbackFailed"||String(e.message).startsWith("moveRecovery")){recoveryPending=true;recoveryError=e}throw e}

   // Update an existing local repository binding by ID, not by name. No
   // permission rules are granted or expanded by the relocation.
   if(binding&&valid()&&account.localRoot&&base===account.localRoot&&pathRows.every((r,i)=>binding.ids[i]===r.id)&&ids.includes(binding.ids[pathRows.length])&&selectedAgentRepo(account)?.ids.join("/")===binding.ids.join("/")){
    const n=pathRows.length;
    try{bindAgentRepository(account,[...binding.ids.slice(0,n),parent.id,...binding.ids.slice(n)],[...binding.names.slice(0,n),parent.name,...binding.names.slice(n)])}catch{record("error","repository_move_binding",{ok:false})}
   }
   if(view?.maps)await invalidateDirectory(repositoryStorageIdentity(view.maps,user.sub)).catch(()=>{});
   workspace.invalidate();resetBranches();record("storage","repository_reparent",{chainId,ok:true,count:ids.length});
  });
  if(recoveryError&&valid())onRecoveryRequired(base,user,recoveryError.message);
  return result;
 }
 async function moveTableInto(parent,picks,revision,chainId){const token=generation,{root,user}=context(),target=await tableScope();if(token!==generation||!tableMode||table.management!=="move"||context().root!==root||context().user!==user)throw Error("mismatch");return moveInto(target.current,user,parent,picks,revision,chainId,target.frames.map(f=>f.row))}
 // Derived table rows must never grant access to a missing physical repository.
 async function reconcileMissingRepository(root,user,token){
  if(token!==generation||context().root!==root||context().user!==user)return;
  const identity=repositoryStorageIdentity(root,user.sub);
  workspace.invalidate();scope=null;parents=[];selected=null;rows=[];
  if(document.body.dataset.page==="workspace")page("home");
  await invalidateDirectory(identity).catch(()=>{});
  if(token!==generation||context().root!==root||context().user!==user)return;
  loaded=await table.bind(identity,[],true);
  record("storage","repository_missing_reconcile",{ok:loaded});
  render();status(loaded?"repoMissing":"failed");
 }
 async function openTableChat(row){
  if(study)return mapRow(row)?enterMap(row):openMap(row);
  if(navBusy()||table.busy||table.management||!tableMode)return;
  const chain=beginInteraction(record,tableCfg.events.open),token=generation,{root,user}=context(),isMap=mapRow(row);
  let outcome="error",handedOff=false;navigating=true;
  // One loader spans physical verification, authorization and destination rendering.
  const progress=isMap?mapProgress(false,chain):workspace.prepareOpening(chain);
  const valid=()=>token===generation&&tableMode&&context().root===root&&context().user===user&&document.body.dataset.page==="home";
  try{
   const target=await tableScope();
   if(!study&&await readPlacement(repositoryRoot(root),user.sub))await logicalWorkspaceDirectory(repositoryRoot(root),user.sub,row.id);
   else await workspaceDirectory(target.current,user.sub,row.id);
   if(!valid()){outcome="cancelled";return}
   record("ui","repository_open_verified",{chainId:chain.chainId,repositoryType:isMap?"Map":"Chat",durationMs:Math.round(performance.now()-chain.start)});
   if(isMap){handedOff=true;navigating=false;return await enterMap(row,progress,target)}
   scope=target.frames.length?target.current:null;parents=target.frames;rows=[row];selected=row.id;
   record("ui",tableCfg.events.open,{chainId:chain.chainId,depth:parents.length});
   page("workspace");outcome="complete";
  }catch(e){
   record("error",tableCfg.events.open,{chainId:chain.chainId,code:errorCode(e)});
   if(valid()){if(e.name==="NotFoundError"){try{await reconcileMissingRepository(root,user,token)}catch{status("failed")}}else status("failed")}
  }finally{
   if(!handedOff){if(isMap)progress.close(outcome);else progress.release(outcome)}
   if(token===generation)navigating=false;
  }
 }
 async function toggleDirectory(target=!tableMode){if(study)return;if(navBusy()||table.busy||table.management||!loaded||mode||document.body.dataset.page!=="home"||target===tableMode)return false;const {root,user}=context();if(!root||!user)return false;const identity=repositoryStorageIdentity(root,user.sub),chain=beginInteraction(record,tableCfg.events.toggle);let outcome="error";navigating=true;try{if(target){const savedPath=parents.map(p=>({id:p.row.id,name:p.row.name}));tableMode=true;clearCardDirectory();scope=null;parents=[];selected=null;$("repoSearch").value="";render();if(!await table.bind(identity,savedPath)){tableMode=false;table.reset();await loadScope(root,user.sub);return false}}else{const path=table.path;tableMode=false;table.reset();restoreExpanded(identity);scope=null;parents=[];selected=null;let current=root;for(const part of path){const siblings=await listRepositories(current,user.sub,false,{readOnly:true}),row=siblings.find(x=>x.id===part.id);if(!row)break;const next=await childRepositoryScope(current,user.sub,row.id);parents.push({scope:parents.length?current:null,row,rows:siblings,search:"",y:0});current=next}scope=parents.length?current:null;await loadScope(current,user.sub)}saveTablePreference(identity);outcome="complete";record("ui",tableCfg.events.toggle,{chainId:chain.chainId,mode:tableMode?"table":"card"});return true}catch(e){record("error",tableCfg.events.toggle,{chainId:chain.chainId,code:errorCode(e)});status("failed");return false}finally{navigating=false;render();finishInteraction(record,chain,outcome)}}
 let packCreate=null;
 const workspace=initWorkspace({t,record,globalPsLogContext:()=>agentStorage.globalPsLogContext?.(),installBoard:agentStorage.installBoard,mapAvailable:()=>!!(map||parkedMap)&&!!studyRow&&baseContext().mapAllowed,mapIdle:()=>!(map||parkedMap)||!!(map||parkedMap).externalReady,mapCommand:async(name,args,valid,append,invalidate)=>{
  const target=map||parkedMap,root=study,owner=baseContext().user?.sub,current=parkedMap?selected:null;
  const live=()=>valid()&&!!target&&target===(map||parkedMap)&&study===root&&baseContext().mapAllowed&&(parkedMap?selected:null)===current;
  if(!live()||target.busy||protectCloudDelete()&&name==="map_delete_node")throw Error("unavailable");
  const {mapCommand}=await import("./map-agent.js?v=0155");
  return target.external(async store=>{
   const started=performance.now();await store.refresh(live);
   record("storage","learning.map.agent_refresh",{operation:name,ok:live(),durationMs:Math.round(performance.now()-started)});
   if(current&&!store.rows.has(current)||!live())throw Error("mismatch");
   return mapCommand({store,root,owner,current,valid:live,append,invalidate},name,args);
  });
 },aiConfig:agentStorage.aiConfig,workspaceContext:()=>agentStorage.workspaceContext(),onHome:returnDirectory,onRoot:returnRoot,onChildren:enterChildren,canEnterChildren:()=>!study&&(!parents.length||cfg.allowNestedSubRepositories),onPackCreate:openPackCreate});
 const makeNav=(id,key,path,fn)=>{const b=document.createElement("button");b.id=id;b.type="button";b.className="iconButton";b.hidden=true;b.dataset.label=key;b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';b.onclick=fn;$("settings").before(b);return b};
 let nodeForm=null,nodeDelete=null;
 function editNode({key,row,scope:target,submit}){
  if(!map||dialog.open||saving)return;
  if(key==="studyRename")openEdit(row,target);
  else{
   reset();
   if(key==="studyCopy"){nameInput.value=row.name;customName=true}
   showRepositoryForm("repository_create_open",true);
  }
  nodeForm={map,submit,key};
  $("repoCreateTitle").dataset.t=key;
  $("repoCreateTitle").textContent=t(key);
 }
 function deleteNode(row,count,remove){
  const d=$("manageDeleteDialog");
  if(!map||saving||d.open)return;
  nodeDelete={map,remove};
  $("manageDeleteText").textContent=[row.name,t(row.kind==="attachment"?"studyAttachmentWarn":"studyWarn"),t("studyNodes")+" · "+count].join("\n");
  d.showModal();
 }
 $("manageDeleteDialog").addEventListener("close",()=>{nodeDelete=null});
 function studyHeader(){
  if(!study&&!document.body.dataset.study)return;
  brandHome.dataset.label=map?"studyHome":studyRow?"studyBack":study?"studyHome":navigation.homeLabel;
  brandHome.title=t(brandHome.dataset.label);brandHome.setAttribute("aria-label",brandHome.title);
  if(study){
   document.body.dataset.study=map?"map":studyRow?"chat":"list";
   if(!studyRow){$("repoBack").hidden=!!table.management;$("repoBack").title=t(navigation.homeLabel);$("repoBack").setAttribute("aria-label",t(navigation.homeLabel))}
   if(studyRow)$("repoBack").hidden=true;
  }else delete document.body.dataset.study;
 }
 function resetStudy(){
  mapLoading?.close();
  if(nodeForm){nodeForm=null;dialog.close()}
  if(nodeDelete){nodeDelete=null;$("manageDeleteDialog").close()}
  parkedMap?.destroy();parkedMap=null;map?.destroy();map=study=studyRow=null;nestedMap=false;studyAncestors=[];agentStorage.clearChatMatch?.();studyHeader();
 }
 async function exitStudy(force=false){
  if(!study||(!force&&(navBusy()||map?.busy)))return;
  const {root,user}=baseContext();
  const reuse=tableMode&&baseContext().mapAllowed&&(nestedMap||!!view&&view.base===root&&view.maps===study);
  resetStudy();generation++;scope=null;parents=[];selected=null;rows=[];
  if(reuse){const started=performance.now();page("home");record("ui","repository.directory.return",{cacheHit:true,durationMs:Math.round(performance.now()-started)});return}
  table.reset();workspace.invalidate();if(root&&user){page("home");await load(root,user.sub)}
 }
 document.addEventListener("featureaccesschange",()=>{if(study&&!baseContext().mapAllowed)void exitStudy(true)});
 async function enterStudy(){
  const {root,user}=baseContext(),token=generation;
  if(!agentAvailable()||study||!root)return;
  navigating=true;const progress=operationProgress(t,record,"studyList",["studyStageVerifyRepo","studyStageRepo","studyStageView"]);let ok=false;
  try{
   if(!await authorizeStudy(user.sub)||token!==generation)return;
   const {studyRoot}=await import("./study-store.js?v=0155");
   progress.update(1);const next=await studyRoot(root,user.sub);
   if(token!==generation||baseContext().root!==root||!baseContext().mapAllowed)return;
   study=next;void import("./study-map.js?v=0155").catch(()=>{});table.reset();$("repoSearch").value="";studyHeader();
   progress.update(2);await load(study,user.sub);ok=loaded;
   record("ui","learning.repo.list",{chainId:crypto.randomUUID(),ok:loaded});
  }catch{status("failed");record("error","learning.repo.list",{ok:false})}
  finally{progress.finish(ok);navigating=false;syncMenuState()}
 }
 async function enterMap(row,progress=null,verifiedTarget=null){
  if(!mapRow(row)||navBusy()||table.management||study){progress?.close();return}
  if(!baseContext().mapAllowed){progress?.close("error");status("featureUnavailableTitle");return}
  const token=generation,{user,root}=baseContext();navigating=true;
  progress??=mapProgress(false);
  let ready=false,outcome="cancelled";
  const valid=()=>token===generation&&baseContext().root===root&&baseContext().user===user&&baseContext().mapAllowed&&document.body.dataset.page==="home";
  try{
   if(!await authorizeStudy(user.sub)||!valid()||!mapRow(row))return;
   if(view?.ids.has(row.id)){study=view.maps;nestedMap=false;studyAncestors=[]}
   else{const target=verifiedTarget||(tableMode?await tableScope():null);if(!valid())return;study=target?.current||row.explorerScope||scopedContext().root;nestedMap=true;studyAncestors=target?target.frames.map(f=>f.row):[...parents.map(f=>f.row),...(row.explorerPath||[]).map(id=>flatRows.find(r=>r.id===id)||{id,name:id})]}
   if(!valid()){study=null;return}
   ready=true;
  }catch(e){outcome="error";if(token===generation){study=null;status("failed");record("error","repository_map_authorize",{ok:false,code:errorCode(e)})}}
  finally{if(token===generation)navigating=false;if(!ready)progress.close(outcome)}
  if(ready)return openMap(row,progress);
 }
 function listStudy(){
  if(study&&(view?.maps===study||nestedMap)){void exitStudy(true);return}
  mapLoading?.close();
  parkedMap?.destroy();parkedMap=null;map?.destroy();map=studyRow=null;agentStorage.clearChatMatch?.();scope=selected=null;parents=[];rows=[];
  page("home");studyHeader();
 }
 async function openMap(row,progress=null){
  if(navBusy()||parkedMap?.busy||table.management||!study||map){progress?.close();return}
  const cached=!!parkedMap&&studyRow?.id===row.id&&baseContext().mapAllowed;
  if(cached){
   const started=performance.now(),nodeId=selected;
   map=parkedMap;parkedMap=null;
   scope=selected=null;parents=[];rows=[];
   try{
    page("home");
    const restored=map,chainId=crypto.randomUUID();
    map.resume(()=>{if(map===restored)record("ui","learning.map.ready",{chainId,nodeId,cacheHit:true,durationMs:Math.round(performance.now()-started)})});
    agentStorage.watchChatMatch?.([...studyAncestors,studyRow],()=>{},false);
    agentStorage.workspaceRoute?.();syncMenuState();
   }catch{listStudy();status("failed");return}
   record("ui","learning.chat.return_map",{chainId:crypto.randomUUID(),nodeId,cacheHit:true,durationMs:Math.round(performance.now()-started)});
   return;
  }
  progress??=mapProgress(false);
  const token=generation,root=study,{user}=context();
  const active=()=>generation===token&&root===study&&baseContext().mapAllowed&&baseContext().user===user;
  navigating=true;
  try{
   const began=performance.now(),preload=view?.maps===root?boundedIndexRead(directoryPage(repositoryStorageIdentity(view.root,user.sub),row.id,0,cfg.explorer.indexMaxRows)).then(p=>p&&p.total===p.rows.length?p.rows:null):Promise.resolve(null);
   const [{studyStore},{mountMap},cachedChildren]=await Promise.all([import("./study-store.js?v=0155"),import("./study-map.js?v=0155"),preload]);
   progress.update(1);
   const store=await studyStore(root,user.sub,row,active,progress.update,cachedChildren);
   record("storage","learning.map.directory_preload",{cacheHit:!!cachedChildren,count:cachedChildren?.length||0,durationMs:Math.round(performance.now()-began)});
   if(!active()){progress.close();return}
   if(studyRow)record("ui","learning.chat.return_map",{chainId:crypto.randomUUID(),nodeId:selected});
   studyRow=row;
   if(document.body.dataset.page==="workspace")page("home");
   table.hide();
   map=mountMap({store,t,record,editNode,deleteNode,active,list:listStudy,viewAttachment:(n,getFile,gallery,editorOptions)=>workspace.openStudyAttachment(n,getFile,gallery,editorOptions),
    fail:key=>{listStudy();status(key)},
    allowDelete:()=>{if(protectCloudDelete()){status("cloudManualRestricted");return false}return true},
    chat:(r,chainId)=>{
     if(!active()||!map||map.busy||workspace.mapTaskBusy)return;
     mapLoading?.close();map.suspend();parkedMap=map;map=null;studyRow=store.rows.get(row.id);
     const child=r.id!==row.id;
     scope=child?store.scope:null;parents=child?[{scope:null,row:studyRow,rows:[]}]:[];
     rows=[r];selected=r.id;
     record("ui","learning.chat.navigate",{chainId,nodeId:r.id,repositoryId:row.id});
     page("workspace");
    }});
   agentStorage.watchChatMatch?.([...studyAncestors,studyRow],()=>{},false);studyHeader();agentStorage.workspaceRoute?.();map.initializeViewport();progress.ready(false,row.id);
  }catch{progress.close("error");if(active()){listStudy();status("failed");record("error","learning.map.open",{ok:false})}}
  finally{navigating=false;syncMenuState()}
 }
 const brandHome=$("repoBrandHome"),manageExit=$("manageExit"),navigation=cfg.navigation;
 $("manageExitIcon").setAttribute("d",navigation.checkPath);
 brandHome.dataset.label=navigation.homeLabel;
 brandHome.onclick=()=>returnRoot("brand");
 const rootButton=makeNav("wsRoot",navigation.homeLabel,'<path d="m3 10 9-7 9 7v11h-6v-7H9v7H3Z"/>',()=>returnRoot());
 function navLabels(){for(const b of [rootButton,brandHome]){b.title=t(b.dataset.label);b.setAttribute("aria-label",b.title)}const b=$("repoBack");b.title=t(document.body.dataset.page==="home"?"ws_parent":"ws_collection");b.setAttribute("aria-label",b.title)}
 function navBusy(){return map?.busy||parkedMap?.busy||workspace.mapTaskBusy||table.busy||workspace.mirrorPushActive||refreshing||!!packCreate||navigating||saving||moveWriting||!!movePending||workspace.busy||context().busy}
 async function enterChildren(){if(study)return;if(!tableMode&&await readPlacement(repositoryRoot(scopedContext().root),scopedContext().user?.sub)) {record("error","repository_logical_navigation_pending",{code:"placement_card_navigation_not_ready"});status("failed");return;}if(tableMode){if(navBusy()||!selected)return;const row=rows.find(r=>r.id===selected);if(row){table.navigate([...table.path,{id:row.id,name:row.name}]);returnDirectory()}return}if(navBusy()||!selected||parents.length&&!cfg.allowNestedSubRepositories)return;const {root,user}=scopedContext(),row=rows.find(r=>r.id===selected);if(!root||!user||!row)return;navigating=true;try{const next=await childRepositoryScope(root,user.sub,row.id);explorerReturn=null;parents.push({scope,row,rows:rows.slice(),search:$("repoSearch").value,y:directoryY});scope=next;selected=null;record("ui","repository_children_open");page("home");scrollTo(0);await loadScope(scope,user.sub);if(loaded)saveNavigation("home")}catch(e){record("error","repository_children_open",{code:errorCode(e)});status("failed")}finally{navigating=false;render()}}
 function returnDirectory(){if(studyRow){void openMap(studyRow);return}if(navBusy())return;if(tableMode){scope=null;parents=[];rows=[];selected=null;page("home");return}if(explorerReturn){const state=explorerReturn;explorerReturn=null;scope=state.scope;parents=state.parents;rows=state.rows;selected=null;generation++;avatarCache.clear();avatarPending.clear();rebuildTree();for(const [key,branch] of state.branches||[])branches.set(key,branch);$("repoSearch").value=state.search;page("home");requestAnimationFrame(()=>scrollTo(state.y));return}selected=null;record("ui","workspace_collection");page("home");requestAnimationFrame(()=>{scrollTo(directoryY);queueWindow()})}
 function returnParent(){explorerReturn=null;if(navBusy()||!parents.length)return;const frame=parents.pop();scope=frame.scope;rows=frame.rows;selected=frame.row.id;generation++;avatarCache.clear();avatarPending.clear();loaded=true;mode="";picks.clear();rebuildTree();$("repoSearch").value=frame.search;record("ui","repository_parent");page("workspace")}
 function returnRoot(source="navigation"){
  if(study){
   if(navBusy())return;
   if(document.body.dataset.page==="workspace"&&studyRow&&parkedMap){record("ui","learning.home.return_map",{source});void openMap(studyRow)}
   else{record("ui","learning.home.return_root",{source});void exitStudy()}
   return;
  }
  const current=document.body.dataset.page;
  if(tableMode&&(current==="home"||current==="workspace")){if(table.management)return;if(!navBusy()){table.navigate([]);if(current==="workspace")returnDirectory()}return}
  if(current!=="home"&&current!=="workspace")return;
  if(current==="home"&&!scope){if(source==="brand")record("ui","repository_brand_click",{outcome:"already_home"});return}
  const chain=beginInteraction(record,"repository_root",CORE.performance.foreground.navigationGuardMs);
  if(source==="brand")record("ui","repository_brand_click",{chainId:chain.chainId});
  let outcome="error",cache=false,reason;
  try{
   if(navBusy()||mode||document.querySelector("dialog[open]")){outcome="blocked";return}
   if(!scope||(explorerReturn&&!explorerReturn.scope)){
    returnDirectory();
   }else{
    const root=parents[0];
    if(!root){reason="missing_root_snapshot";status("failed");return}
    scope=null;parents=[];rows=root.rows;selected=null;explorerReturn=null;loaded=true;loadFailure=null;generation++;
    avatarPending.clear();rebuildTree();
    $("repoSearch").value=root.search;
    page("home");
    requestAnimationFrame(()=>{if(document.body.dataset.page==="home"&&!scope){scrollTo(root.y);queueWindow()}});
   }
   cache=true;outcome="complete";observeFrame(record,chain,()=>document.body.dataset.page==="home");
  }catch(e){reason=errorCode(e);status("failed")}
  finally{
   record(outcome==="error"?"error":"ui","repository_root",{source,ok:outcome==="complete",outcome,cache:cache?"hit":undefined,reason,chainId:chain.chainId,durationMs:Math.round(performance.now()-chain.start)});
   finishInteraction(record,chain,outcome);
  }
 }

 const dialog=$("repoCreateDialog"),crop=$("repoCropDialog"),canvas=$("repoCropCanvas"),ctx=canvas.getContext("2d");
 const nameInput=$("repoName"),description=$("repoDescription"),descriptionField=$("repoDescriptionField"),descriptionToggle=$("repoToggleDescription"),imageInput=$("repoImage");
 const formLayout=cfg.form,viewport=window.visualViewport;
 for(const [key,value] of Object.entries({
  "form-gap":formLayout.gapPx,"cover-height":formLayout.coverHeightPx,"cover-padding":formLayout.coverPaddingPx,
  "form-icon":formLayout.iconPx,"form-toggle":formLayout.togglePx,"viewport-inset":formLayout.viewportInsetPx
 }))dialog.style.setProperty("--repo-"+key,value+"px");
 let customName=false;
 nameInput.oninput=()=>{customName=true};
 function descriptionOpen(show){descriptionField.hidden=!show;descriptionToggle.setAttribute("aria-expanded",String(show))}
 function measureForm(event,apply){
  const chain=beginInteraction(record,event);
  try{apply();observeFrame(record,chain,()=>dialog.open);finishInteraction(record,chain)}
  catch(error){finishInteraction(record,chain,"error");throw error}
 }
 descriptionToggle.onclick=()=>{
  const show=descriptionField.hidden;
  measureForm(show?"repository_description_expand":"repository_description_collapse",()=>descriptionOpen(show));
 };
 $("repoChooseCover").onclick=()=>imageInput.click();
 function fitFormViewport(event){
  if(!dialog.open||!viewport)return;
  const constrained=window.innerHeight-viewport.height>formLayout.viewportInsetPx;
  dialog.toggleAttribute("data-visual-viewport",constrained);
  if(!constrained)return;
  dialog.style.setProperty("--repo-viewport-top",viewport.offsetTop+"px");
  dialog.style.setProperty("--repo-viewport-height",viewport.height+"px");
  const active=document.activeElement;
  if(event?.type!=="scroll"&&(active===nameInput||active===description))active.scrollIntoView({block:"nearest"});
 }
 viewport?.addEventListener("resize",fitFormViewport);
 viewport?.addEventListener("scroll",fitFormViewport);
 function showRepositoryForm(event,focusName=false){
  const started=performance.now();
  nameInput.autofocus=focusName;
  measureForm(event,()=>dialog.showModal());
  if(focusName){
   if(document.activeElement!==nameInput)nameInput.focus({preventScroll:true});
   record("ui","repository_name_focus",{ok:document.activeElement===nameInput,durationMs:Math.round(performance.now()-started)});
  }
  fitFormViewport();
  record("ui",event);
 }
 const iconTemplates=new Map([...$("repoIcons").querySelectorAll("button")].map(b=>[b.dataset.icon,b.querySelector("svg")]));
 function releasePicture(target){const old=pictureCache.get(target);if(old?.url)URL.revokeObjectURL(old.url);pictureCache.delete(target)}
 function picture(target,key,bytes){const old=pictureCache.get(target);if(old&&old.key===key&&old.bytes===bytes)return;releasePicture(target);target.replaceChildren();let url=null;if(bytes){url=URL.createObjectURL(bytes instanceof Blob?bytes:new Blob([bytes],{type:"image/png"}));const im=document.createElement("img");im.alt="";im.loading="lazy";im.decoding="async";im.src=url;target.append(im)}else{const template=iconTemplates.get(key);if(template)target.append(template.cloneNode(true))}pictureCache.set(target,{key,bytes,url})}
 function preview(){picture($("repoAvatarPreview"),icon,avatar);for(const b of $("repoIcons").querySelectorAll("button"))b.setAttribute("aria-pressed",String(!avatar&&b.dataset.icon===icon))}
 function card(r){const b=document.createElement("button");b.type="button";b.className="repoCard";b.dataset.repoId=r.id;const grip=document.createElement("span");grip.className="repoGrip";grip.textContent="⋮⋮";grip.setAttribute("aria-hidden","true");const av=document.createElement("span");av.className="repoAvatar";const info=document.createElement("span");info.className="repoInfo";const name=document.createElement("span"),desc=document.createElement("small");info.append(name,desc);const time=document.createElement("time");time.className="repoTime";const indicator=document.createElement("span");indicator.className="repoPick";indicator.setAttribute("aria-hidden","true");b.append(grip,av,info,time,indicator);const wrap=document.createElement("div");wrap.className="repoExplorerRow";const expand=document.createElement("button");expand.type="button";expand.className="repoExpand";expand.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m9 5 7 7-7 7"/></svg>';wrap.append(b,expand);const n={b,wrap,expand,grip,av,name,desc,time,indicator,row:r};expand.onclick=()=>toggleBranch(n.row);b.onclick=()=>{if(refreshing||navigating||saving||moveWriting||movePending||moveCompletion||context().busy||dragging)return;if(mode==="edit")openEdit(n.row);else if(mode)toggle(n.row.id);else if(mapRow(n.row))void enterMap(n.row);else if(n.row.explorerPath?.length)openExplorer(n.row);else{directoryY=scrollY();selected=n.row.id;record("ui","repository_open");page("workspace")}};bindHold(b,r.id);return n}
 function selection(n){const checked=picks.has(n.row.id)||mode==="move"&&cardNest==="items"&&cardParent?.id===n.row.id;if(mode)n.b.setAttribute("aria-pressed",String(checked));else n.b.removeAttribute("aria-pressed");n.indicator.textContent=mode==="edit"?"✎":checked?"☑":"☐"}
 function refreshSelection(ids){for(const id of ids){const n=nodes.get(id);if(n)selection(n)}toolbar()}
 const list=$("repoList"),topSpace=document.createElement("div"),bottomSpace=document.createElement("div");topSpace.setAttribute("aria-hidden","true");bottomSpace.setAttribute("aria-hidden","true");list.append(topSpace,bottomSpace);const E=cfg.explorer,S=cfg.search;for(const [k,v] of Object.entries({"--repo-search-transition":S.transitionMs+"ms","--repo-search-ring":S.ringPx+"px","--repo-search-mix":S.focusMixPercent+"%"}))$("repoSearchBox").style.setProperty(k,v);for(const [name,value] of Object.entries({"--repo-row-height":cfg.cardHeight+"px","--repo-expand-size":E.buttonPx+"px","--repo-chevron-size":E.chevronPx+"px","--repo-branch-arm":E.branchArmPx+"px","--repo-button-radius":E.buttonRadiusPx+"px","--repo-button-gap":E.buttonGapPx+"px","--repo-focus-inset":(-E.focusInsetPx)+"px","--repo-busy-radius":E.busyRadiusPx+"px","--repo-busy-opacity":String(E.busyOpacity),"--repo-busy-animation":E.busyAnimationMs+"ms","--repo-line-size":E.linePx+"px"}))list.style.setProperty(name,value);
 let treeRows=null,treeLength=-1,filterKey=null,flatRows=[],flatIndex=new Map(),persistTimer=0;
 function rebuildTree(){resetBranches();pathPrefix=parents.length?parents.map(p=>p.row.id).join("/")+"/":"";tree=new RepositoryTree(rows);treeRows=rows;treeLength=rows.length;filtered=null;filterKey=null}
 let pathPrefix="";function branchKey(r){return r.explorerKey||pathPrefix+r.id}
 function flushExpanded(){clearTimeout(persistTimer);persistTimer=0;if(!explorerOwner)return;try{localStorage.setItem(cfg.explorer.storageKey+"."+explorerOwner,JSON.stringify([...expanded]))}catch{}} function persistExpanded(){clearTimeout(persistTimer);persistTimer=setTimeout(flushExpanded,cfg.explorer.persistDelayMs)} window.addEventListener("pagehide",flushExpanded);
 function saveNavigation(id){if(!explorerOwner)return;try{const path=parents.map(p=>p.row.id);if(id==="workspace"&&selected)path.push(selected);void writeNavigation(explorerOwner,{path,page:id}).then(ok=>record("storage","repository_navigation_save",{ok,depth:path.length}))}catch{record("storage","repository_navigation_save",{ok:false})}}
 function restoreExpanded(owner){flushExpanded();explorerOwner=owner;expanded=new Set();try{const saved=JSON.parse(localStorage.getItem(cfg.explorer.storageKey+"."+owner)||"[]");if(Array.isArray(saved))expanded=new Set(saved.filter(x=>typeof x==="string"))}catch{}}
 function resetBranches(){for(const chain of contentChains.values())finishInteraction(record,chain,'cancelled');contentChains.clear();clearTimeout(avatarResumeTimer);avatarResumeTimer=0;const oldEpoch=explorerEpoch;for(const key of branches.keys())branchScheduler.cancel(oldEpoch+":"+key);cancelPrefetch();prefetchRows=[];prefetchFailures.clear();explorerEpoch++;branches.clear();flatRows=[];flatIndex.clear();filterKey=null}
 function getView(){return filtered||tree} function flatView(visible){flatRows=visible;flatIndex=new Map(visible.map((r,i)=>[r.id,i]));return {get length(){return flatRows.length},get(id){const i=flatIndex.get(id);return i===undefined?undefined:flatRows[i]},range(lo=0,hi=flatRows.length){return flatRows.slice(lo,hi)}}}
 function explorerRows(){if(!expanded.size)return rows;const out=[],stack=[...rows].reverse();while(stack.length){const r=stack.pop(),key=branchKey(r),branch=branches.get(key);out.push(r);if(expanded.has(key)){if(branch?.rows){for(let i=branch.rows.length-1;i>=0;i--)stack.push(branch.rows[i])}else if(!branch)void fetchBranch(r)}}return out}
 async function fetchBranch(r,prefetch=false){const key=branchKey(r);if(branches.has(key))return;const token=explorerEpoch,{root,user}=scopedContext();if(!root||!user)return;const started=performance.now();const state={loading:true,prefetch,requestedAt:prefetch?null:started};branches.set(key,state);const disk=repositoryRoot(root),path=[...(r.explorerPath||[]),r.id];const decorate=(children,target)=>children.map(child=>({...child,explorerScope:target,explorerPath:path,explorerKey:key+"/"+child.id}));try{const {rows:children,timing}=await branchScheduler.submit(token+":"+key,prefetch?CORE.performance.priority.preload:CORE.performance.priority.foreground,signal=>{if(signal.aborted)throw new DOMException('Cancelled','AbortError');return listChildRepositories(r.explorerScope||root,user.sub,r.id,signal,async target=>{const cacheStarted=performance.now(),cached=await boundedIndexRead(readBranchIndex(disk,repositoryStorageIdentity(disk,user.sub),key));if(token!==explorerEpoch||signal.aborted)return;perf.observe(cached?'cacheHits':'cacheMisses',1);record('storage','repository_branch_index',{cache:cached?'hit':'miss',durationMs:Math.round(performance.now()-cacheStarted),count:cached?.length||0});if(!cached)return;state.rows=decorate(cached,target);state.provisional=true;if(expanded.has(key)){if(state.requestedAt!==null){perf.observe('repositoryExpandMs',performance.now()-state.requestedAt);state.requestedAt=null}filterKey=null;queueFilter()}},(target,children)=>{if(token!==explorerEpoch||signal.aborted)return;const unchanged=state.provisional&&sameBranchRows(state.rows,children);if(!unchanged)state.rows=decorate(children,target);else perf.observe('repositoryReconcileSkipCount',1);state.provisional=false;state.loading=false;if(state.requestedAt!==null&&expanded.has(key)){perf.observe('repositoryExpandMs',performance.now()-state.requestedAt);state.requestedAt=null}if(expanded.has(key)&&!unchanged){filterKey=null;queueFilter()}})});if(token!==explorerEpoch)return;perf.observe('branchIndexWriteMs',timing.cacheWriteMs);record("storage","repository_expand",{ok:true,count:children.length,prefetch:state.prefetch,schedulerMs:Math.max(0,Math.round(performance.now()-started-timing.totalMs)),...timing})}catch(e){if(token!==explorerEpoch)return;finishInteraction(record,contentChains.get(key),'error');contentChains.delete(key);state.loading=false;state.failed=true;state.rows=null;state.provisional=false;filterKey=null;queueFilter();if(state.prefetch&&!expanded.has(key)){branches.delete(key);prefetchFailures.add(key);return}record("storage","repository_expansion_protected",{ok:false});record("storage","repository_expand",{ok:false,code:errorCode(e)});status("failed")}finally{if(token===explorerEpoch){const n=nodes.get(r.id);if(n)updateExpander(n,key,branches.get(key));schedulePrefetch(prefetchRows)}}}
 const contentChains=new Map();let avatarResumeTimer=0;let refreshing=false,prefetchTimer=0,prefetchIdle=0,prefetchRows=[],prefetchActive=false;function cancelPrefetch(){clearTimeout(prefetchTimer);prefetchTimer=0;if(prefetchIdle&&globalThis.cancelIdleCallback)cancelIdleCallback(prefetchIdle);prefetchIdle=0} function schedulePrefetch(shown){if(tableMode){cancelPrefetch();return}prefetchRows=shown;if(mode||!loaded||refreshing||document.body.dataset.page!=="home"||document.visibilityState==="hidden"){cancelPrefetch();return}if(prefetchTimer||prefetchIdle||prefetchActive)return;const token=explorerEpoch;const run=()=>{prefetchIdle=0;if(token!==explorerEpoch||mode||refreshing||document.body.dataset.page!=="home"||document.visibilityState==="hidden")return;if(navBusy()||foregroundGuard.remaining()>0){prefetchTimer=setTimeout(()=>{prefetchTimer=0;schedulePrefetch(prefetchRows)},Math.max(cfg.explorer.busyRetryMs,foregroundGuard.remaining()));return}if([...branches.values()].some(b=>b.loading))return;const speculative=[...branches.values()].filter(b=>b.prefetch).length;if(speculative>=prefetchLimit(effectiveRenderLevel(performanceController.config.level),cfg.explorer.prefetchMaxBranches))return;const next=prefetchRows.find(r=>!branches.has(branchKey(r))&&!prefetchFailures.has(branchKey(r)));if(next){prefetchActive=true;void fetchBranch(next,true).finally(()=>{prefetchActive=false;schedulePrefetch(prefetchRows)})}};prefetchTimer=setTimeout(()=>{prefetchTimer=0;if(globalThis.requestIdleCallback)prefetchIdle=requestIdleCallback(run,{timeout:cfg.explorer.idleTimeoutMs});else run()},Math.max(cfg.explorer.prefetchDelayMs,foregroundGuard.remaining()))} const prefetchFailures=new Set(); function toggleBranch(r){if(navBusy()||mode)return;const started=performance.now();cancelPrefetch();const key=branchKey(r),opening=!expanded.has(key),chain=beginInteraction(record,opening?'repository_expand':'repository_collapse'),epoch=explorerEpoch;if(opening){contentChains.set(key,chain);expanded.add(key);prefetchFailures.delete(key);const cached=branches.get(key);const n=nodes.get(r.id);if(n)updateExpander(n,key,cached);record("ui","repository_expand",{cache:cached?.rows?"hit":cached?.loading?"inflight":"miss"});if(cached?.failed)branches.delete(key);else if(cached){cached.prefetch=false;if(cached.loading&&!cached.rows)cached.requestedAt=started;branchScheduler.promote(explorerEpoch+":"+key,CORE.performance.priority.foreground);if(cached.rows)perf.observe("repositoryExpandMs",performance.now()-started);}if(!branches.has(key))void fetchBranch(r)}else{finishInteraction(record,contentChains.get(key),'cancelled');contentChains.delete(key);expanded.delete(key);const pending=branches.get(key);if(pending?.loading)pending.requestedAt=null;record("ui","repository_collapse");perf.observe("repositoryCollapseMs",performance.now()-started)}persistExpanded();const n=nodes.get(r.id);if(n)updateExpander(n,key,branches.get(key));filterKey=null;queueFilter();observeFrame(record,chain,()=>epoch===explorerEpoch&&document.body.dataset.page==='home')}
 async function openExplorer(r){if(navBusy())return;const {root,user}=scopedContext();if(!root||!user)return;const token=generation;navigating=true;const loading=workspace.prepareOpening(beginInteraction(record,"repository_open"));let outcome="error";try{const state={scope,parents:[...parents],rows,branches:new Map([...branches].filter(([,b])=>b.rows&&!b.loading)),search:$("repoSearch").value,y:scrollY()};let current=root,currentRows=rows;const nextParents=[...parents];for(const id of r.explorerPath){const parent=currentRows.find(x=>x.id===id);if(!parent)throw Error("repoInvalid");nextParents.push({scope:current===context().root?null:current,row:parent,rows:currentRows.slice(),search:nextParents.length===parents.length?state.search:"",y:nextParents.length===parents.length?state.y:0});const cached=branches.get((parents.length?parents.map(p=>p.row.id).join("/")+"/":"")+r.explorerPath.slice(0,nextParents.length-parents.length).join("/"));if(cached?.rows&&cached.rows.length&&!cached.provisional){current=cached.rows[0].explorerScope;currentRows=cached.rows.map(({explorerScope,explorerPath,explorerKey,...child})=>child)}else{current=await childRepositoryScope(current,user.sub,id);currentRows=await listRepositories(current,user.sub,false)}}if(token!==generation||!currentRows.some(x=>x.id===r.id))return;explorerReturn=state;scope=current;parents=nextParents;rows=currentRows;selected=r.id;generation++;avatarCache.clear();avatarPending.clear();resetBranches();rebuildTree();record("ui","repository_open");page("workspace");outcome="complete"}catch(e){record("error","repository_open",{code:errorCode(e)});status("failed")}finally{loading.release(outcome);navigating=false}}

 function filterCards(){if(tableMode)return;const q=$("repoSearch").value.trim().toLocaleLowerCase();const key=mode?"manage:"+mode:q;if(filterKey!==key){const started=performance.now();filterKey=key;const visible=mode?rows:explorerRows();if(key&&!mode){const matches=new Set();for(const r of visible)if((r.name+" "+r.description).toLocaleLowerCase().includes(key)){matches.add(r.id);for(const id of r.explorerPath||[])matches.add(id)}filtered=flatView(visible.filter(r=>matches.has(r.id)))}else filtered=mode||visible===rows?null:flatView(visible);perf.observe('repositoryFilterMs',performance.now()-started);}$("repoNoMatches").hidden=!rows.length||getView().length!==0;$("repoClearSearch").hidden=!$("repoSearch").value;renderWindow()}
 let filterFrame=0;function queueFilter(){if(filterFrame)return;if(frame){cancelAnimationFrame(frame);frame=0}filterFrame=requestAnimationFrame(()=>{filterFrame=0;if(document.body.dataset.page==='home')filterCards()})}
 function queueWindow(){if(frame||filterFrame)return;frame=requestAnimationFrame(()=>{frame=0;renderWindow()})}
 function avatarFor(r,n){if(!r.hasAvatar||r.avatar){picture(n.av,r.icon,r.avatar);return}const cached=avatarCache.get(r.id);if(cached&&cached.updatedAt===r.updatedAt){picture(n.av,r.icon,cached.bytes);return}picture(n.av,r.icon,null);if(foregroundGuard.remaining()>0){if(!avatarResumeTimer)avatarResumeTimer=setTimeout(()=>{avatarResumeTimer=0;queueWindow()},Math.max(CORE.performance.foreground.avatarResumeMs,foregroundGuard.remaining()));return}if(avatarPending.has(r.id)||avatarPending.size>=cfg.ioConcurrency)return;const {root,user}=scopedContext(),token=generation;if(!root||!user)return;const p=loadRepositoryAvatar(r.explorerScope||root,user.sub,r.id).then(bytes=>{if(token!==generation||getView().get(r.id)?.updatedAt!==r.updatedAt)return;avatarCache.set(r.id,{updatedAt:r.updatedAt,bytes});while(avatarCache.size>cfg.avatarCacheMax)avatarCache.delete(avatarCache.keys().next().value);const live=nodes.get(r.id);if(live)picture(live.av,r.icon,bytes)}).catch(e=>{if(token===generation){avatarCache.set(r.id,{updatedAt:r.updatedAt,bytes:null});record("error","repository_avatar_load",{code:errorCode(e)})}}).finally(()=>{if(avatarPending.get(r.id)===p)avatarPending.delete(r.id);if(token===generation)queueWindow()});avatarPending.set(r.id,p)}
 function updateExpander(n,key,branch){const open=expanded.has(key),busy=open&&!!branch?.loading,label=t(open?"repoCollapseChildren":"repoExpandChildren");if(mapRow(n.row))n.expand.hidden=true;else n.expand.hidden=!!mode;n.b.classList.toggle("mapCard",mapRow(n.row));/* Allow collapse while a read is pending. */if(n.expand.disabled)n.expand.disabled=false;const signature=JSON.stringify([open,busy,!!mode,label]);if(n.expanderSignature===signature)return;n.expanderSignature=signature;const attrs={"aria-busy":String(busy),"aria-expanded":String(open),"aria-label":label};for(const [k,v] of Object.entries(attrs))if(n.expand.getAttribute(k)!==v)n.expand.setAttribute(k,v);if(n.expand.title!==label)n.expand.title=label;n.wrap.classList.toggle("repoExpanded",open)} function renderWindow(){if(tableMode||document.body.dataset.page!=="home")return;const renderStarted=performance.now();const view=getView(),h=cfg.cardHeight,rect=list.getBoundingClientRect(),viewport=viewportBottom();const header=$("repoToolbar").getBoundingClientRect();const scroll=Math.max(0,Math.max(0,header.bottom)-rect.top),height=Math.max(0,viewport-Math.max(rect.top,header.bottom,0));const [lo,hi]=viewportRange(view.length,scroll,height,h,cfg.viewportBuffer);const shown=view.range(lo,hi),ids=new Set(shown.map(r=>r.id));for(const [id,n] of nodes){if(!ids.has(id)){releasePicture(n.av);n.wrap.remove();nodes.delete(id)}}const topHeight=lo*h+"px",bottomHeight=(view.length-hi)*h+"px";if(topSpace.style.height!==topHeight)topSpace.style.height=topHeight;if(bottomSpace.style.height!==bottomHeight)bottomSpace.style.height=bottomHeight;const locale=document.documentElement.lang;if(dateLocale!==locale||!dateFormatter){dateLocale=locale;dateFormatter=new Intl.DateTimeFormat(locale,{dateStyle:"short",timeStyle:"short"})}let cursor=topSpace.nextElementSibling;for(const r of shown){let n=nodes.get(r.id);if(!n){n=card(r);nodes.set(r.id,n)}n.row=r;const key=branchKey(r),branch=branches.get(key);const depth=r.explorerPath?.length||0;if(n.depth!==depth){n.depth=depth;n.wrap.style.setProperty("--repo-indent",`min(${depth*cfg.explorer.indentPx}px,${cfg.explorer.maxIndentRatio*100}%)`);n.wrap.style.setProperty("--repo-expand-size",cfg.explorer.buttonPx+"px");n.wrap.style.setProperty("--repo-line-size",cfg.explorer.linePx+"px");n.wrap.classList.toggle("repoNested",!!depth)}updateExpander(n,key,branch);avatarFor(r,n);if(n.name.textContent!==r.name)n.name.textContent=r.name;const desc=r.description||t("repoNoFiles");if(n.desc.textContent!==desc)n.desc.textContent=desc;if(n.dateValue!==r.updatedAt||n.dateLocale!==locale){n.dateValue=r.updatedAt;n.dateLocale=locale;const date=new Date(r.updatedAt);n.time.textContent=Number.isFinite(date.getTime())?dateFormatter.format(date):""}if(n.renderMode!==mode+cardNest){n.renderMode=mode+cardNest;n.grip.hidden=mode!=="move"||!!cardNest;n.time.hidden=!!mode;n.indicator.hidden=!mode;n.b.classList.toggle("moveCard",mode==="move")}if(dragging)n.b.classList.remove("dropTarget");if(mode)selection(n);else if(n.b.hasAttribute("aria-pressed"))n.b.removeAttribute("aria-pressed");if(n.wrap!==cursor)list.insertBefore(n.wrap,cursor||bottomSpace);cursor=n.wrap.nextElementSibling}perf.observe('repositoryRenderMs',performance.now()-renderStarted);for(const r of shown){const key=branchKey(r),chain=contentChains.get(key),b=branches.get(key);if(!chain||!b?.rows||!expanded.has(key))continue;contentChains.delete(key);const epoch=explorerEpoch;requestAnimationFrame(()=>{if(epoch!==explorerEpoch||!expanded.has(key)||document.body.dataset.page!=='home')return;const elapsed=performance.now()-chain.start;perf.observe('repositoryContentMs',elapsed);record('ui','mobile_perf_content',{chainId:chain.chainId,operation:chain.event,durationMs:Math.round(elapsed)});finishInteraction(record,chain)})}schedulePrefetch(shown)}
 function syncTableAttention(){if(!tableMode)return;repoAttention.update({loaded:loaded&&table.ready,empty:table.empty,visible:document.body.dataset.page==="home",available:!table.management&&!saving&&!refreshing&&!table.busy&&!context().busy})}
 function render(){if(map)return;list.hidden=tableMode;if(tableMode){$("repoEmpty").hidden=true;$("repoNoMatches").hidden=true;$("repoClearSearch").hidden=!$("repoSearch").value;$("repoManageTools").hidden=true;$("repoSearchBox").hidden=!!table.management;$("repoAdd").hidden=!!table.management||document.body.dataset.page!=="home";agentStorage.button.hidden=$("repoAdd").hidden;$("repoAdd").disabled=!loaded||saving||refreshing||table.busy;syncTableAttention();syncMenuState();if(document.body.dataset.page==="home"){table.show();table.updateManage()}else table.hide();if(dialog.open)preview();$("repoCreateStatus").textContent=createError?t(createError):"";return}table.hide();if(treeRows!==rows||treeLength!==rows.length)rebuildTree();$("repoEmpty").hidden=!loaded||rows.length!==0||!!mode;repoAttention.update({loaded,empty:rows.length===0,visible:document.body.dataset.page==="home",available:!mode&&!saving});$("repoAdd").disabled=!loaded||saving||refreshing||!!mode;toolbar();filterCards();if(dialog.open)preview();$("repoCreateStatus").textContent=createError?t(createError):""}
 window.addEventListener("scroll",queueWindow,{passive:true,capture:true});window.addEventListener("resize",queueWindow);window.visualViewport?.addEventListener("resize",queueWindow);window.visualViewport?.addEventListener("scroll",queueWindow);if(globalThis.ResizeObserver)new ResizeObserver(queueWindow).observe($("repoToolbar"));
 function beforeRoute(id){if(!(studyRow&&(map||parkedMap)&&(id==="home"||id==="workspace")))agentStorage.clearChatMatch?.();agentStorage.closeMenu("route");if(document.body.dataset.page==="workspace")workspace.close(id==="home"||id==="workspace")} function route(id){if(study&&id!=="home"&&id!=="workspace")resetStudy();if(tableMode&&id!=="home")table.hide();if(!tableMode&&loaded&&id==="home"&&!navigating)saveNavigation(id);if(id==="workspace"){const {root,user}=scopedContext();const row=rows.find(r=>r.id===selected);if(row&&root&&user){const token=generation;void workspace.open(root,user.sub,row,study?null:getLocalWorkspace([...parents.map(p=>p.row.id),row.id].join("/")),!!study).then(ok=>{if(ok&&token===generation&&selected===row.id&&document.body.dataset.page==="workspace"){if(!tableMode)saveNavigation(id);agentStorage.watchChatMatch?.(studyRow?[...studyAncestors,studyRow]:[...parents.map(p=>p.row),row],(matched,label)=>workspace.setAgentMatch(matched,label))}else if(!ok&&tableMode&&!study&&token===generation&&selected===row.id&&document.body.dataset.page==="workspace"){void workspaceDirectory(root,user.sub,row.id).catch(e=>{if(e.name==="NotFoundError"&&token===generation&&selected===row.id)void reconcileMissingRepository(context().root,user,token).catch(()=>status("failed"))})}})}}else if(!map){agentStorage.clearChatMatch?.();workspace.close(id==="home");}if(id!=="home"){contentChains.clear();clearTimeout(avatarResumeTimer);avatarResumeTimer=0;cancelPrefetch();prefetchRows=[];repoAttention.update({loaded:false,empty:false,visible:false,available:false});mode="";picks.clear();if(id!=="workspace"){for(const n of nodes.values()){releasePicture(n.av);n.wrap.remove()}nodes.clear();topSpace.style.height=bottomSpace.style.height="0px"}}$("repoAdd").hidden=id!=="home";$("repoBack").hidden=id!=="home"||!parents.length;brandHome.disabled=id!=="home"&&id!=="workspace";rootButton.hidden=id!=="home"||!parents.length;orderRepositoryHeader($("settings"),$("repoAdd"),agentStorage.button,rootButton,$("repoBack"));agentStorage.button.hidden=id!=="home"||!!mode;navLabels();if(id==="home"&&!map)render();studyHeader()}
 let recoveryPending=false;
 window.addEventListener("online",()=>{if(!recoveryPending||moveDialog.active||document.body.dataset.page!=="home")return;const {root,user}=baseContext();if(root&&user)void load(root,user.sub).catch(()=>{})});
 async function load(root,owner){
  workspace.invalidate();
  if(!study&&root===baseContext().root){
   const ticket=++generation;
   view=null;
   try{if(await recoverRepositoryMoves(root,owner))record("storage","repository_move_recovered",{ok:true});recoveryPending=false}catch(e){recoveryPending=true;record("error","repository_move_recovery",{ok:false,code:errorCode(e)});loadFailure={stage:"repository_move_recovery",reason:["moveRecoveryJournal","moveRecoveryMissing","moveRecoveryOwnership","moveRecoveryBackupFailed"].includes(e.message)?e.message:"moveRollbackFailed"};loaded=false;render();return}
   if(ticket!==generation)return;
   if(baseContext().mapAllowed){
    const combined=await directoryView(root,owner);
    if(ticket!==generation||root!==baseContext().root||!baseContext().mapAllowed)return;
    view=combined;
    if(view){root=view.root;const started=performance.now(),identity=repositoryStorageIdentity(root,owner),hit=await directoryRootMatches(identity,view.rootIds);if(ticket!==generation)return;if(!hit)await invalidateDirectory(identity).catch(()=>{});if(ticket!==generation)return;record("storage","repository.combined.index",{cacheHit:hit,count:view.rootIds.size,durationMs:Math.round(performance.now()-started)})}
   }
  }
  const logicalPlacement=!study?await readPlacement(repositoryRoot(root),owner):null;tableMode=!!study||(!logicalPlacement&&tablePreference(repositoryStorageIdentity(root,owner)));if(tableMode){const token=++generation;clearCardDirectory();scope=null;parents=[];selected=null;loaded=false;loadFailure=null;render();const ok=await table.bind(repositoryStorageIdentity(root,owner),[],!!baseContext().user?.visitor);if(token!==generation||!tableMode)return;loaded=ok;if(ok){render();return}record("error",tableCfg.events.build,{reason:"index_unavailable",fallback:"card"});tableMode=false;table.reset()}table.reset();directoryY=0;const storageOwner=repositoryStorageIdentity(root,owner);restoreExpanded(storageOwner);explorerReturn=null;scope=null;parents=[];selected=null;$("repoBack").hidden=true;navigating=true;try{await loadScope(root,owner);const token=generation;if(!loaded)return;const saved=logicalPlacement?null:await readNavigation(storageOwner);if(token!==generation||explorerOwner!==storageOwner)return;if(!Array.isArray(saved?.path)||!saved.path.length||!saved.path.every(x=>/^repo_[0-9a-f-]{36}$/.test(x)))return;const valid=()=>token===generation&&explorerOwner===storageOwner&&document.body.dataset.page==="home";let current=root,currentRows=rows,frames=[],found=null;const target=saved.path.at(-1);for(let i=0;i<saved.path.length;i++){if(!valid())return;const row=currentRows.find(r=>r.id===saved.path[i]);if(!row)break;if(i===saved.path.length-1){found={current,currentRows,frames,row};break}const next=await childRepositoryScope(current,owner,row.id),children=await listRepositories(next,owner,false,{readOnly:true,onWarning:(stage,count,detail)=>record("error","repository_json_recovery",{stage,count,...detail,ok:false,version:CORE.version})});if(!valid())return;frames=[...frames,{scope:frames.length?current:null,row,rows:currentRows,search:"",y:0}];current=next;currentRows=children}if(!found){const queue=[{current:root,currentRows:rows,frames:[]}],seen=new Set();let inspected=0;while(queue.length&&valid()){const state=queue.shift();const match=state.currentRows.find(r=>r.id===target);if(match){found={...state,row:match};break}for(const row of state.currentRows){if(!valid())return;if(seen.has(row.id))continue;seen.add(row.id);if(++inspected>cfg.explorer.navigationSearchLimit)throw Error("navigation_search_limit");const next=await childRepositoryScope(state.current,owner,row.id),children=await listRepositories(next,owner,false,{readOnly:true,onWarning:(stage,count,detail)=>record("error","repository_json_recovery",{stage,count,...detail,ok:false,version:CORE.version})});if(!valid())return;if(children.length)queue.push({current:next,currentRows:children,frames:[...state.frames,{scope:state.frames.length?state.current:null,row,rows:state.currentRows,search:"",y:0}]})}}}if(!valid())return;if(found){current=found.current;currentRows=found.currentRows;frames=found.frames;if(saved.page==="workspace"){scope=frames.length?current:null;parents=frames;rows=currentRows;selected=found.row.id;rebuildTree();record("storage","repository_navigation_restore",{depth:frames.length+1});page("workspace");return}const next=await childRepositoryScope(current,owner,found.row.id),children=await listRepositories(next,owner,false,{readOnly:true,onWarning:(stage,count,detail)=>record("error","repository_json_recovery",{stage,count,...detail,ok:false,version:CORE.version})});if(!valid())return;frames=[...frames,{scope:frames.length?current:null,row:found.row,rows:currentRows,search:"",y:0}];current=next;currentRows=children}else record("storage","repository_navigation_fallback",{depth:frames.length});scope=frames.length?current:null;parents=frames;rows=currentRows;rebuildTree();render();$("repoBack").hidden=!frames.length;rootButton.hidden=!frames.length;saveNavigation("home")}catch{record("storage","repository_navigation_protected",{ok:false})}finally{navigating=false;render()}}
 let loadFailure=null;
 async function loadScope(root,owner){loadFailure=null;const token=++generation;refreshing=false;avatarCache.clear();avatarPending.clear();loaded=false;rows=[];mode="";cardNest="";cardParent=null;picks.clear();notice="";details="";$("repoSearch").value="";render();try{const logical=scope===null&&!study?await readLogicalRepositoryView(root,owner,null):null;const result=logical?logical.rows:await listRepositories(root,owner,false,{readOnly:true,onWarning:(stage,count,detail)=>record("error","repository_json_recovery",{stage,count,...detail,ok:false,version:CORE.version})});if(token!==generation)return;rows=result;loaded=true;render();record("storage","repository_list",{ok:true})}catch(e){if(token!==generation)return;const reason=/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(e.message||"")?e.message:errorCode(e);loadFailure={stage:e.stage||"repository_list",reason,trace:e.diagnostic};record("storage","repository_list",{ok:false,...loadFailure});status(e.message==="mismatch"?"mismatch":"failed")}}
 function reset(){type.hidden=true;typeValue=T.chat;closeType();paintType();customName=false;descriptionOpen(false);dialog.removeAttribute("data-visual-viewport");editing=null;keepAvatar=false;$("repoCreateTitle").dataset.t="repoAdd";$("repoCreateTitle").textContent=t("repoAdd");$("repoSubmit").dataset.t="repoCreate";$("repoSubmit").textContent=t("repoCreate");icon=cfg.icons[0];avatar=null;createError="";$("repoForm").reset();$("repoCreateStatus").textContent="";preview()}
 function openPackCreate(targetScope,location){if(study)return;if(workspace.mirrorPushActive||packCreate||saving||dialog.open||!selected||parents.length&&!cfg.allowNestedSubRepositories)return Promise.resolve(null);reset();const loc=document.createElement("p");loc.className="wsPackLocation";loc.textContent=t("ws_packLocation")+": "+location;dialog.querySelector("form").prepend(loc);$("repoCreateTitle").dataset.t="ws_packNew";$("repoCreateTitle").textContent=t("ws_packNew");$("repoSubmit").dataset.t="ws_packMove";$("repoSubmit").textContent=t("ws_packMove");return new Promise(resolve=>{packCreate={scope:targetScope,resolve,loc};showRepositoryForm("repository_pack_create_open",true)})}
 async function openCreate(){if(tableMode){if(navBusy()||table.busy||table.management||!loaded)return;const token=generation;navigating=true;try{const target=await tableScope();if(token!==generation||!tableMode)return;scope=target.frames.length?target.current:null;parents=target.frames}catch(e){record("error",tableCfg.events.navigate,{code:errorCode(e)});status("failed");return}finally{navigating=false}}if(workspace.mirrorPushActive||refreshing||navigating||!loaded||saving||moveWriting||movePending||mode||context().busy||document.body.dataset.page!=="home")return;reset();type.hidden=!baseContext().mapAllowed||!!study;showRepositoryForm("repository_create_open",true)}
 function back(){if(map){map.back();return true}if(study&&!studyRow&&!table.management){void exitStudy();return true}const current=document.body.dataset.page;if(current==="home"&&tableMode){if(table.management){table.finishManage();return true}if(!table.path.length)return false;if(!navBusy())table.navigate(table.path.slice(0,-1));return true}if(current==="home"){if(mode){$("manageExit").click();return true}if(!parents.length)return false;if(!navBusy())returnParent();return true}if(current!=="workspace")return false;if(workspace.back())return true;if(!navBusy())returnDirectory();return true}$("repoBack").onclick=back;
 $("repoCancel").onclick=()=>dialog.close();
 dialog.addEventListener("close",()=>{closeType();nodeForm=null;if(!saving)record("ui","repository_create_close");if(crop.open)crop.close();if(tableMode)table.updateManage();if(packCreate){const p=packCreate;packCreate=null;p.loc.remove();p.resolve(null)}});
 dialog.addEventListener("cancel",e=>{if(saving)e.preventDefault()});dialog.addEventListener("pointerdown",e=>{if(saving)e.stopImmediatePropagation()},true);
 for(const b of $("repoIcons").querySelectorAll("button"))b.onclick=()=>{icon=b.dataset.icon;avatar=null;keepAvatar=false;if(!editing&&!customName)nameInput.value=t(b.dataset.label);preview();record("ui","repository_default_icon")};
 function err(key){createError=key;$("repoCreateStatus").textContent=t(key)}
 function bounds(){const scale=Math.max(256/img.width,256/img.height)*zoom;return {w:img.width*scale,h:img.height*scale}}
 function drawCrop(){if(!img)return;const {w,h}=bounds();dx=Math.max((256-w)/2,Math.min((w-256)/2,dx));dy=Math.max((256-h)/2,Math.min((h-256)/2,dy));ctx.clearRect(0,0,256,256);ctx.drawImage(img,(256-w)/2+dx,(256-h)/2+dy,w,h)}
 imageInput.onchange=async()=>{const f=imageInput.files[0];imageInput.value="";if(!f)return;const token=generation;try{if(!["image/png","image/jpeg","image/webp"].includes(f.type)||f.size>cfg.sourceImageMax)throw Error();const bitmap=await createImageBitmap(f);if(token!==generation||!dialog.open){bitmap.close();return}img?.close();img=bitmap;zoom=1;dx=dy=0;$("repoZoom").value="1";drawCrop();crop.showModal();record("ui","repository_image_select")}catch{err("repoImageInvalid");record("error","repository_image_invalid")}};
 $("repoZoom").oninput=()=>{zoom=Number($("repoZoom").value);drawCrop()};
 canvas.onpointerdown=e=>{drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{if(drag?.id!==e.pointerId)return;const rect=canvas.getBoundingClientRect();dx+=(e.clientX-drag.x)*256/rect.width;dy+=(e.clientY-drag.y)*256/rect.height;drag={id:e.pointerId,x:e.clientX,y:e.clientY};drawCrop()};
 canvas.onpointerup=canvas.onpointercancel=()=>{drag=null};
 $("repoCropCancel").onclick=()=>crop.close();
 crop.addEventListener("close",()=>{img?.close();img=null;drag=null});
 $("repoCropApply").onclick=()=>{const token=generation;canvas.toBlob(blob=>{if(token!==generation||!crop.open||!dialog.open)return;if(!blob||blob.size>cfg.imageMax){crop.close();err("repoImageInvalid");return}avatar=blob;keepAvatar=false;crop.close();preview();record("ui","repository_image_apply")},"image/png")};
 $("repoForm").onsubmit=async e=>{e.preventDefault();const {user,root,busy}=scopedContext();if(!user||!root||busy||saving||workspace.mirrorPushActive)return;const token=generation,tableFormChain=tableMode?beginInteraction(record,editing?tableCfg.events.edit:tableCfg.events.change):null;let formOutcome="error",progress=null;saving=true;$("repoSubmit").disabled=true;$("repoCancel").disabled=true;dialog.querySelector(".close").disabled=true;try{const input={name:$("repoName").value,description:$("repoDescription").value,icon,avatar,keepAvatar};const wasEditing=editing;
 if(nodeForm){
  const request=nodeForm;
  if(!map||request.map!==map)return;
  if(request.key!=="studyRename"){nodeForm=null;dialog.close()}
  else dialog.classList.add("studyPending");
  try{await request.submit(input)}finally{dialog.classList.remove("studyPending")}
  if(token!==generation||map!==request.map)return;
  formOutcome="complete";nodeForm=null;if(dialog.open)dialog.close();return;
 }
 if(!wasEditing&&!type.hidden&&typeValue===T.map){
  if(!baseContext().mapAllowed||study||!await authorizeStudy(user.sub)||token!==generation)throw Error("mismatch");
  if(!baseContext().mapAllowed)throw Error("mismatch");
  if(scope||parents.length){progress=operationProgress(t,record,"studyCreating",["studyStageVerify","studyStageCreate","studyStageRepo","studyStageView"]);const r=await createRepository(root,user.sub,{...input,repositoryType:"Map"},progress.update);if(token!==generation)return;workspace.invalidate();if(!tableMode)rows.push(r);formOutcome="complete";dialog.close();render();return}
  const {studyRoot}=await import("./study-store.js?v=0155"),base=baseContext().root;
  const target=await studyRoot(base,user.sub);
  if(token!==generation||baseContext().root!==base||!baseContext().mapAllowed)throw Error("mismatch");
  progress=operationProgress(t,record,"studyMapOpening",["studyStageVerifyRepo","studyStageRepo","studyStageMapData","studyStageView"]);
  await createRepository(target,user.sub,input,progress.update);
  if(token!==generation)return;
  dialog.close();formOutcome="complete";table.reset();await load(base,user.sub);return;
 }
 if(packCreate){const p=packCreate;const r=await createRepository(p.scope,user.sub,input);if(token!==generation||packCreate!==p)return;packCreate=null;p.loc.remove();dialog.close();resetBranches();explorerReturn?.branches?.clear();record("storage","repository_pack_create",{ok:true});p.resolve(r);return}if(!wasEditing)progress=operationProgress(t,record,"studyCreating",["studyStageVerify","studyStageCreate","studyStageRepo","studyStageView"]);const r=wasEditing?await updateRepository(root,user.sub,wasEditing,input):await createRepository(root,user.sub,input,progress.update);if(token!==generation)return;workspace.invalidate();if(!tableMode){if(wasEditing)rows=rows.map(x=>x.id===r.id?r:x);else rows.push(r)}avatarCache.delete(r.id);record("storage",wasEditing?"repository_update":"repository_create",{ok:true,...(tableFormChain?{chainId:tableFormChain.chainId}:{})});formOutcome="complete";dialog.close();render()}catch(e){if(token!==generation)return;err(["repoInvalid","repoImageInvalid","mismatch","studyConflict"].includes(e.message)?e.message:"failed");record("storage",editing?"repository_update":"repository_create",{ok:false,...(tableFormChain?{chainId:tableFormChain.chainId}:{})});record("error","repository_form_save",{code:errorCode(e)})}finally{progress?.finish(formOutcome==="complete");saving=false;finishInteraction(record,tableFormChain,token===generation?formOutcome:"cancelled");$("repoSubmit").disabled=false;$("repoCancel").disabled=false;dialog.querySelector(".close").disabled=false;render()}};

 function range(){if(!picks.size)return [-1,-1];let first=-1,last=-1;for(let i=0;i<rows.length;i++)if(picks.has(rows[i].id)){if(first<0)first=i;last=i}return [first,last]}
 const cardModes=document.createElement("div"),cardHint=document.createElement("div"),cardSort=document.createElement("button"),cardMove=document.createElement("button"),cardCancel=document.createElement("button"),cardStep=document.createElement("span");
 cardModes.className="repoMoveModes";cardHint.className="repoMoveHint";cardCancel.className="repoMoveCancel";for(const b of [cardSort,cardMove,cardCancel])b.type="button";
 cardModes.append(cardSort,cardMove);cardHint.append(cardStep,cardCancel);$("manageCount").parentElement.before(cardModes,cardHint);
 function resetCardNest(phase=""){cardNest=phase;cardParent=null;picks.clear();notice="";render()}
 cardSort.onclick=()=>resetCardNest();cardMove.onclick=()=>resetCardNest("parent");cardCancel.onclick=()=>leaveManagement("repository_manage_exit");
 async function finishCardNest(){if(!cardParent||!picks.size||saving)return;const {root,user}=scopedContext();if(!root||!user)return;const token=generation;saving=true;render();try{const success=await moveInto(root,user,cardParent,[...picks],undefined,crypto.randomUUID(),parents.map(f=>f.row));if(token!==generation)return;if(success){await loadScope(root,user.sub);cardNest="";cardParent=null}else{rows=await listRepositories(root,user.sub,false,{readOnly:true});picks=new Set([...picks].filter(id=>rows.some(r=>r.id===id)));if(!rows.some(r=>r.id===cardParent?.id)){cardNest="parent";cardParent=null;picks.clear()}}}catch(e){if(token===generation)notice=["manageOrderChanged","cloudManualRestricted"].includes(e.message)?e.message:"managePartial"}finally{saving=false;render()}}
 function agentAvailable(){const c=context();return !workspace.mirrorPushActive&&!c.backupBusy&&!!c.user&&!c.user.visitor&&!!c.root&&loaded&&!table.busy&&!(tableMode&&table.management)&&!navigating&&!refreshing&&!saving&&!moveWriting&&!movePending&&!mode&&document.body.dataset.page==="home"} function syncAgentState(){agentStorage.button.disabled=!agentAvailable();if(!agentStorage.button.disabled)agentStorage.syncVerification?.()} function syncMenuState(){const unavailable=workspace.mirrorPushActive||!loaded||navBusy()||!!mode||document.body.dataset.page!=="home";$("repoMenuRefresh").disabled=unavailable||table.busy;const toggle=$("repoMenuDirectory");toggle.disabled=unavailable||table.busy;const label=toggle.querySelector("span");label.dataset.t=tableMode?"cardDirectory":"tableDirectory";label.textContent=t(label.dataset.t);if(tableMode){if(!loaded&&!navBusy()&&document.body.dataset.page==="home")$("repoMenuRefresh").disabled=false;if(table.management){toggle.disabled=true;$("repoMenuRefresh").disabled=true}for(const id of ["repoMenuDelete","repoMenuEdit","repoMenuMove"])$(id).disabled=unavailable||table.busy||!!table.management||!table.total||(id==="repoMenuDelete"&&protectCloudDelete())}if(tableMode)syncTableAttention();syncAgentState();} function toolbar(){syncMenuState();if(agentStorage.button.disabled)agentStorage.closeMenu?.("unavailable");const title=$("manageModeTitle");title.textContent=mode?t(({delete:"manageDelete",edit:"manageEdit",move:"manageMove"})[mode]):"";for(const id of ["repoMenuDelete","repoMenuEdit","repoMenuMove"])$(id).disabled=workspace.mirrorPushActive||!loaded||!rows.length||saving||moveWriting||!!movePending||(id==="repoMenuDelete"&&protectCloudDelete());$("repoSearchBox").hidden=!!mode;$("repoManageTools").hidden=!mode;$("repoAdd").hidden=!!mode||document.body.dataset.page!=="home";$("repoAdd").disabled=workspace.mirrorPushActive;agentStorage.button.hidden=$("repoAdd").hidden;$("manageCount").textContent=mode==="edit"?t("managePickEdit"):t("manageSelected").replace("{n}",picks.size);$("manageNotice").textContent=notice?t(notice)+(details?" ("+details+")":""):"";$("repoManageTools").setAttribute("aria-busy",String(saving||moveWriting||!!movePending));const [first,last]=mode==="move"?range():[-1,-1];for(const k of ["Delete","Edit","Move"]){const b=$("manage"+k);b.hidden=true;b.setAttribute("aria-pressed",String(mode===k.toLowerCase()));b.disabled=saving||(k!=="Move"&&(moveWriting||!!movePending))}const moving=mode==="move";
 cardModes.hidden=!moving||!!study;cardHint.hidden=!moving||!cardNest;cardSort.textContent=t("moveSort");cardMove.textContent=t("moveNest");cardSort.setAttribute("aria-pressed",String(!cardNest));cardMove.setAttribute("aria-pressed",String(!!cardNest));cardCancel.textContent=t("repoCancel");cardStep.textContent=t(cardNest==="parent"?"moveStep1":"moveStep2")+(cardParent?" · "+cardParent.name:"");cardSort.disabled=cardMove.disabled=cardCancel.disabled=saving||moveWriting||!!movePending;

 manageExit.disabled=saving||(moving?!!moveCompletion:moveWriting||!!movePending);for(const k of ["All","Confirm"]){$("manage"+k).hidden=mode!=="delete";$("manage"+k).disabled=saving||!rows.length||(k==="Confirm"&&!picks.size)}$("manageAllText").textContent=t(picks.size===rows.length&&rows.length?"manageNone":"manageAll");$("manageUp").hidden=$("manageDown").hidden=mode!=="move";$("manageUp").disabled=saving||!!moveCompletion||!picks.size||first===0;$("manageDown").disabled=saving||!!moveCompletion||!picks.size||last===rows.length-1;if(moving&&cardNest){$("manageUp").hidden=$("manageDown").hidden=true;manageExit.disabled=saving||cardNest!=="items"||!picks.size;$("manageAll").hidden=cardNest!=="items";$("manageAll").disabled=saving;$("manageAllText").textContent=t(picks.size===rows.length-1?"manageNone":"manageAll");$("manageCount").textContent=cardNest==="parent"?"":t("manageSelected").replace("{n}",picks.size)}}
 async function enterManage(target="delete"){if(tableMode){if(target==="delete"&&protectCloudDelete()){status("cloudManualRestricted");return}if(loaded&&!navBusy())table.startManage(target);return}if(workspace.mirrorPushActive)return;if(target==="delete"&&protectCloudDelete()){status("cloudManualRestricted");return}if(!["delete","edit","move"].includes(target))return;if(refreshing||navigating||!loaded||saving||moveWriting||movePending||context().busy||document.body.dataset.page!=="home")return;mode=target;cardNest="";cardParent=null;picks.clear();notice="";details="";record("ui","repository_manage_"+target);render()}
 function toggle(id){if(mode==="move"&&cardNest){if(cardNest==="parent"){const r=rows.find(r=>r.id===id);if(!r||mapRow(r))return;cardParent=r;cardNest="items";picks.clear();render();return}if(id===cardParent?.id)return;if(picks.has(id))picks.delete(id);else picks.add(id);refreshSelection([id]);return}const i=mode==="move"?rows.findIndex(r=>r.id===id):-1,[first,last]=mode==="move"?range():[-1,-1];if(mode==="move"&&picks.size){if(picks.has(id)&&i!==first&&i!==last||!picks.has(id)&&i!==first-1&&i!==last+1){notice="manageContinuous";toolbar();record("ui","repository_select_rejected");return}}if(picks.has(id))picks.delete(id);else picks.add(id);notice="";details="";record("ui","repository_select",{count:picks.size});refreshSelection([id])}
 for(const k of ["Delete","Edit","Move"])$("manage"+k).onclick=()=>{if(k==="Delete"&&protectCloudDelete())return;if(saving||(k!=="Move"&&(moveWriting||movePending)))return;mode=k.toLowerCase();picks.clear();notice="";details="";record("ui","repository_manage_"+mode);render()};
 function leaveManagement(event,chain){
  const y=scrollY();
  mode="";cardNest="";cardParent=null;picks.clear();notice="";details="";
  record("ui",event,chain?{chainId:chain.chainId}:{});
  render();
  if(scrollY()!==y)scrollTo(y);
 }
 function settleMoveCompletion(ok){
  const chain=moveCompletion;
  if(!chain)return;
  moveCompletion=null;
  if(ok){
   leaveManagement("repository_manage_move_complete",chain);
   record("ui","repository_manage_resume",{chainId:chain.chainId});
  }else render();
  observeFrame(record,chain,()=>document.body.dataset.page==="home");
  finishInteraction(record,chain,ok?"complete":"error");
 }
 manageExit.onclick=()=>{
  if(saving)return;
  if(mode==="move"&&cardNest){void finishCardNest();return}
  if(mode!=="move"){
   if(!moveWriting&&!movePending)leaveManagement("repository_manage_exit");
   return;
  }
  if(moveCompletion||hold||dragging)return;
  moveCompletion=beginInteraction(record,"repository_manage_move_done");
  record("ui","repository_manage_move_done",{chainId:moveCompletion.chainId});
  if(!movePending&&!moveWriting){settleMoveCompletion(true);return}
  toolbar();
  if(!moveWriting)void flushMove();
 };
 let searchTimer,searchChain=null,composing=false;const searchInput=$("repoSearch");function finishSearch(outcome="complete"){clearTimeout(searchTimer);searchTimer=null;const pending=searchChain;searchChain=null;if(!pending)return;finishInteraction(record,pending.chain,outcome)}function searchChanged(){if(composing)return;if(tableMode){table.setQuery(searchInput.value);$("repoClearSearch").hidden=!searchInput.value;return}const token=generation;if(searchChain&&searchChain.generation!==token)finishSearch("cancelled");if(!searchChain){const chain=beginInteraction(record,"repository_search");searchChain={chain,generation:token};observeFrame(record,chain,()=>generation===token&&document.body.dataset.page==="home")}queueFilter();clearTimeout(searchTimer);searchTimer=setTimeout(()=>{if(generation===token&&context().user&&document.body.dataset.page==="home"){record("ui","repository_search",{chainId:searchChain?.chain.chainId,durationMs:Math.round(performance.now()-(searchChain?.chain.start??performance.now()))});finishSearch()}else finishSearch("cancelled")},S.logDelayMs)}searchInput.oninput=searchChanged;searchInput.addEventListener("compositionstart",()=>{composing=true});searchInput.addEventListener("compositionend",()=>{composing=false;searchChanged()});searchInput.addEventListener("focus",()=>{const chain=beginInteraction(record,"repository_search_focus");observeFrame(record,chain,()=>document.activeElement===searchInput);finishInteraction(record,chain)});
 $("repoClearSearch").onclick=()=>{searchInput.value="";composing=false;searchChanged();searchInput.focus()};
 $("manageAll").onclick=()=>{if(saving)return;const eligible=rows.filter(r=>mode!=="move"||!cardNest||r.id!==cardParent?.id);picks=picks.size===eligible.length?new Set():new Set(eligible.map(r=>r.id));record("ui","repository_select_all",{count:picks.size});render()};
 function openEdit(r,avatarRoot=null){if(workspace.mirrorPushActive)return;reset();editing=r.id;icon=r.icon;keepAvatar=!!r.hasAvatar;const bytes=r.avatar||avatarCache.get(r.id)?.bytes;avatar=bytes?new Blob([bytes],{type:"image/png"}):null;$("repoName").value=r.name;$("repoDescription").value=r.description;$("repoCreateTitle").dataset.t="manageEdit";$("repoCreateTitle").textContent=t("manageEdit");$("repoSubmit").dataset.t="manageSave";$("repoSubmit").textContent=t("manageSave");preview();showRepositoryForm("repository_edit_open");if(keepAvatar&&!avatar){const {root,user}=scopedContext(),token=generation;loadRepositoryAvatar(avatarRoot||root,user.sub,r.id).then(bytes=>{if(token===generation&&editing===r.id&&keepAvatar&&dialog.open&&bytes){avatar=new Blob([bytes],{type:"image/png"});preview()}}).catch(()=>{})}}
 function scheduleMove(){clearTimeout(moveTimer);const delay=Math.max(0,Math.min(cfg.moveDebounceMs,cfg.moveMaxWaitMs-(performance.now()-moveFirst)));moveTimer=setTimeout(flushMove,delay)}
 async function flushMove(){
  clearTimeout(moveTimer);moveTimer=null;
  if(moveWriting||!movePending)return;
  const task=movePending;movePending=null;moveWriting=true;
  const {root,user}=scopedContext(),token=generation,started=performance.now();
  let committed=false;
  const metrics=()=>({chainId:moveCompletion?.chainId,method:task.method,count:task.count,coalesced:task.operations,durationMs:Math.round(performance.now()-started),queueWaitMs:Math.round(started-task.started)});
  try{
   await saveRepositoryOrder(root,user.sub,task.order,task.expected);
   if(token!==generation)return;
   committed=true;notice="";details="";
   record("storage","repository_reorder",{...metrics(),ok:true});
  }catch(e){
   if(token!==generation)return;
   movePending=null;rows=task.previous;rebuildTree();notice="manageOrderChanged";details=errorCode(e);
   record("storage","repository_reorder",{...metrics(),ok:false,errors:[{code:details,stage:"order_commit"}]});
   record("error","repository_reorder_failed",{chainId:moveCompletion?.chainId,code:details});
  }finally{
   moveWriting=false;
   if(token===generation){
    if(movePending){
     if(moveCompletion)void flushMove();
     else{render();scheduleMove()}
    }else if(moveCompletion)settleMoveCompletion(committed);
    else render();
   }
  }
 }
 function reorder(position,method){if(saving||cardNest||moveCompletion||!picks.size)return;const {root,user,busy}=scopedContext();if(!user||!root||busy)return;const [first]=range(),count=picks.size,previous=rows.slice(),expected=previous.map(r=>r.id);if(position===first)return;try{tree.move(first,count,position)}catch{notice="manageContinuous";toolbar();return}rows=tree.range();treeRows=rows;treeLength=rows.length;filterKey=null;filtered=null;const order=rows.map(r=>r.id);if(!movePending){moveFirst=performance.now();movePending={previous,expected,order,method,count,operations:1,started:moveFirst}}else{Object.assign(movePending,{order,method,count,operations:movePending.operations+1})}renderWindow();toolbar();scheduleMove()}
 $("manageUp").onclick=()=>reorder(range()[0]-1,"up");$("manageDown").onclick=()=>reorder(range()[0]+1,"down");
 function bindHold(b,id){b.onpointerdown=e=>{if(mode!=="move"||cardNest||saving||moveCompletion||e.button!==0||hold)return;const x=e.clientX,y=e.clientY,pid=e.pointerId;hold={id,pid,x,y,timer:setTimeout(()=>{if(!hold||hold.pid!==pid)return;if(!picks.has(id)){picks=new Set([id]);record("ui","repository_select",{count:1})}dragging=true;drop=null;record("ui","repository_drag_start",{count:picks.size});try{b.setPointerCapture(pid)}catch{};refreshSelection(nodes.keys())},cfg.holdMs)};if(e.target.closest(".repoGrip"))e.preventDefault()}}
 window.addEventListener("pointermove",e=>{if(!hold||hold.pid!==e.pointerId)return;if(!dragging){if(Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>10){clearTimeout(hold.timer);hold=null}return}if(e.cancelable)e.preventDefault();const cards=[...$("repoList").querySelectorAll(".repoCard")];cards.forEach(b=>b.classList.remove("dropTarget"));const [first,last]=range(),rect=list.getBoundingClientRect();const target=Math.max(0,Math.min(rows.length,Math.floor((e.clientY-rect.top+cfg.cardHeight/2)/cfg.cardHeight)));drop=target<=first?target:target>last?target-picks.size:first;const targetRow=rows[target];if(targetRow)nodes.get(targetRow.id)?.b.classList.add("dropTarget")},{passive:false});
 function endHold(e,cancel){if(!hold||hold.pid!==e.pointerId)return;clearTimeout(hold.timer);hold=null;if(!dragging)return;const target=drop;drop=null;if(!cancel&&target!==null){if(target===range()[0])render();else reorder(target,"drag")}else render();setTimeout(()=>{dragging=false},0)}
 window.addEventListener("pointerup",e=>endHold(e,false));window.addEventListener("pointercancel",e=>endHold(e,true));
 $("manageConfirm").onclick=()=>{if(saving||!picks.size)return;$("manageDeleteText").textContent=t("manageDeleteWarning").replace("{n}",picks.size);$("manageDeleteDialog").showModal()};
 let deleteRunning=false,deleteCancelRequested=false;
 const deleteDialog=$("manageDeleteDialog"),deleteCancel=$("manageDeleteCancel"),deleteApply=$("manageDeleteApply");
 const deleteMeter=document.createElement("progress"),deleteCount=document.createElement("p");
 deleteMeter.className="repoDeleteProgress";deleteMeter.hidden=deleteCount.hidden=true;
 deleteMeter.setAttribute("aria-label","Delete progress");deleteCount.setAttribute("role","status");
 deleteApply.before(deleteCount,deleteMeter);
 deleteDialog.addEventListener("cancel",e=>{if(deleteRunning){e.preventDefault();deleteCancelRequested=true;deleteCancel.disabled=true}});
 deleteCancel.onclick=()=>{if(deleteRunning){deleteCancelRequested=true;deleteCancel.disabled=true;return}deleteDialog.close()};
 deleteApply.onclick=async()=>{if(protectCloudDelete()){deleteDialog.close();status("cloudManualRestricted");return}
 if(nodeDelete){
  const request=nodeDelete;nodeDelete=null;deleteDialog.close();
  if(map===request.map&&!navBusy())await request.remove();
  return;
 }
 const {root,user,busy}=scopedContext();
 if(deleteRunning||saving||!user||!root||busy||!picks.size||workspace.mirrorPushActive)return;
 const token=generation,ids=[...picks],started=performance.now(),taskId=crypto.randomUUID();
 saving=deleteRunning=true;deleteCancelRequested=false;deleteApply.disabled=true;
 deleteMeter.hidden=deleteCount.hidden=false;deleteMeter.max=ids.length;deleteMeter.value=0;
 deleteCount.textContent="0 / "+ids.length;toolbar();
 const deleted=[],failed=[],errors=[];let orderSaved=true;
 try{
  if(root.queryPermission&&await root.queryPermission({mode:"readwrite"})!=="granted"){
   if(await root.requestPermission({mode:"readwrite"})!=="granted")throw new DOMException("Denied","NotAllowedError");
  }
  // Each repository is a separate structural transaction. Cancellation is
  // cooperative at transaction boundaries, never during a physical deletion.
  // A permission prompt can remain open while the user requests cancellation;
  // recheck the flag before starting the first irreversible operation.
  for(const id of ids){
   if(deleteCancelRequested||token!==generation)break;
   if(deleteCancelRequested||token!==generation)break;
   const result=await deleteRepositories(root,user.sub,[id]);
   deleted.push(...result.deleted);failed.push(...result.failed);
   errors.push(...result.errors);orderSaved=orderSaved&&result.orderSaved;
   deleteMeter.value=deleted.length+failed.length;
   deleteCount.textContent=deleteMeter.value+" / "+ids.length;
   if(result.failed.length||!result.orderSaved)break;
  }
  if(token===generation){
   workspace.invalidate();const gone=new Set(deleted);
   rows=rows.filter(r=>!gone.has(r.id));
   picks=new Set([...ids].filter(id=>!gone.has(id)));
   notice=failed.length||!orderSaved||deleteCancelRequested||deleted.length!==ids.length?"managePartial":"";
   details=[...new Set(errors.map(e=>e.code+" @ "+e.stage))].join(", ");
   record("storage","repository_batch_delete",{taskId,ok:!failed.length&&orderSaved&&!deleteCancelRequested&&deleted.length===ids.length,count:ids.length,succeeded:deleted.length,failed:failed.length,cancelled:deleteCancelRequested,orderSaved,errors,durationMs:Math.round(performance.now()-started)});
  }
 }catch(e){
  if(token===generation){
   notice="managePartial";details=errorCode(e);
   // An error may occur after a physical delete but before the directory index
   // is updated. Reconcile from disk instead of trusting the stale UI rows.
   try{const actual=await listRepositories(root,user.sub,false,{readOnly:true});
    if(token===generation){const present=new Set(actual.map(row=>row.id));
     rows=rows.filter(row=>present.has(row.id));picks=new Set(ids.filter(id=>present.has(id)));
     workspace.invalidate();
    }
   }catch(reconcileError){details+="; reconcile: "+errorCode(reconcileError)}
   record("storage","repository_batch_delete",{taskId,ok:false,count:ids.length,succeeded:deleted.length,errors:[{code:details,stage:"delete"}]});
  }
 }finally{
  saving=deleteRunning=false;deleteApply.disabled=false;deleteCancel.disabled=false;
  deleteMeter.hidden=deleteCount.hidden=true;
  if(deleteDialog.open)deleteDialog.close();
  if(token===generation)render();
 }
 };
 document.addEventListener("localechange",()=>{paintType();navLabels();render();studyHeader()});
 async function refresh(){if(tableMode){if(!navBusy()&&!table.management){const token=generation,ok=await table.refresh(true);if(token!==generation||!tableMode)return;loaded=ok||loaded;if(ok)loadFailure=null}render();return}if(workspace.mirrorPushActive||!loaded||navBusy()||mode||document.body.dataset.page!=="home")return;const {root,user}=scopedContext();if(!root||!user)return;const token=++generation,start=performance.now();refreshing=true;workspace.invalidate();const count=expanded.size;expanded.clear();flushExpanded();resetBranches();avatarCache.clear();avatarPending.clear();record("ui","repository_refresh",{collapsed:count});render();try{await refreshBranchIndex(user.sub,root);if(token!==generation)return;const fresh=await listRepositories(root,user.sub,false);if(token!==generation)return;rows=fresh;record("storage","repository_refresh",{ok:true,count:rows.length,durationMs:Math.round(performance.now()-start)})}catch(e){if(token===generation){record("storage","repository_refresh",{ok:false,code:errorCode(e)});status("failed")}}finally{if(token===generation){refreshing=false;render()}}} return {get study(){return study},get agentStorageRoot(){return nestedMap?baseContext().root:study},enterStudy,get canBackup(){return !map&&loaded&&!navBusy()&&!mode&&!table.management},openHelpImages:(items,options)=>workspace.openHelpImages(items,options),get mirrorPushActive(){return workspace.mirrorPushActive},get workspaceName(){return workspace.name},beginLocalMirror:mode=>{if(navBusy()||!selected||document.body.dataset.page!==CORE.routes.workspace)return null;const w=workspace.beginLocalMirror(mode);if(!w)return null;const container=[...parents.map(p=>p.row.id),selected].join("/");toolbar();return {...w,container,async release(options){try{await w.release(options)}finally{toolbar()}}}},refreshCloudWorkspace:(stream,chainId,scanned)=>workspace.refreshCloud(stream,chainId,scanned),closeAgentMenu:(reason)=>agentStorage.closeMenu(reason),resumeAgentStorage:()=>agentStorage.resume(),agentOperationScope:()=>context().user&&context().root&&loaded?{id:(tableMode&&document.body.dataset.page==="home"?table.path.at(-1)?.id:parents.at(-1)?.row.id)||"root"}:null,agentScope:()=>agentAvailable()?{id:(tableMode?table.path.at(-1)?.id:parents.at(-1)?.row.id)||"root",name:(tableMode?table.path.at(-1)?.name:parents.at(-1)?.row.name)||""}:null,route,beforeRoute,load,enterManage,openCreate,back,goRoot:()=>returnRoot("workspace_dock"),workspaceClose:()=>agentStorage.workspaceClose(),workspaceRoute:()=>agentStorage.workspaceRoute(),closeWorkspaceMenu(){const menu=document.getElementById("wsMenu");if(!menu||menu.hidden)return false;document.getElementById("wsLibrary")?.click();return true},refresh,toggleDirectory,async invalidateTableDirectory(){const {root,user}=context();if(root&&user){await invalidateDirectory(repositoryStorageIdentity(root,user.sub));if(view&&view.root!==root)await invalidateDirectory(repositoryStorageIdentity(view.root,user.sub))}},syncMenuState,clear(){moveDialog.abort();recoveryPending=false;loadFailure=null;view=null;resetStudy();tableMode=false;table.reset();finishSearch("cancelled");finishInteraction(record,moveCompletion,"cancelled");moveCompletion=null;composing=false;refreshing=false;flushExpanded();explorerReturn=null;expanded.clear();explorerOwner="";resetBranches();scope=null;parents=[];navigating=false;workspace.close();workspace.invalidate();generation++;for(const n of nodes.values()){releasePicture(n.av);n.wrap.remove()}nodes.clear();releasePicture($("repoAvatarPreview"));avatarCache.clear();avatarPending.clear();rows=[];loaded=false;selected=null;avatar=null;mode="";cardNest="";cardParent=null;picks.clear();notice="";details="";$("repoSearch").value="";if($("manageDeleteDialog").open)$("manageDeleteDialog").close();if(crop.open)crop.close();if(dialog.open)dialog.close();render()},get loaded(){return loaded},get loadFailure(){return loadFailure},get saving(){return map?.busy||table.busy||refreshing||navigating||saving||moveWriting||!!movePending||workspace.busy},get selected(){return selected}};
}
