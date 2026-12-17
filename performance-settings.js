import {CORE} from "./linkcore.js?v=0153";
import {performanceController as controller} from "./performance-controller.js?v=0153";
import {noteFramePressure} from "./foreground-performance.js?v=0153";
import {initSyncSettings} from "./sync-settings-ui.js?v=0153";
import {perf} from "./performance-monitor.js?v=0153";
export function initPerformanceSettings({record,openMenu,getSyncContext=()=>null,getSyncSession=()=>null}){const $=id=>document.getElementById(id),mode=$("performanceMode"),level=$("performanceLevel"),form=$("performanceForm"),fields=[...form.querySelectorAll("[data-perf-field]")];const sync=initSyncSettings({record,getContext:getSyncContext,getSession:getSyncSession});for(let i=1;i<=CORE.performance.levels.length;i++)level.add(new Option("L"+i,String(i)));for(const input of fields){const [lo,hi]=CORE.performance.limits[input.dataset.perfField];input.min=lo;input.max=hi;input.step=input.dataset.perfField==="timeWeight"?"any":"1"}function toggle(){level.disabled=mode.value==="auto";$("performanceCustom").hidden=mode.value!=="custom";for(const input of fields)input.disabled=mode.value!=="custom"}function render(){const c=controller.config;mode.value=c.mode;level.value=c.level;for(const input of fields)input.value=c[input.dataset.perfField];toggle()}mode.onchange=toggle;level.onchange=()=>{if(mode.value==="custom")for(const input of fields)if(input.dataset.perfField in CORE.performance.levels[Number(level.value)-1])input.value=CORE.performance.levels[Number(level.value)-1][input.dataset.perfField]};$("performanceSettings").onclick=()=>{openMenu(false);render();$("performanceDialog").showModal();sync.open()};form.onsubmit=e=>{e.preventDefault();if(!sync.save())return;controller.set({mode:mode.value,level:Number(level.value),custom:Object.fromEntries(fields.map(x=>[x.dataset.perfField,Number(x.value)]))});record("ui","performance_settings",{ok:true});$("performanceDialog").close()};controller.subscribe(c=>{record("ui","performance_level",{level:c.level,mode:c.mode});if($("performanceDialog").open&&mode.value==="auto")render()});let frames=0,start=null,last=null,frame=null;
 const active=()=>document.visibilityState==="visible"&&[CORE.routes.home,CORE.routes.workspace].includes(document.body.dataset.page);
 function reset(){frames=0;start=last=null}
 function tick(ts){frame=null;if(!active()){reset();return}
  if(start===null)start=ts;
  if(last!==null){const gap=ts-last;noteFramePressure(gap,ts);if(gap>CORE.performance.adaptive.frameGapMs)perf.observe("longTaskMs",gap);frames++}
  last=ts;
  if(ts-start>=CORE.performance.adaptive.intervalMs){const fps=frames*1000/(ts-start);perf.observe("averageFPS",fps);controller.sample(fps);frames=0;start=ts}
  frame=requestAnimationFrame(tick)
 }
 function syncSampling(){if(active()){if(frame===null)frame=requestAnimationFrame(tick)}else{if(frame!==null)cancelAnimationFrame(frame);frame=null;reset()}}
 document.addEventListener("visibilitychange",syncSampling);
 const routes=new MutationObserver(syncSampling);routes.observe(document.body,{attributes:true,attributeFilter:["data-page"]});
 syncSampling()
}
