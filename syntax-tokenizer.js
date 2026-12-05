import {CORE} from "./linkcore.js?v=0096";
const C=CORE.syntax;
const words={
cpp:"alignas auto break case catch class concept const constexpr continue decltype default delete do else enum explicit export extern for friend goto if inline namespace new noexcept operator private protected public requires return sizeof static struct switch template throw try typedef typename union using virtual volatile while",
python:"and as assert async await break class continue def del elif else except finally for from global if import in is lambda match case nonlocal not or pass raise return try while with yield",
javascript:"async await break case catch class const continue debugger default delete do else export extends finally for function if import in instanceof let new of return static super switch this throw try typeof var void while with yield",
typescript:"abstract as asserts async await class const declare enum export extends function implements import infer interface keyof let namespace private protected public readonly return satisfies type typeof var",
java:"abstract assert break case catch class const continue default do else enum extends final finally for foreach fun if implements import instanceof interface internal namespace new override package private protected public record return sealed static super switch synchronized this throw throws try using val var virtual void while",
rust:"as async await break const continue crate dyn else enum extern fn for if impl in let loop match mod move mut pub ref return self static struct super trait type unsafe use where while",
go:"break case chan const continue default defer else fallthrough for func go goto if import interface map package range return select struct switch type var",
shell:"begin break case continue do done elif else end esac exit export fi for foreach function if in local return switch then trap until while",
sql:"select from where join inner left right outer on as group by order having limit offset union all insert into values update set delete create alter drop table index view distinct with case when then else end begin commit rollback grant revoke null and or not exists between like",
config:"true false null yes no on off",json:"true false null",css:"important inherit initial unset revert",markup:"",assembly:"mov add sub mul div push pop call ret jmp je jne cmp test lea nop and or xor shl shr inc dec db dw dd section global"
};
const types="int float double char bool boolean void long short unsigned signed string number bigint object any unknown never byte decimal var usize isize u8 u16 u32 u64 i8 i16 i32 i64 f32 f64 uint int32 int64 error rune list dict tuple set bytes str None True False true false null undefined nil";
const sets=Object.fromEntries(Object.entries(words).map(([k,v])=>[k,new Set(v.split(" ").filter(Boolean))]));
const typeSet=new Set(types.split(" "));
export function languageFor(name){const ext=String(name||"").toLowerCase().trim().split(".").pop();return Object.entries(C.languages).find(([,v])=>v.split(" ").includes(ext))?.[0]||"plain"}
export function languageFromHint(hint){const v=String(hint||"").trim().toLowerCase();return Object.hasOwn(C.aliases,v)?C.aliases[v]:Object.hasOwn(C.languages,v)?v:languageFor(v)}
function lexicalTokens(line,language,state=""){const source=String(line),limit=Math.min(source.length,C.maxParseChars),out=[];let i=0,mode=state;const emit=(end,role)=>{if(end<=i)return;const text=source.slice(i,end);if(out.at(-1)?.role===role)out.at(-1).text+=text;else out.push({text,role});i=end};
const hash=["python","shell","config"].includes(language),slash=["cpp","javascript","typescript","java","rust","go"].includes(language),block=slash||["css","sql"].includes(language),kw=sets[language]||new Set();
if(language==="plain")return {tokens:[{text:source,role:"plain"}],state:""};
while(i<limit&&out.length<C.maxTokensPerLine){const rest=source.slice(i,limit),ch=rest[0];if(mode){let end=rest.indexOf(mode);if(mode!=="*/"&&mode!=="-->"&&language!=="go"){while(end>=0){let escapes=0;for(let p=end-1;p>=0&&rest[p]==="\\";p--)escapes++;if(escapes%2===0)break;end=rest.indexOf(mode,end+mode.length)}}emit(end<0?limit:i+end+mode.length,mode==="*/"||mode==="-->"?"comment":"string");if(end>=0)mode="";continue}
if(block&&rest.startsWith("/*")||language==="markup"&&rest.startsWith("<!--")){const open=language==="markup"?"<!--":"/*";mode=language==="markup"?"-->":"*/";emit(i+open.length,"comment");continue}
if((slash&&rest.startsWith("//"))||(hash&&ch==="#")||(language==="sql"&&rest.startsWith("--"))||(language==="assembly"&&ch===";")){emit(limit,"comment");continue}
if(language==="cpp"&&ch==="#"&&source.slice(0,i).trim()===""){emit(limit,"meta");continue}
if(language==="python"&&(rest.startsWith('"""')||rest.startsWith("'''"))){mode=rest.slice(0,3);emit(i+3,"string");continue}
if(ch===String.fromCharCode(96)&&["javascript","typescript","go"].includes(language)){mode=ch;emit(i+1,"string");continue}
if(ch==='"'||ch==="'"||ch===String.fromCharCode(96)){let n=1;while(n<rest.length){if(rest[n]==="\\"){n+=2;continue}if(rest[n++]===ch)break}emit(i+Math.min(n,rest.length),language==="json"&&/^\s*:/.test(rest.slice(n))?"property":"string");continue}
let m=rest.match(/^(?:0[xX][\da-fA-F]+|0[bB][01]+|\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/);if(m){emit(i+m[0].length,"number");continue}
m=rest.match(language==="css"||language==="markup"||language==="config"?/^[A-Za-z_$][\w$-]*/:/^[A-Za-z_$][\w$]*/);if(m){const v=m[0],after=rest.slice(v.length),k=language==="sql"||language==="assembly"?v.toLowerCase():v;emit(i+v.length,kw.has(k)||language==="typescript"&&sets.javascript.has(k)?"keyword":typeSet.has(k)?"type":/^\s*\(/.test(after)?"function":/^\s*[:=]/.test(after)&&["config","css"].includes(language)?"property":"plain");continue}
if(language==="markup"&&/[<>\/=]/.test(ch)){emit(i+1,"meta");continue}
emit(i+1,/[+\-*\/%=!&|^~?:<>]/.test(ch)?"operator":"plain")}
if(i<source.length)emit(source.length,"plain");return {tokens:out,state:mode}}

export function tokensFor(line,language,state=""){
 if(language!=="markup")return lexicalTokens(line,language,state);
 const source=String(line),out=[];let pos=0,mode=state,embedded="",inner="";
 if(mode.startsWith("embed:")){const parts=mode.split(":");embedded=parts[1];inner=parts.slice(2).join(":");mode=""}
 const push=(tokens)=>out.push(...tokens);
 const tags=CORE.syntax.embeddedTags;
 while(pos<source.length){
  if(out.length>=C.maxTokensPerLine){out.push({text:source.slice(pos),role:"plain"});break}
  if(embedded){const end=new RegExp("</"+embedded+"\\s*>","i").exec(source.slice(pos)),stop=end?pos+end.index:source.length;const result=lexicalTokens(source.slice(pos,stop),tags[embedded],inner);push(result.tokens);inner=result.state;pos=stop;if(!end)break;out.push({text:end[0],role:"meta"});pos+=end[0].length;embedded="";inner="";continue}
  if(mode==="-->"){const end=source.indexOf("-->",pos),stop=end<0?source.length:end+3;out.push({text:source.slice(pos,stop),role:"comment"});pos=stop;if(end>=0)mode="";continue}
  if(source.startsWith("<!--",pos)){mode="-->";out.push({text:"<!--",role:"comment"});pos+=4;continue}
  const tag=source.slice(pos).match(/^<\/?([A-Za-z][\w:-]*)(?:\s[^<>]*?)?\s*\/?>/);
  if(tag){out.push({text:tag[0],role:"meta"});const name=tag[1].toLowerCase();pos+=tag[0].length;if(Object.hasOwn(tags,name)&&!tag[0].startsWith("</")&&!tag[0].endsWith("/>"))embedded=name;continue}
  const end=source.indexOf("<",pos+1),stop=end<0?source.length:end;out.push({text:source.slice(pos,stop),role:"plain"});pos=stop
 }
 return {tokens:out,state:embedded?"embed:"+embedded+":"+inner:mode}
}
export function markdownTokens(source,hint){const language=languageFromHint(hint),text=String(source);if(language==="plain"||text.length>C.maxMarkdownCodeChars)return null;const lines=text.split("\n");if(lines.length>C.maxMarkdownCodeLines)return null;let state="";return lines.map(line=>{const result=tokensFor(line,language,state);state=result.state;return result.tokens})}
