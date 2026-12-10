import {CORE} from "./linkcore.js?v=0127";
const C=CORE.textViewer.editor;
const utf8=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}),encoder=new TextEncoder();
const normalized=s=>s.replace(/\r\n|\r/g,"\n");
const count=s=>{let n=0;for(let i=0;i<s.length;i++)if(s.charCodeAt(i)===10)n++;return n};
export const editableTextName=name=>C.extensions.includes(String(name||"").trim().toLowerCase().split(".").pop());
export function markdownFilename(value){let name=String(value||"").trim();if(!name)return null;if(!/\.md$/i.test(name))name+=".md";return name.length<=C.maxFilenameChars&&!/[\\/:*?"<>|\u0000-\u001f]/.test(name)&&name!==".md"?name:null}
export function convertedMarkdown(row,name){const filename=markdownFilename(name);if(!filename||row.kind!==CORE.workspace.kinds.text||!row.text?.trim())throw Error("invalid_conversion");const blob=new Blob([row.text],{type:"text/markdown"}),next={...row,kind:CORE.workspace.kinds.file,name:filename,mime:blob.type,size:blob.size};delete next.text;return {next,blob}}
// Fenwick sums allow edits and scroll lookup without walking all piece metadata.
class PieceSums{
 constructor(values){this.n=values.length;this.tree=new Float64Array(this.n+1);for(let i=1;i<=this.n;i++){this.tree[i]+=values[i-1];const p=i+(i&-i);if(p<=this.n)this.tree[p]+=this.tree[i]}}
 add(i,delta){for(i++;i<=this.n;i+=i&-i)this.tree[i]+=delta}
 sum(n){let out=0;for(;n>0;n-=n&-n)out+=this.tree[n];return out}
 locate(target){let i=0,s=0,bit=1;while(bit*2<=this.n)bit*=2;for(;bit>=1;bit=Math.floor(bit/2)){const j=i+bit;if(j<=this.n&&s+this.tree[j]<=target){s+=this.tree[j];i=j}}return i}
}
export class TextPieceDocument{
 constructor(file){this.file=file;this.blocks=[];this.patches=new Map();this.dirtyBytes=0;this.bom=0;this.done=false;this.rowSums=null;this.lineSums=null}
 async scan(progress=()=>{},active=()=>true){
  const bom=new Uint8Array(await this.file.slice(0,3).arrayBuffer());if(bom[0]===255&&bom[1]===254||bom[0]===254&&bom[1]===255)throw Error("encoding");
  this.bom=bom[0]===239&&bom[1]===187&&bom[2]===191?3:0;let start=this.bom,breaks=0,lastBreak=-1,pendingCR=false;
  const decoder=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true});
  const flush=end=>{if(end<=start)return;const tail=lastBreak===end;this.blocks.push({start,end,breaks,rows:Math.max(1,breaks+(tail?0:1)),tail});start=end;breaks=0};
  const newline=end=>{lastBreak=end;breaks++;if(breaks>=C.blockLines)flush(end)};
  for(let offset=this.bom;offset<this.file.size;offset+=C.blockBytes){
   if(!active())throw new DOMException("Cancelled","AbortError");
   const bytes=new Uint8Array(await this.file.slice(offset,Math.min(this.file.size,offset+C.blockBytes)).arrayBuffer());
   if(!active())throw new DOMException("Cancelled","AbortError");try{decoder.decode(bytes,{stream:true})}catch{throw Error("encoding")}
   for(let i=0;i<bytes.length;i++){
    const b=bytes[i],at=offset+i;
    if(pendingCR){pendingCR=false;if(b===10){newline(at+1);continue}newline(at)}
    // Leave four bytes of headroom for the next complete UTF-8 code point/CRLF.
    if((b&192)!==128&&at-start>=C.blockBytes-4)flush(at);
    if(b===13)pendingCR=true;else if(b===10)newline(at+1)
   }progress(offset+bytes.length,this.file.size)
  }
  try{decoder.decode()}catch{throw Error("encoding")}if(pendingCR)newline(this.file.size);flush(this.file.size);
  if(!this.blocks.length||this.blocks.at(-1).tail)this.blocks.push({start:this.file.size,end:this.file.size,breaks:0,rows:1,tail:false});
  this.rowSums=new PieceSums(this.blocks.map(b=>b.rows));this.lineSums=new PieceSums(this.blocks.map(b=>b.breaks));this.done=true;return this
 }
 get rows(){return Math.max(1,this.rowSums?.sum(this.blocks.length)||0)}
 get total(){return 1+(this.lineSums?.sum(this.blocks.length)||0)}
 blockRow(i){return this.rowSums.sum(i)}
 blockLine(i){return 1+this.lineSums.sum(i)}
 atRow(row){return Math.min(this.blocks.length-1,this.rowSums.locate(row))}
 atLine(line){let lo=0,hi=this.blocks.length-1;while(lo<hi){const m=(lo+hi)>>1;if(this.blockLine(m)<line)lo=m+1;else hi=m}return this.blockLine(lo)===line?lo:Math.max(0,lo-1)}
 async read(i){const b=this.blocks[i];if(!b)throw Error("range");if(this.patches.has(i))return this.patches.get(i).value;return normalized(utf8.decode(await this.file.slice(b.start,b.end).arrayBuffer()))}
 async raw(i){const b=this.blocks[i];return utf8.decode(await this.file.slice(b.start,b.end).arrayBuffer())}
 set(i,value,original){const b=this.blocks[i];if(!b)throw Error("range");value=normalized(value);const prior=this.patches.get(i),bytes=value.length*2,base=normalized(original),next=value===base?0:bytes;if(this.dirtyBytes-(prior?.bytes||0)+next>C.maxDirtyBytes)throw Error("dirty_limit");this.dirtyBytes+=next-(prior?.bytes||0);if(value===base)this.patches.delete(i);else this.patches.set(i,{value,bytes});const oldBreaks=b.breaks,oldRows=b.rows;b.breaks=count(value);b.tail=value.endsWith("\n");b.rows=Math.max(1,b.breaks+(b.tail&&i!==this.blocks.length-1?0:1));this.lineSums.add(i,b.breaks-oldBreaks);this.rowSums.add(i,b.rows-oldRows)}
 // Retain untouched source byte ranges. Only touched blocks are re-encoded.
 async output(){if(!this.patches.size)return this.file;const parts=[];let cursor=0;for(const [i,patch] of [...this.patches].sort((a,b)=>a[0]-b[0])){const b=this.blocks[i];if(cursor<b.start)parts.push(this.file.slice(cursor,b.start));const raw=await this.raw(i),base=normalized(raw);let a=0,z=0;while(a<base.length&&a<patch.value.length&&base[a]===patch.value[a])a++;while(z<base.length-a&&z<patch.value.length-a&&base[base.length-1-z]===patch.value[patch.value.length-1-z])z++;if(a&&/[\uD800-\uDBFF]/.test(base[a-1]))a--;if(z&&/[\uDC00-\uDFFF]/.test(base[base.length-z]))z--;const rawOffset=n=>{let j=0,k=0;while(k<n&&j<raw.length){if(raw[j]==="\r"&&raw[j+1]==="\n")j++;j++;k++}return j};const eol=raw.includes("\r\n")?"\r\n":raw.includes("\r")?"\r":"\n";const replaced=raw.slice(0,rawOffset(a))+patch.value.slice(a,patch.value.length-z).replace(/\n/g,eol)+raw.slice(rawOffset(base.length-z));parts.push(encoder.encode(replaced));cursor=b.end}if(cursor<this.file.size)parts.push(this.file.slice(cursor));return new Blob(parts,{type:this.file.type})}
 async search(query,active=()=>true,onMatch=()=>{}){const q=query.toLocaleLowerCase();if(!q)return;let found=0;for(let i=0;i<this.blocks.length&&active();i++){const lines=(await this.read(i)).split("\n");if(!active())return;for(let j=0;j<lines.length;j++){if(lines[j].toLocaleLowerCase().includes(q)){onMatch({line:this.blockLine(i)+j,text:lines[j]});if(++found>=C.maxSearchResults)return}}}}
}
