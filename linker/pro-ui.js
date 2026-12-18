// Shared control surface; use the Project's global palette and active locale.
const messages={
 "zh-TW":{member:"會員專屬",pending:"等待同步",uploading:"同步中",file_upload:"同步中",file_download:"下載中",downloaded:"下載完成",retry:"等待重新連線",conflict:"同步衝突",synced:"已同步",connecting:"正在連線",unavailable:"Pro 暫時不可用"},
 en:{member:"Members only",pending:"Waiting to sync",uploading:"Syncing",file_upload:"Syncing",file_download:"Downloading",downloaded:"Downloaded",retry:"Reconnecting",conflict:"Sync conflict",synced:"Synced",connecting:"Connecting",unavailable:"Pro unavailable"},
 fr:{member:"Réservé aux membres",pending:"En attente",uploading:"Synchronisation",file_upload:"Synchronisation",file_download:"Téléchargement",downloaded:"Téléchargé",retry:"Reconnexion",conflict:"Conflit",synced:"Synchronisé",connecting:"Connexion",unavailable:"Pro indisponible"},
 ja:{member:"会員専用",pending:"同期待ち",uploading:"同期中",file_upload:"同期中",file_download:"ダウンロード中",downloaded:"ダウンロード完了",retry:"再接続中",conflict:"同期の競合",synced:"同期済み",connecting:"接続中",unavailable:"Pro を利用できません"},
 es:{member:"Solo miembros",pending:"Pendiente",uploading:"Sincronizando",file_upload:"Sincronizando",file_download:"Descargando",downloaded:"Descargado",retry:"Reconectando",conflict:"Conflicto",synced:"Sincronizado",connecting:"Conectando",unavailable:"Pro no disponible"},
 hi:{member:"केवल सदस्य",pending:"सिंक की प्रतीक्षा",uploading:"सिंक हो रहा है",file_upload:"सिंक हो रहा है",file_download:"डाउनलोड हो रहा है",downloaded:"डाउनलोड पूरा",retry:"पुनः कनेक्ट हो रहा है",conflict:"सिंक टकराव",synced:"सिंक पूरा",connecting:"कनेक्ट हो रहा है",unavailable:"Pro अनुपलब्ध"}
};
export function proProgress(value,locale="en"){
 const t=messages[locale]??messages.en,determinate=Number.isFinite(value?.done)&&Number.isFinite(value?.total)&&value.total>0&&value.done>=0&&value.done<=value.total;
 return {label:t[value?.state]??"",determinate,done:determinate?value.done:0,total:determinate?value.total:0,member:t.member};
}
export function mountProUI({document,chooseBasic,choosePro}){
 let mode="basic",member=false,busy=false,visible=false,status=null;
 const panels=[...document.querySelectorAll("[data-pro-selector]")],progress=[...document.querySelectorAll("[data-pro-progress]")];
 function paint(){
  const v=proProgress(status,document.documentElement.lang);
  for(const p of panels){p.hidden=!visible;for(const b of p.querySelectorAll("button")){b.disabled=busy||(b.dataset.mode==="pro"&&!member);b.setAttribute("aria-pressed",String(b.dataset.mode===mode));if(b.dataset.mode==="pro"){b.title=member?"":v.member;b.setAttribute("aria-label",member?"Pro":"Pro · "+v.member)}}}
  for(const p of progress){p.hidden=!visible||mode!=="pro"||!status;p.querySelector("[data-pro-status]").textContent=v.label;const bar=p.querySelector("progress");bar.hidden=["synced","downloaded","conflict","retry","unavailable"].includes(status?.state);if(v.determinate){bar.max=v.total;bar.value=v.done}else bar.removeAttribute("value")}
 }
 for(const p of panels)p.addEventListener("click",e=>{const b=e.target.closest("button[data-mode]");if(!b||b.disabled)return;if(b.dataset.mode==="basic"){chooseBasic();return}if(!member){status={state:"unavailable"};paint();return}choosePro()});
 return {update({selected,allowed,working,show}={}){if(selected)mode=selected;if(allowed!==undefined)member=allowed;if(working!==undefined)busy=working;if(show!==undefined)visible=show;paint()},progress(value){status=value;paint()},paint};
}
