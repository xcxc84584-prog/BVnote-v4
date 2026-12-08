import {CORE} from "./linkcore.js?v=0117";
const C=CORE.textViewer.editor;
const utf8=new TextDecoder("utf-8",{fatal:true,ignoreBOM:true}),encoder=new TextEncoder();
const normalized=s=>s.replace(/\r\n|\r/g,"\n");
const count=s=>{let n=0;for(let i=0;i<s.length;i++)if(s.charCodeAt(i)===10)n++;return n};
export const editableTextName=name=>C.extensions.includes(String(name||"").trim().toLowerCase().split(".").pop());
export function markdownFilename(value){let name=String(value||"").trim();if(!name)return null;if(!/\.md$/i.test(name))name+=".md";return name.length<=C.maxFilenameChars&&!/[\\/:*?"<>|\u0000-\u001f]/.test(name)&&name!==".md"?name:null}
export function convertedMarkdown(row,name){const filename=markdownFilename(name);if(!filename||row.kind!==CORE.workspace.kinds.text||!row.text?.trim())throw Error("invalid_conversion");const blob=new Blob([row.text],{type:"text/markdown"}),next={...row,kind:CORE.workspace.kinds.file,name:filename,mime:blob.type,size:blob.size};delete next.text;return {next,blob}}
export class TextPieceDocument{
 constructor(file){this.file=file;this.blocks=[];this.patches=new Map();this.dirtyBytes=0;this.bom=0;this.done=false;this.total=1;this.rows=1}
 async scan(progress=()=>{},active=()=>true){
  const bom=new Uint8Array(await this.file.slice(0,3).arrayBuffer());if(bom[0]===255&&bom[1]===254||bom[0]===254&&bom[1]===255)throw Error("encoding");
  this.bom=bom[0]===239&&bom[1]===187&&bom[2]===191?3:0;let start=this.bom;
  while(start<this.file.size){if(!active())throw new DOMException("Cancelled","AbortError");
   const end=Math.min(this.file.size,start+C.blockBytes),bytes=new Uint8Array(await this.file.slice(start,end).arrayBuffer());
   if(!active())throw new DOMException("Cancelled","AbortError");
   let cut=bytes.length,breakAt=0,lines=0;
   for(let i=0;i<bytes.length;i++){if(bytes[i]===13){if(i+1===bytes.length&&end<this.file.size)break;if(bytes[i+1]===10)i++;lines++;breakAt=i+1}else if(bytes[i]===10){lines++;breakAt=i+1}if(lines>=C.blockLines){cut=breakAt;break}}
   if(cut===bytes.length&&end<this.file.size){if(breakAt)cut=breakAt;else{let p=cut-1;while(p>=0&&(bytes[p]&192)===128)p--;const a=bytes[p],size=a<128?1:a<224?2:a<240?3:4;if(p>=0&&cut-p<size)cut=p}}
   if(cut===bytes.length&&end<this.file.size&&bytes[cut-1]===13)cut--;if(cut<=0)throw Error("encoding");let raw;try{raw=utf8.decode(bytes.subarray(0,cut))}catch{throw Error("encoding")}
   const value=normalized(raw),n=count(value);this.blocks.push({start,end:start+cut,breaks:n,rows:Math.max(1,n+(value.endsWith("\n")?0:1)),tail:value.endsWith("\n")});start+=cut;progress(start,this.file.size);
  }
  if(!this.blocks.length||this.blocks.at(-1).tail)this.blocks.push({start:this.file.size,end:this.file.size,breaks:0,rows:1,tail:false});
  this.reflow();this.done=true;return this
 }
 reflow(){let row=0,line=1;for(const b of this.blocks){b.row=row;b.line=line;row+=b.rows;line+=b.breaks}this.rows=Math.max(1,row);this.total=line}
 atRow(row){let lo=0,hi=this.blocks.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(this.blocks[m].row<=row)lo=m;else hi=m-1}return lo}
 atLine(line){let lo=0,hi=this.blocks.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(this.blocks[m].line<=line)lo=m;else hi=m-1}return lo}
 async read(i){const b=this.blocks[i];if(!b)throw Error("range");if(this.patches.has(i))return this.patches.get(i).value;return normalized(utf8.decode(await this.file.slice(b.start,b.end).arrayBuffer()))}
 async raw(i){const b=this.blocks[i];return utf8.decode(await this.file.slice(b.start,b.end).arrayBuffer())}
 set(i,value,original){const b=this.blocks[i];if(!b)throw Error("range");value=normalized(value);const prior=this.patches.get(i),bytes=value.length*2,base=normalized(original),next=value===base?0:bytes;if(this.dirtyBytes-(prior?.bytes||0)+next>C.maxDirtyBytes)throw Error("dirty_limit");this.dirtyBytes+=next-(prior?.bytes||0);if(value===base)this.patches.delete(i);else this.patches.set(i,{value,bytes});b.breaks=count(value);b.tail=value.endsWith("\n");b.rows=Math.max(1,b.breaks+(b.tail&&i!==this.blocks.length-1?0:1));this.reflow()}
 // Retain untouched source byte ranges. Only touched blocks are re-encoded.
 async output(){if(!this.patches.size)return this.file;const parts=[];let cursor=0;for(const [i,patch] of [...this.patches].sort((a,b)=>a[0]-b[0])){const b=this.blocks[i];if(cursor<b.start)parts.push(this.file.slice(cursor,b.start));const raw=await this.raw(i),base=normalized(raw);let a=0,z=0;while(a<base.length&&a<patch.value.length&&base[a]===patch.value[a])a++;while(z<base.length-a&&z<patch.value.length-a&&base[base.length-1-z]===patch.value[patch.value.length-1-z])z++;if(a&&/[\uD800-\uDBFF]/.test(base[a-1]))a--;if(z&&/[\uDC00-\uDFFF]/.test(base[base.length-z]))z--;const rawOffset=n=>{let j=0,k=0;while(k<n&&j<raw.length){if(raw[j]==="\r"&&raw[j+1]==="\n")j++;j++;k++}return j};const eol=raw.includes("\r\n")?"\r\n":raw.includes("\r")?"\r":"\n";const replaced=raw.slice(0,rawOffset(a))+patch.value.slice(a,patch.value.length-z).replace(/\n/g,eol)+raw.slice(rawOffset(base.length-z));parts.push(encoder.encode(replaced));cursor=b.end}if(cursor<this.file.size)parts.push(this.file.slice(cursor));return new Blob(parts,{type:this.file.type})}
 async search(query,active=()=>true,onMatch=()=>{}){const q=query.toLocaleLowerCase();if(!q)return;let found=0;for(let i=0;i<this.blocks.length&&active();i++){const lines=(await this.read(i)).split("\n");if(!active())return;for(let j=0;j<lines.length;j++){if(lines[j].toLocaleLowerCase().includes(q)){onMatch({line:this.blocks[i].line+j,text:lines[j]});if(++found>=C.maxSearchResults)return}}}}
}
