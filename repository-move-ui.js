// All text uses the central locale and all surfaces inherit the active palette.
export function createRepositoryMoveDialog(t){
 const dialog=document.createElement("dialog");dialog.className="repoRelocateDialog";dialog.setAttribute("aria-labelledby","repoRelocateTitle");
 const el=(tag,cls="")=>Object.assign(document.createElement(tag),{className:cls});
 const head=el("h2"),body=el("div","repoRelocateBody"),label=el("small"),path=el("p","repoRelocateTarget"),summary=el("p"),list=el("ul","repoRelocateList"),current=el("p"),progress=el("progress"),stats=el("div","repoRelocateStats"),count=el("span"),percent=el("strong"),status=el("small"),buttons=el("div","repoActions"),cancel=el("button"),confirm=el("button","repoRelocateConfirm");
 head.id="repoRelocateTitle";cancel.type=confirm.type="button";progress.max=1;progress.setAttribute("aria-labelledby",head.id);status.setAttribute("role","status");stats.append(count,percent);body.append(label,path,summary,list,current,progress,stats,status);buttons.append(cancel,confirm);dialog.append(head,body,buttons);document.body.append(dialog);
 let state="closed",controller=null,plan=null,resolve=null,last={done:0,total:1,name:""};
 function paint(){
  const running=state==="moving"||state==="rollback",confirming=state==="confirm",terminal=!running&&!confirming;
  head.textContent=t({confirm:"moveConfirm",moving:"moveProgress",rollback:"moveRollback",done:"moveDone",cancelled:"moveCancelled",error:"moveFailed",rollbackFailed:"moveRollbackFailed",blocked:"moveFailed"}[state]||"moveConfirm");
  label.textContent=t("moveTarget");path.textContent=plan?.path||"";summary.textContent=t("manageSelected").replace("{n}",String(plan?.rows.length||0));summary.hidden=list.hidden=!confirming;current.hidden=progress.hidden=stats.hidden=!running;
  const d=last.detail,stage=d?.stage;
  current.textContent=[last.name,stage?t("moveStage_"+stage):""].filter(Boolean).join(" · ");
  progress.max=Math.max(1,last.total);const fraction=stage==="copy"?Math.min(.99,.85*(d.totalBytes?d.bytes/d.totalBytes:d.totalFiles?d.files/d.totalFiles:0)):stage==="verify"?.85:0;
  if(stage==="scan"||stage==="cloud"){progress.removeAttribute("value");percent.textContent="—"}else{progress.value=Math.min(last.total,last.done+fraction);percent.textContent=Math.min(state==="moving"?99:100,Math.floor(progress.value/Math.max(1,last.total)*100))+"%"}
  count.textContent=last.done+" / "+last.total+(d?.totalFiles!==undefined?" · "+d.files+"/"+d.totalFiles+" "+t("moveFiles")+" · "+(d.bytes/1048576).toFixed(2)+"/"+(d.totalBytes/1048576).toFixed(2)+" MiB":"");
  status.textContent=t(state==="blocked"?"cloudManualRestricted":state==="rollback"?"moveRollbackHint":state==="rollbackFailed"?"moveRollbackFailedHint":state==="cancelled"?"moveCancelledHint":state==="error"?"moveFailedHint":state==="moving"?"moveProgressHint":state==="confirm"?"moveConfirmHint":"moveDoneHint");
  cancel.textContent=t(confirming?"repoCancel":state==="rollback"?"moveCancelling":running?"moveCancel":"manageDone");cancel.disabled=state==="rollback";confirm.textContent=t("moveConfirm");confirm.hidden=!confirming;
 }
 function close(value){dialog.close();state="closed";resolve?.(value);resolve=null}
 cancel.onclick=()=>{if(state==="moving"){controller.abort();state="rollback";paint()}else if(state!=="rollback")close(state==="done")};
 dialog.addEventListener("cancel",e=>{e.preventDefault();cancel.click()});
 document.addEventListener("localechange",()=>{if(dialog.open)paint()});
 return {abort(){if(state==="moving"){controller?.abort();state="rollback";paint()}else if(state==="confirm")close(false)},get active(){return state!=="closed"},show(next,execute){
  if(state!=="closed")return Promise.resolve(false);
  plan=next;state="confirm";last={done:0,total:plan.rows.length,name:""};list.replaceChildren(...plan.rows.map(row=>{const li=el("li");li.textContent=row.name;return li}));paint();dialog.showModal();
  return new Promise(r=>{resolve=r;confirm.onclick=async()=>{if(state!=="confirm")return;state="moving";controller=new AbortController();paint();try{
   await execute(controller.signal,p=>{last=p;if(p.phase==="rollback")state="rollback";paint()});state="done";
  }catch(e){state=e.message==="cloudManualRestricted"?"blocked":e.message==="moveRollbackFailed"?"rollbackFailed":controller.signal.aborted&&e.name==="AbortError"?"cancelled":"error"}finally{controller=null;paint()}}});
 }};
}

// Shared status-only modal: same palette, sizing and progress styles as the
// repository move dialog. Unknown work remains indeterminate, never fake %.
export function createFrozenProgress(t,{title,stage="storageVerifying"}={}){
 const el=(tag,cls="")=>Object.assign(document.createElement(tag),{className:cls});
 const dialog=el("dialog","repoFrozenProgress"),head=el("h2"),body=el("div","repoRelocateBody"),label=el("p"),bar=el("progress"),stats=el("div","repoRelocateStats"),count=el("span"),percent=el("strong"),hint=el("small");
 const id="repo-operation-"+crypto.randomUUID();head.id=id;dialog.setAttribute("aria-labelledby",id);bar.setAttribute("aria-labelledby",id);label.setAttribute("role","status");
 stats.append(count,percent);body.append(label,bar,stats,hint);dialog.append(head,body);
 let state={stage},closed=false;
 const paint=()=>{head.textContent=t(title);label.textContent=t(state.stage||"storageVerifying");hint.textContent=t("operationLocked");
  if(Number.isFinite(state.total)&&state.total>0&&Number.isFinite(state.done)){
   const done=Math.min(state.total,Math.max(0,state.done));bar.max=state.total;bar.value=done;count.textContent=done+" / "+state.total;percent.textContent=Math.floor(done/state.total*100)+"%";
  }else{bar.removeAttribute("value");count.textContent=Number.isFinite(state.done)?String(state.done):"";percent.textContent="—"}
 };
 const update=value=>{if(closed)return;state=value;paint()};
 dialog.addEventListener("cancel",e=>e.preventDefault());document.addEventListener("localechange",paint);paint();document.body.append(dialog);dialog.showModal();
 return {update,close(){if(closed)return;closed=true;document.removeEventListener("localechange",paint);if(dialog.open)dialog.close();dialog.remove()}};
}
