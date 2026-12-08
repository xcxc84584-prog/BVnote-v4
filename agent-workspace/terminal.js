import {CORE} from "../linkcore.js?v=0118";
const C=CORE.agentAPI.workspaceUI.terminal;
let engine;
function loadEngine(){
 if(engine)return engine;
 const link=document.createElement("link");link.rel="stylesheet";link.href=C.css;
 const style=new Promise((resolve,reject)=>{link.onload=resolve;link.onerror=reject});document.head.append(link);
 engine=Promise.all([import(C.xterm),import(C.fit),style]).then(([x,f])=>({Terminal:x.Terminal||x.default?.Terminal,FitAddon:f.FitAddon||f.default?.FitAddon})).catch(e=>{link.remove();engine=null;throw e});return engine;
}
export async function openTerminal({link,rootId,host,valid,visible,record,onState,words}){
 const {Terminal,FitAddon}=await loadEngine();if(!valid())throw Error("cancelled");
 if(typeof Terminal!=="function"||typeof FitAddon!=="function")throw Error("terminal_renderer_unavailable");
 const term=new Terminal({scrollback:C.scrollback,cursorBlink:false,allowProposedApi:false,convertEol:false,disableStdin:true}),fit=new FitAddon();
 const theme=()=>{const s=getComputedStyle(document.documentElement);term.options.theme={background:s.getPropertyValue("--bg").trim(),foreground:s.getPropertyValue("--text").trim(),cursor:s.getPropertyValue("--text").trim(),selectionBackground:s.getPropertyValue("--hover").trim(),scrollbarSliderBackground:s.getPropertyValue("--border").trim(),scrollbarSliderHoverBackground:s.getPropertyValue("--muted").trim(),scrollbarSliderActiveBackground:s.getPropertyValue("--text").trim()}};
 term.loadAddon(fit);theme();term.open(host);
 const size=()=>({cols:Math.max(C.minCols,Math.min(C.maxCols,term.cols||C.defaultCols)),rows:Math.max(C.minRows,Math.min(C.maxRows,term.rows||C.defaultRows))});
 let id,firstOutput=true,createdAt=performance.now(),disposed=false,stopped=false,pollTimer=0,raf=0,offset=0,queue=Promise.resolve(),inputSub,observer,themeObserver,lastSize="",polling=false,wantPoll=false;
 const args=()=>({rootId,sessionId:id});
 const allowed=()=>!disposed&&valid();
 function error(){if(stopped)return;stopped=true;clearTimeout(pollTimer);term.options.disableStdin=true;onState("error");record("error","workspace_terminal",{operation:"transport",ok:false})}
 function schedule(hadOutput=false,immediate=false){clearTimeout(pollTimer);if(allowed()&&!stopped)pollTimer=setTimeout(poll,immediate?0:visible()?(hadOutput?C.pollMs:C.idlePollMs):C.backgroundPollMs)}
 function requestPoll(){if(polling){wantPoll=true;return}schedule(false,true)}
 async function poll(){if(!allowed()||stopped||polling)return;polling=true;let hadOutput=false;try{const result=await link.request("terminal.output",{...args(),offset});if(!allowed())return;offset=result.next;if(result.lost){term.reset();term.writeln(words("outputLost"))}if(result.data){await new Promise(resolve=>term.write(result.data,resolve));if(firstOutput){firstOutput=false;record("ui","workspace_terminal",{operation:"first_output",durationMs:Math.round(performance.now()-createdAt),ok:true})}}if(!allowed())return;if(!result.running){stopped=true;term.options.disableStdin=true;term.writeln("\r\n"+words("terminalExited")+" ("+(result.exitCode??"—")+")");onState("unsynced");return}hadOutput=!!result.data}catch{error()}finally{polling=false;const immediate=wantPoll;wantPoll=false;schedule(hadOutput,immediate)}}
 const send=(method,extra)=>{queue=queue.then(async()=>{if(!allowed()||stopped)return;await link.request(method,{...args(),...extra});if(method==="terminal.input")requestPoll()}).catch(error);return queue};
 function resize(){if(!allowed()||!visible()||stopped||raf)return;raf=requestAnimationFrame(()=>{raf=0;if(!allowed()||!visible()||stopped)return;if(!host.clientWidth||!host.clientHeight)return;fit.fit();const s=size(),key=s.cols+":"+s.rows;if(key!==lastSize){lastSize=key;void send("terminal.resize",s)}})}
 function dispose(){if(disposed)return;disposed=true;clearTimeout(pollTimer);cancelAnimationFrame(raf);inputSub?.dispose();observer?.disconnect();themeObserver?.disconnect();term.dispose()}
 try{if(visible()&&host.clientWidth&&host.clientHeight)fit.fit();const result=await link.request("terminal.create",{rootId,...size()});id=result.sessionId;if(!valid()){await link.request("terminal.close",args()).catch(()=>{});throw Error("cancelled")}
 term.options.disableStdin=false;inputSub=term.onData(data=>{for(let i=0;i<data.length;){let end=Math.min(data.length,i+C.inputChars);const c=data.charCodeAt(end);if(end<data.length&&c>=0xdc00&&c<=0xdfff)end--;void send("terminal.input",{data:data.slice(i,end)});i=end}});
 observer=new ResizeObserver(resize);observer.observe(host);themeObserver=new MutationObserver(theme);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:["style"]});requestPoll();resize();return {resize,focus:()=>term.focus(),suspend:error,async close(){try{await link.request("terminal.close",args())}catch(e){if(e.message!=="terminal_not_found")throw e}dispose()},dispose};
 }catch(e){if(id)await link.request("terminal.close",args()).catch(()=>{});dispose();throw e}
}
