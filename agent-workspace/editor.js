import {CORE} from "../linkcore.js?v=0125";
import {languageFor,tokensFor} from "../syntax-tokenizer.js?v=0125";
import {perf} from "../performance-monitor.js?v=0125";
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

// Pure text edit planner; keep textarea, selection and virtual syntax renderer in sync.
export function planEditorEdit(text,start,end,key,{shift=false,language="",tabSize=C.tabSize||4}={}){
 const pairs={"(":")","[":"]","{":"}",'"':'"',"'":"'","\x60":"\x60","<":">"},before=text.slice(0,start),after=text.slice(end),selection=text.slice(start,end);
 const lineStart=before.lastIndexOf("\n")+1,line=before.slice(lineStart),indent=/^[\t ]*/.exec(line)[0],unit=indent.includes("\t")?"\t":" ".repeat(tabSize);
 const edit=(from,to,insert,a=from+insert.length,b=a)=>({from,to,insert,start:a,end:b});
 const width=s=>{let col=0;for(const c of s)col+=c==="\t"?tabSize-col%tabSize:1;return col};
 const dedent=s=>s.endsWith("\t")?s.slice(0,-1):s.slice(0,Math.max(0,s.length-(width(s)%tabSize||tabSize)));
 if(key==="Tab"){
  if(start===end&&!shift)return edit(start,end,indent.includes("\t")?"\t":" ".repeat(tabSize-width(line)%tabSize));
  const stop=end>start&&text[end-1]==="\n"?end-1:end,last=text.indexOf("\n",stop),to=last<0?text.length:last;
  const lines=text.slice(lineStart,to).split("\n");let firstDelta=0,delta=0;
  const changed=lines.map((v,i)=>{const lead=/^[\t ]*/.exec(v)[0],next=shift?dedent(lead)+v.slice(lead.length):unit+v,d=next.length-v.length;if(!i)firstDelta=d;delta+=d;return next}).join("\n");
  return edit(lineStart,to,changed,Math.max(lineStart,start+firstDelta),Math.max(lineStart,end+delta));
 }
 if(key==="Backspace"&&start===end&&start){
  if(pairs[before.at(-1)]===after[0])return edit(start-1,start+1,"",start-1);
  if(/^[\t ]+$/.test(line)){const next=dedent(line);return edit(lineStart,start,next)}
 }
 if(key==="Enter"){
  const open=before.trimEnd().at(-1),close=after.trimStart()[0],extra=("{[(".includes(open||"!")||(/python|py/i.test(language)&&open===":"))?unit:"";
  if(start===end&&extra&&pairs[open]===close){const gap=/^[\t ]*/.exec(after)[0].length;return edit(start,end+gap,"\n"+indent+extra+"\n"+indent,start+1+indent.length+extra.length)}
  return edit(start,end,"\n"+indent+extra);
 }
 if(start===end&&Object.values(pairs).includes(key)&&after[0]===key)return edit(start,end,"",start+1);
 if(Object.hasOwn(pairs,key)){
  if(key==="<"&&!selection&&!(/html|xml|jsx|tsx/i.test(language)||(/cpp|c\+\+/i.test(language)&&/(?:#include\s*|\b(?:vector|map|set|pair|tuple|array|list|deque|queue|stack|optional|unique_ptr|shared_ptr|unordered_map|unordered_set|template|static_cast|dynamic_cast|reinterpret_cast|const_cast))$/.test(line))))return null;
  if(!selection&&((key==="'"||key==='"'||key==="\x60")&&/[\w\\]$/.test(before)||after&&!/^[\s)\]}>,;:'"\x60]/.test(after)))return null;
  return edit(start,end,key+selection+pairs[key],start+1,start+1+selection.length);
 }
 if(start===end&&"}])".includes(key)&&/^[\t ]+$/.test(line))return edit(lineStart,start,dedent(line)+key);
 return null;
}

export function mountEditor(area,path,{record=()=>{},onEdit=()=>{}}={}){
 const shell=document.createElement("div"),code=document.createElement("div"),gutter=document.createElement("div"),content=document.createElement("div");shell.className="awCodeShell";code.className="awCode";gutter.className="awGutter";content.className="awCodeContent";code.append(content);area.before(shell);shell.append(code,gutter,area);
 area.wrap="off";area.classList.add("awCodeInput");area.spellcheck=false;
 let language=languageFor(path),initialState="",model=createLineModel(language),raf=0,disposed=false,composing=false,lineOffset=0;
 shell.style.setProperty("--aw-tab-size",String(C.tabSize));shell.style.setProperty("--aw-line-height",String(C.lineHeight));shell.style.setProperty("--aw-gutter",C.gutterChars+"ch");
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
 function keydown(e){if(composing||e.isComposing||area.readOnly||area.disabled||e.ctrlKey||e.metaKey||e.altKey)return;const change=planEditorEdit(area.value,area.selectionStart,area.selectionEnd,e.key,{shift:e.shiftKey,language});if(!change)return;e.preventDefault();if(change.from!==change.to||change.insert){area.setSelectionRange(change.from,change.to);let applied=false;try{applied=document.execCommand("insertText",false,change.insert)}catch{}if(!applied){area.setRangeText(change.insert,change.from,change.to,"end");area.dispatchEvent(new Event("input",{bubbles:true}))}}area.setSelectionRange(change.start,change.end);record("ui",CORE.agentAPI.workspaceUI.events.action,{operation:"editor.smart_edit",key:e.key==="Tab"?"indent":e.key==="Enter"?"newline":e.key==="Backspace"?"delete":"pair",ok:true})}
 area.addEventListener("keydown",keydown);area.addEventListener("input",input);area.addEventListener("scroll",schedule,{passive:true});area.addEventListener("compositionstart",startComposition);area.addEventListener("compositionend",endComposition);
 const ro=new ResizeObserver(schedule);ro.observe(shell);refresh();
 return {refresh,schedule,setLineOffset(n){lineOffset=Number.isSafeInteger(n)&&n>=0?n:0;schedule()},setPage(state,offset){initialState=state||"";lineOffset=offset||0;model=createLineModel(language,initialState);refresh()},setPath(p){language=languageFor(p);model=createLineModel(language,initialState);refresh()},dispose(){disposed=true;cancelAnimationFrame(raf);ro.disconnect();area.removeEventListener("keydown",keydown);area.removeEventListener("input",input);area.removeEventListener("scroll",schedule);area.removeEventListener("compositionstart",startComposition);area.removeEventListener("compositionend",endComposition)}};
}
