// SVG is always rendered as an image, never as live document DOM.
const NS="http://www.w3.org/2000/svg";
const OPEN=/<svg(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
function endOfSvg(source,start){
 const tags=/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<\/?svg(?=[\s/>])(?:[^>"']|"[^"]*"|'[^']*')*>|<(?:[^>"']|"[^"]*"|'[^']*')*>/gi;
 tags.lastIndex=start;let depth=0,m;
 while((m=tags.exec(source))){
  const tag=m[0];if(/^<\/svg\s*>$/i.test(tag)){if(--depth===0)return tags.lastIndex}
  else if(/^<svg(?=[\s/>])/i.test(tag)){if(!/\/\s*>$/.test(tag))depth++;else if(!depth)return tags.lastIndex}
 }
 return -1;
}
export function svgRanges(source){
 const scan=/<!--[\s\S]*?(?:-->|$)|^ {0,3}(?:\x60{3,}|~{3,})[^\n]*|\x60+|<svg(?=[\s/>])/gim;
 const out=[];let m;
 while((m=scan.exec(source))){
  const token=m[0],start=m.index;
  if(token.startsWith("<!--"))continue;
  const fence=token.match(/^ {0,3}(\x60{3,}|~{3,})/);
  if(fence){const close=new RegExp("^ {0,3}"+fence[1][0]+"{"+fence[1].length+",}[ \\t]*$","gm");close.lastIndex=scan.lastIndex;const found=close.exec(source);scan.lastIndex=found?close.lastIndex:source.length;continue}
  if(token[0]==="\x60"){
   const close=new RegExp("(?<!\\x60)\\x60{"+token.length+"}(?!\\x60)","g");close.lastIndex=scan.lastIndex;const found=close.exec(source);if(found)scan.lastIndex=close.lastIndex;continue
  }
  let escapes=0;for(let i=start-1;i>=0&&source[i]==="\\";i--)escapes++;
  if(escapes%2)continue;
  const lineStart=source.lastIndexOf("\n",start-1)+1;if(/^(?: {4,}|\t)/.test(source.slice(lineStart,start)))continue;
  OPEN.lastIndex=start;const open=OPEN.exec(source);if(!open||open.index!==start)continue;
  const end=endOfSvg(source,start);if(end<0)continue;
  out.push({start,end});scan.lastIndex=end;
 }
 return out;
}
export function protectSvg(source){
 let prefix="BVNOTESVG";while(source.includes(prefix))prefix+="X";
 const tokens=[];let text="",last=0;
 for(const {start,end} of svgRanges(source)){text+=source.slice(last,start)+prefix+tokens.length+"END";tokens.push(source.slice(start,end));last=end}
 return {source:text+source.slice(last),prefix,tokens};
}
export function decodeSvgData(value,maxChars){
 const m=/^data:image\/svg\+xml((?:;[^,]*)?),(.*)$/is.exec(value);
 if(!m||m[2].length>maxChars*4)return null;
 try{
  let source;
  if(/(?:^|;)base64(?:;|$)/i.test(m[1])){
   const bytes=Uint8Array.from(atob(decodeURIComponent(m[2]).replace(/\s/g,"")),c=>c.charCodeAt(0));
   source=new TextDecoder("utf-8",{fatal:true}).decode(bytes);
  }else source=decodeURIComponent(m[2]);
  return source.length<=maxChars?source:null;
 }catch{return null}
}
export function svgImageSource(source,{maxSvgChars,maxSvgNodes}){
 if(typeof source!=="string"||source.length>maxSvgChars||/<!DOCTYPE|<!ENTITY/i.test(source))return null;
 try{
  const xml=new DOMParser().parseFromString(source.trim(),"image/svg+xml"),root=xml.documentElement;
  if(root.localName!=="svg"||(root.namespaceURI&&root.namespaceURI!==NS)||xml.getElementsByTagName("parsererror").length)return null;
  if(!root.namespaceURI){
   const fixed=source.trim().replace(/<svg(?=[\s/>])/,"<svg xmlns=\""+NS+"\"");
   if(fixed===source.trim())return null;
   return svgImageSource(fixed,{maxSvgChars,maxSvgNodes});
  }
  const nodes=[root,...root.querySelectorAll("*")];if(nodes.length>maxSvgNodes)return null;
  for(const node of nodes){
   if(["script","iframe","object","embed","audio","video","form","link","base"].includes(node.localName.toLowerCase())){node.remove();continue}
   for(const attr of [...node.attributes]){
    const name=attr.localName.toLowerCase(),value=attr.value.trim();
    if(name.startsWith("on")||name==="base"||name==="srcset"||(["href","src"].includes(name)&&!/^#[^\s]+$|^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(value)))node.removeAttributeNode(attr);
   }
  }
  // CSS, paint servers, IDs, masks, filters, text, nested SVG and foreignObject
  // remain in the isolated image. Browser SVG image mode disables scripting,
  // interactivity and external resource loading; never use object/iframe/innerHTML.
  const serialized=new XMLSerializer().serializeToString(root);
  if(serialized.length>maxSvgChars)return null;
  return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(serialized);
 }catch{return null}
}
export function decorateSvg(root,protectedSvg,limits){
 const images=new WeakSet();let rendered=0,failed=0;
 function image(source,alt){
  const url=svgImageSource(source,limits);if(!url){failed++;return null}
  const im=document.createElement("img");im.className="mdSvg";im.alt=alt||"SVG";im.loading="lazy";im.decoding="async";im.src=url;images.add(im);rendered++;return im
 }
 const re=new RegExp(protectedSvg.prefix+"(\\d+)END","g"),walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
 while(walker.nextNode())nodes.push(walker.currentNode);
 for(const n of nodes){
  if(n.parentElement?.closest("pre,code"))continue;
  const value=n.nodeValue;let last=0,m;re.lastIndex=0;const fragment=document.createDocumentFragment();
  while((m=re.exec(value))){
   const source=protectedSvg.tokens[Number(m[1])];if(source===undefined)continue;
   fragment.append(document.createTextNode(value.slice(last,m.index)));
   fragment.append(image(source)||document.createTextNode(source));last=re.lastIndex;
  }
  if(last){fragment.append(document.createTextNode(value.slice(last)));n.replaceWith(fragment)}
 }
 for(const pre of root.querySelectorAll("pre")){
  const code=pre.querySelector("code");if(!code)continue;
  const hint=[...code.classList].find(c=>c.startsWith("language-"))?.slice(9).toLowerCase()||"";
  const source=code.textContent.trim();
  if(!["svg","xml","html",""].includes(hint)||! /^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?=[\s/>])/i.test(source))continue;
  const im=image(source);if(im)pre.replaceWith(im)
 }
 for(const im of root.querySelectorAll("img")){
  if(images.has(im))continue;
  const src=im.getAttribute("src")||"";if(!/^data:image\/svg\+xml(?:;|,)/i.test(src))continue;
  const replacement=image(decodeSvgData(src,limits.maxSvgChars),im.alt);
  if(replacement)im.replaceWith(replacement);else{const fallback=document.createElement("span");fallback.textContent=im.alt||"[SVG]";im.replaceWith(fallback)}
 }
 return {images,rendered,failed};
}
