import {CORE} from "./linkcore.js?v=0010";
import {listRepositories,createRepository} from "./repositories.js?v=0010";
export function initRepositories({t,page,record,context,status}){
 const $=id=>document.getElementById(id),cfg=CORE.repositories;
 let rows=[],loaded=false,generation=0,selected=null,icon=cfg.icons[0],avatar=null,urls=[],saving=false,img=null,zoom=1,dx=0,dy=0,drag=null,createError="";
 const dialog=$("repoCreateDialog"),crop=$("repoCropDialog"),canvas=$("repoCropCanvas"),ctx=canvas.getContext("2d");
 const revoke=()=>{urls.forEach(u=>URL.revokeObjectURL(u));urls=[]};
 function picture(target,key,bytes){target.replaceChildren();if(bytes){const u=URL.createObjectURL(bytes instanceof Blob?bytes:new Blob([bytes],{type:"image/png"}));urls.push(u);const im=document.createElement("img");im.alt="";im.src=u;target.append(im)}else{const template=[...$("repoIcons").querySelectorAll("button")].find(b=>b.dataset.icon===key);if(template)target.append(template.querySelector("svg").cloneNode(true))}}
 function preview(){picture($("repoAvatarPreview"),icon,avatar);for(const b of $("repoIcons").querySelectorAll("button"))b.setAttribute("aria-pressed",String(!avatar&&b.dataset.icon===icon))}
 function render(){revoke();const list=$("repoList");list.replaceChildren();$("repoEmpty").hidden=!loaded||rows.length!==0;$("repoAdd").classList.toggle("attention",loaded&&rows.length===0);$("repoAdd").disabled=!loaded||saving;for(const r of rows){const b=document.createElement("button");b.type="button";b.className="repoCard";const av=document.createElement("span");av.className="repoAvatar";picture(av,r.icon,r.avatar);const info=document.createElement("span");info.className="repoInfo";const name=document.createElement("span");name.textContent=r.name;const desc=document.createElement("small");desc.textContent=r.description||t("repoNoFiles");info.append(name,desc);const time=document.createElement("time");time.className="repoTime";const date=new Date(r.updatedAt);time.textContent=Number.isFinite(date.getTime())?new Intl.DateTimeFormat(document.documentElement.lang,{dateStyle:"short",timeStyle:"short"}).format(date):"";b.append(av,info,time);b.onclick=()=>{if(saving||context().busy)return;selected=r.id;record("ui","repository_open");page("workspace")};list.append(b)}if(dialog.open)preview();$("repoCreateStatus").textContent=createError?t(createError):""}
 function route(id){$("repoAdd").hidden=id!=="home";$("repoBack").hidden=id!=="workspace";if(id==="home")render()}
 async function load(root,owner){const token=++generation;loaded=false;rows=[];render();try{const result=await listRepositories(root,owner);if(token!==generation)return;rows=result;loaded=true;render();record("storage","repository_list",{ok:true})}catch(e){if(token!==generation)return;record("storage","repository_list",{ok:false});status(e.message==="mismatch"?"mismatch":"failed")}}
 function reset(){icon=cfg.icons[0];avatar=null;createError="";$("repoForm").reset();$("repoCreateStatus").textContent="";preview()}
 $("repoAdd").onclick=()=>{if(!loaded||saving||context().busy)return;reset();dialog.showModal();record("ui","repository_create_open")};
 $("repoBack").onclick=()=>{selected=null;record("ui","repository_back");page("home")};
 $("repoCancel").onclick=()=>dialog.close();
 dialog.addEventListener("close",()=>{if(!saving)record("ui","repository_create_close");if(crop.open)crop.close()});
 dialog.addEventListener("cancel",e=>{if(saving)e.preventDefault()});dialog.addEventListener("pointerdown",e=>{if(saving)e.stopImmediatePropagation()},true);
 for(const b of $("repoIcons").querySelectorAll("button"))b.onclick=()=>{icon=b.dataset.icon;avatar=null;preview();record("ui","repository_default_icon")};
 function err(key){createError=key;$("repoCreateStatus").textContent=t(key)}
 function bounds(){const scale=Math.max(256/img.width,256/img.height)*zoom;return {w:img.width*scale,h:img.height*scale}}
 function drawCrop(){if(!img)return;const {w,h}=bounds();dx=Math.max((256-w)/2,Math.min((w-256)/2,dx));dy=Math.max((256-h)/2,Math.min((h-256)/2,dy));ctx.clearRect(0,0,256,256);ctx.drawImage(img,(256-w)/2+dx,(256-h)/2+dy,w,h)}
 $("repoImage").onchange=async()=>{const f=$("repoImage").files[0];$("repoImage").value="";if(!f)return;const token=generation;try{if(!["image/png","image/jpeg","image/webp"].includes(f.type)||f.size>cfg.sourceImageMax)throw Error();const bitmap=await createImageBitmap(f);if(token!==generation||!dialog.open){bitmap.close();return}img?.close();img=bitmap;zoom=1;dx=dy=0;$("repoZoom").value="1";drawCrop();crop.showModal();record("ui","repository_image_select")}catch{err("repoImageInvalid");record("error","repository_image_invalid")}};
 $("repoZoom").oninput=()=>{zoom=Number($("repoZoom").value);drawCrop()};
 canvas.onpointerdown=e=>{drag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId)};
 canvas.onpointermove=e=>{if(drag?.id!==e.pointerId)return;const rect=canvas.getBoundingClientRect();dx+=(e.clientX-drag.x)*256/rect.width;dy+=(e.clientY-drag.y)*256/rect.height;drag={id:e.pointerId,x:e.clientX,y:e.clientY};drawCrop()};
 canvas.onpointerup=canvas.onpointercancel=()=>{drag=null};
 $("repoCropCancel").onclick=()=>crop.close();
 crop.addEventListener("close",()=>{img?.close();img=null;drag=null});
 $("repoCropApply").onclick=()=>{const token=generation;canvas.toBlob(blob=>{if(token!==generation||!crop.open||!dialog.open)return;if(!blob||blob.size>cfg.imageMax){crop.close();err("repoImageInvalid");return}avatar=blob;crop.close();preview();record("ui","repository_image_apply")},"image/png")};
 $("repoForm").onsubmit=async e=>{e.preventDefault();const {user,root,busy}=context();if(!user||!root||busy||saving)return;const token=generation;saving=true;$("repoSubmit").disabled=true;$("repoCancel").disabled=true;dialog.querySelector(".close").disabled=true;try{const r=await createRepository(root,user.sub,{name:$("repoName").value,description:$("repoDescription").value,icon,avatar});if(token!==generation)return;rows.unshift(r);record("storage","repository_create",{ok:true});dialog.close();render()}catch(e){if(token!==generation)return;err(["repoInvalid","repoImageInvalid","mismatch"].includes(e.message)?e.message:"failed");record("storage","repository_create",{ok:false})}finally{saving=false;$("repoSubmit").disabled=false;$("repoCancel").disabled=false;dialog.querySelector(".close").disabled=false;render()}};
 document.addEventListener("localechange",render);
 return {route,load,clear(){generation++;rows=[];loaded=false;selected=null;avatar=null;if(crop.open)crop.close();if(dialog.open)dialog.close();render()},get selected(){return selected}};
}
