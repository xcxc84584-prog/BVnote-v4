import {CORE} from "../linkcore.js?v=0111";
import {languageFor,tokensFor} from "../syntax-tokenizer.js?v=0111";
import {perf} from "../performance-monitor.js?v=0111";
const C=CORE.agentAPI.workspaceUI.editor;
export function createLineModel(language,initialState=""){
 let lines=[],cache=[];
 function update(text){
  const next=text.split("\n");let common=0;while(common<lines.length&&common<next.length&&lines[common]===next[common])common++;
  lines=next;cache.length=Math.min(cache.length,common);
 }
 function line(index){for(let i=cache.length;i<=index&&i<lines.length;i++)cache.push(tokensFor(lines[i],language,i?cache[i-1].state:initialState));return cache[index]?.tokens||[]}
 return {update,line,get length(){return lines.length},get parsed(){return cache.length}};
}
export function mountEditor(area,path,{record=()=>{},onEdit=()=>{}}={}){
 const shell=document.createElement("div"),code=document.createElement("div"),gutter=document.createElement("div"),content=document.createElement("div");shell.className="awCodeShell";code.className="awCode";gutter.className="awGutter";content.className="awCodeContent";code.append(content);area.before(shell);shell.append(code,gutter,area);
 area.wrap="off";area.classList.add("awCodeInput");area.spellcheck=false;
 let language=languageFor(path),initialState="",model=createLineModel(language),raf=0,disposed=false,composing=false,lineOffset=0;
 shell.style.setProperty("--aw-line-height",String(C.lineHeight));shell.style.setProperty("--aw-gutter",C.gutterChars+"ch");
 function paint(){
  raf=0;if(disposed||composing||!shell.isConnected||shell.offsetHeight===0)return;
  const start=performance.now(),style=getComputedStyle(area),lineHeight=parseFloat(style.lineHeight)||parseFloat(style.fontSize)*C.lineHeight,top=area.scrollTop,left=area.scrollLeft;
  const first=Math.max(0,Math.floor(top/lineHeight)-C.overscan),last=Math.min(model.length,Math.ceil((top+area.clientHeight)/lineHeight)+C.overscan),cf=document.createDocumentFragment(),gf=document.createDocumentFragment();
  for(let i=first;i<last;i++){const row=document.createElement("div"),number=document.createElement("div");row.className="awCodeLine";number.textContent=String(i+1+lineOffset);number.className="awLineNumber";for(const t of model.line(i)){if(t.role==="plain")row.append(document.createTextNode(t.text));else{const span=document.createElement("span");span.dataset.token=t.role;span.textContent=t.text;row.append(span)}}if(!row.childNodes.length)row.append(document.createTextNode(" "));cf.append(row);gf.append(number)}
  content.replaceChildren(cf);gutter.replaceChildren(gf);content.style.transform="translate("+(-left)+"px,"+(first*lineHeight-top)+"px)";gutter.style.setProperty("--aw-gutter-shift",(first*lineHeight-top)+"px");gutter.firstElementChild?.style.setProperty("margin-top",(first*lineHeight-top)+"px");
  const ms=performance.now()-start;perf.observe("workspaceRenderMs",ms);shell.dataset.ready="true";
 }
 function schedule(){if(!raf&&!disposed)raf=requestAnimationFrame(paint)}
 function refresh(){model.update(area.value);schedule()}
 function input(){if(!composing){refresh();onEdit()}}
 function startComposition(){composing=true;shell.dataset.composing="true"}
 function endComposition(){composing=false;delete shell.dataset.composing;refresh();onEdit()}
 area.addEventListener("input",input);area.addEventListener("scroll",schedule,{passive:true});area.addEventListener("compositionstart",startComposition);area.addEventListener("compositionend",endComposition);
 const ro=new ResizeObserver(schedule);ro.observe(shell);refresh();
 return {refresh,schedule,setLineOffset(n){lineOffset=Number.isSafeInteger(n)&&n>=0?n:0;schedule()},setPage(state,offset){initialState=state||"";lineOffset=offset||0;model=createLineModel(language,initialState);refresh()},setPath(p){language=languageFor(p);model=createLineModel(language,initialState);refresh()},dispose(){disposed=true;cancelAnimationFrame(raf);ro.disconnect();area.removeEventListener("input",input);area.removeEventListener("scroll",schedule);area.removeEventListener("compositionstart",startComposition);area.removeEventListener("compositionend",endComposition)}};
}
