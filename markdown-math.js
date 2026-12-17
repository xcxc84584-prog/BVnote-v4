// Protect TeX before Marked consumes backslash escapes, following AInote's renderer.
// Code fences and inline code are preserved; math is rendered only in mounted blocks.
export function mathBoundary(line,state){
 const s=line.trim();if(state==="$$")return /^\$\$$/.test(s)?null:state;if(state==="\\]")return /^\\\]$/.test(s)?null:state;
 if(s==="$$")return "$$";if(s==="\\[")return "\\]";if(/^\\\[/.test(s)&&!s.includes("\\]"))return "\\]";return null
}
export function protectMath(input){
 let prefix="BVNOTEMATH";while(input.includes(prefix))prefix+="X";
 // Accept standalone display delimiters double-escaped by Markdown exporters.
// Do not change TeX commands or delimiters inside fenced/inline code.
 const normalized=input.replace(/^( {0,3})\\\\([[\]])[ \t]*$/gm,(_,indent,bracket)=>indent+"\\"+bracket);
 const tokens=[];const source=normalized.replace(/(^|\n)( {0,3})(`{3,}|~{3,})[^\n]*(?:\n|$)[\s\S]*?(?:\n {0,3}\3[~`]*[ \t]*(?=\n|$)|$)|(`+)[\s\S]*?\4|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\\\([^\n]*?\\\)|(?<![\\$])\$(?![\s$])(?:\\.|[^$\n\\])+?(?<!\s)\$(?!\d)/g,(raw)=>{
 if(/^(?:\n)? {0,3}(?:`{3,}|~{3,})/.test(raw)||raw.startsWith("`"))return raw;
 const display=raw.startsWith("$$")||raw.startsWith("\\[");const width=raw.startsWith("\\")||display?2:1;const tex=raw.slice(width,-width).trim();if(!tex)return raw;const id=tokens.push({raw,tex,display})-1;const marker=prefix+id+"END";return display?"\n\n"+marker+"\n\n":marker
 });return {source,tokens,prefix}
}
export function restoreMath(root,{tokens,prefix},katex){
 if(!tokens.length)return;const re=new RegExp(prefix+"(\\d+)END","g"),walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
 for(const n of nodes){if(n.parentElement?.closest("code,pre"))continue;const s=n.nodeValue;re.lastIndex=0;let m,last=0;const fragment=document.createDocumentFragment();while((m=re.exec(s))){const t=tokens[Number(m[1])];if(!t)continue;fragment.append(document.createTextNode(s.slice(last,m.index)));const span=document.createElement("span");span.className="mdMath"+(t.display?" mdMathDisplay":"");try{if(!katex)throw Error("engine unavailable");katex.render(t.tex,span,{displayMode:t.display,throwOnError:true,trust:false,maxExpand:1000,maxSize:20,output:"htmlAndMathml"})}catch{span.classList.add("mdMathFallback");span.textContent=t.raw}fragment.append(span);last=re.lastIndex}if(last){fragment.append(document.createTextNode(s.slice(last)));n.replaceWith(fragment)}}
}
