import {CORE} from "../linkcore.js?v=0125";
const C=CORE.agentAPI.workspaceUI.terminal;
let engine;
function loadEngine(){
 if(engine)return engine;
 const link=document.createElement("link");link.rel="stylesheet";link.href=C.css;
 const style=new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=reject});document.head.append(link);
 engine=Promise.all([import(C.xterm),import(C.fit),style]).then(([x,f])=>({Terminal:x.Terminal||x.default?.Terminal,FitAddon:f.FitAddon||f.default?.FitAddon})).catch(e=>{link.remove();engine=null;throw e});return engine;
}
// UTF-16 boundary: never split a surrogate pair between protocol or renderer chunks.
function chunkEnd(s,start,limit){let end=Math.min(s.length,start+limit);if(end<s.length&&s.charCodeAt(end)>=0xdc00&&s.charCodeAt(end)<=0xdfff)end--;return end}
export async function openTerminal({link,rootId,host,valid,visible,record,onState,words}){
 const {Terminal,FitAddon}=await loadEngine();if(!valid())throw Error("cancelled");
 if(typeof Terminal!=="function"||typeof FitAddon!=="function")throw Error("terminal_renderer_unavailable");
 const term=new Terminal({scrollback:C.scrollback,cursorBlink:false,allowProposedApi:false,convertEol:false,disableStdin:true}),fit=new FitAddon();
 let themeKey="";
 const theme=()=>{const s=getComputedStyle(document.documentElement),bg=s.getPropertyValue("--bg").trim(),fg=s.getPropertyValue("--text").trim(),hover=s.getPropertyValue("--hover").trim(),border=s.getPropertyValue("--border").trim(),muted=s.getPropertyValue("--muted").trim(),key=JSON.stringify([bg,fg,hover,border,muted]);if(key===themeKey)return;themeKey=key;term.options.theme={background:bg,foreground:fg,cursor:fg,selectionBackground:hover,scrollbarSliderBackground:border,scrollbarSliderHoverBackground:muted,scrollbarSliderActiveBackground:fg}};
 term.loadAddon(fit);theme();term.open(host);
 const size=()=>({cols:Math.max(C.minCols,Math.min(C.maxCols,term.cols||C.defaultCols)),rows:Math.max(C.minRows,Math.min(C.maxRows,term.rows||C.defaultRows))}),sizeKey=s=>s.cols+":"+s.rows;
 let id,firstOutput=true,createdAt=performance.now(),disposed=false,closing=false,stopped=false,pollTimer=0,raf=0,offset=0,inputSub,observer,themeObserver,lastSize="",polling=false,wantPoll=false,hotUntil=0;
 let pendingInput="",pendingSize=null,sendTimer=0,sending=null,releaseWrite=null,closePromise=null;
 const args=()=>({rootId,sessionId:id}),allowed=()=>!disposed&&!closing&&valid();
 function stopIO(){clearTimeout(pollTimer);clearTimeout(sendTimer);sendTimer=0;pendingInput="";pendingSize=null;wantPoll=false;term.options.disableStdin=true}
 function error(operation="transport"){if(stopped||disposed||closing)return;stopped=true;stopIO();onState("error");record("error","workspace_terminal",{operation,ok:false})}
 function schedule(hadOutput=false,immediate=false){clearTimeout(pollTimer);if(allowed()&&!stopped)pollTimer=setTimeout(poll,immediate?0:visible()?(hadOutput?C.pollMs:performance.now()<hotUntil?C.hotPollMs:C.idlePollMs):C.backgroundPollMs)}
 function requestPoll(){if(!allowed()||stopped)return;if(polling){wantPoll=true;return}schedule(false,true)}
 async function writeOutput(data){for(let i=0;i<data.length&&allowed()&&!stopped;){const end=chunkEnd(data,i,C.renderChars);await new Promise(resolve=>{releaseWrite=resolve;term.write(data.slice(i,end),()=>{releaseWrite=null;resolve()})});i=end}}
 async function poll(){if(!allowed()||stopped||polling)return;polling=true;let hadOutput=false,full=false;try{
  const result=await link.request("terminal.output",{...args(),offset});if(!allowed()||stopped)return;offset=result.next;
  if(result.lost){term.reset();term.writeln(words("outputLost"))}
  if(result.data){hadOutput=true;full=result.data.length>=C.batchChars;hotUntil=performance.now()+C.hotWindowMs;await writeOutput(result.data);if(!allowed()||stopped)return;if(firstOutput){firstOutput=false;record("ui","workspace_terminal",{operation:"first_output",durationMs:Math.round(performance.now()-createdAt),ok:true})}}
  if(!result.running){stopped=true;stopIO();term.writeln("\r\n"+words("terminalExited")+" ("+(result.exitCode??"—")+")");onState("unsynced");return}
 }catch{error()}finally{polling=false;const immediate=wantPoll||full;wantPoll=false;schedule(hadOutput,immediate)}}
 function kick(immediate=false){if(!allowed()||stopped||sending)return;if(sendTimer&&!immediate)return;clearTimeout(sendTimer);sendTimer=setTimeout(()=>{sendTimer=0;drain()},immediate?0:C.inputBatchMs)}
 function drain(){if(!allowed()||stopped||sending)return;const work=(async()=>{
  while(allowed()&&!stopped&&(pendingInput||pendingSize)){
   // Preserve ordered input, but coalesce intermediate resize requests and prefer queued input.
   if(pendingInput){const end=chunkEnd(pendingInput,0,C.inputChars),data=pendingInput.slice(0,end);pendingInput=pendingInput.slice(end);hotUntil=performance.now()+C.hotWindowMs;await link.request("terminal.input",{...args(),data});requestPoll()}
   else{const s=pendingSize;pendingSize=null;await link.request("terminal.resize",{...args(),...s})}
  }
 })();sending=work;void work.catch(()=>error()).finally(()=>{if(sending===work)sending=null;if(allowed()&&!stopped&&(pendingInput||pendingSize))kick(true)})}
 function input(data){if(!allowed()||stopped||!data)return;if(pendingInput.length+data.length>C.inputQueueChars){error("input_queue_limit");return}pendingInput+=data;hotUntil=performance.now()+C.hotWindowMs;kick(pendingInput.length>=C.inputChars||data.includes("\u0003")||data.includes("\r"))}
 function resize(){if(!allowed()||!visible()||stopped||raf)return;raf=requestAnimationFrame(()=>{raf=0;if(!allowed()||!visible()||stopped)return;if(!host.clientWidth||!host.clientHeight)return;fit.fit();const s=size(),key=sizeKey(s);if(key!==lastSize){lastSize=key;pendingSize=s;kick()}})}
 function dispose(){if(disposed)return;disposed=true;stopIO();cancelAnimationFrame(raf);inputSub?.dispose();observer?.disconnect();themeObserver?.disconnect();releaseWrite?.();releaseWrite=null;term.dispose()}
 try{if(visible()&&host.clientWidth&&host.clientHeight)fit.fit();const initial=size();lastSize=sizeKey(initial);const result=await link.request("terminal.create",{rootId,...initial});id=result.sessionId;if(!valid()){await link.request("terminal.close",args()).catch(()=>{});id=null;throw Error("cancelled")}
 term.options.disableStdin=false;inputSub=term.onData(input);
 observer=new ResizeObserver(resize);observer.observe(host);themeObserver=new MutationObserver(theme);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:["style"]});requestPoll();resize();return {resize,focus:()=>term.focus(),suspend:error,close(){if(closePromise)return closePromise;if(disposed)return Promise.resolve();closing=true;stopIO();closePromise=(async()=>{try{await sending?.catch(()=>{});try{await link.request("terminal.close",args())}catch(e){if(e.message!=="terminal_not_found")throw e}dispose()}catch(e){closing=false;closePromise=null;error();throw e}})();return closePromise},dispose};
 }catch(e){if(id)await link.request("terminal.close",args()).catch(()=>{});dispose();throw e}
}
