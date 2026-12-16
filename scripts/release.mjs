import {portalMarkup,portalCSS,standalonePortal} from "../brand-logo.js";
import {renderAgentManual} from "./agent-manual.mjs";
import {readFileSync,writeFileSync,readdirSync,renameSync} from "node:fs";
import {join,relative} from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../",import.meta.url));
const args=process.argv.slice(2);
if(args.some(x=>x!=="--check"))throw Error("Usage: node scripts/release.mjs [--check]");
const check=args.includes("--check");
const {version}=JSON.parse(readFileSync(join(root,"release.json"),"utf8"));
if(typeof version!=="string"||!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))throw Error("Invalid release version; expected semantic version");
const tag=version.replaceAll(".","");
// Generated files are committed for branch-based GitHub Pages and Workers Builds.
const skip=new Set(["node_modules","test","tests","docs","scripts","dist","coverage"]);
const changes=[];
function plan(path,transform){
 const before=readFileSync(path,"utf8"),after=transform(before);
 if(before!==after)changes.push({path,before,after});
}
function walk(dir){
 for(const e of readdirSync(dir,{withFileTypes:true})){
  if(e.name.startsWith(".")||skip.has(e.name))continue;
  const path=join(dir,e.name);
  if(e.isDirectory())walk(path);
  else if(e.isFile()&&/\.(?:js|mjs|html|css)$/.test(e.name)){
   const rel=relative(root,path).replaceAll("\\","/");
   plan(path,s=>{
    let out=s.replace(/\?v=\d{3,}(?!\d)/g,"?v="+tag);
    if(rel==="linkcore.js"){
     if(!/\bversion:"\d+\.\d+\.\d+"/.test(out))throw Error("CORE version marker missing");
     out=out.replace(/\bversion:"\d+\.\d+\.\d+"/,'version:"'+version+'"');
    }
    if(rel==="index.html"){
     if(!/id="version">v\d+\.\d+\.\d+<\/footer>/.test(out))throw Error("Footer version marker missing");
     out=out.replace(/id="version">v\d+\.\d+\.\d+<\/footer>/,'id="version">v'+version+'</footer>');
    }
    if(rel.endsWith(".html"))out=out.replace(/<svg[^>]*data-portal-logo="([^"]+)"[^>]*>[\s\S]*?<\/svg>/g,(markup,id)=>{
     const attrs=markup.slice(0,markup.indexOf(">")),className=attrs.match(/class="([^"]+)"/)[1].split(" ").filter(c=>c!=="portal-mark").join(" ");
     return portalMarkup(id,{className,mode:attrs.match(/data-portal-mode="([^"]+)"/)[1],label:attrs.includes('role="img"'),size:Number(attrs.match(/ width="(\d+)"/)?.[1])||undefined});
    });
    if(rel==="style.css"){const eol=out.includes("\r\n")?"\r\n":"\n";out=out.replace(/\/\* BEGIN GENERATED PORTAL V2 \*\/[\s\S]*?\/\* END GENERATED PORTAL V2 \*\//,["/* BEGIN GENERATED PORTAL V2 */",portalCSS.replaceAll("\n",eol),"/* END GENERATED PORTAL V2 */"].join(eol));}
    return out;
   });
  }
 }
}
walk(root);
plan(join(root,"logo.svg"),s=>{const expected=standalonePortal()+"\n";return s.replaceAll("\r\n","\n")===expected?s:expected});
// Git checkout may translate LF to CRLF on Windows; compare canonical Markdown text, not platform line endings.
plan(join(root,"docs/agent-manual.md"),s=>{const expected=renderAgentManual(version);return s.replaceAll("\r\n","\n")===expected?s:expected});
plan(join(root,"package.json"),s=>{const p=JSON.parse(s);if(p.version===version)return s;p.version=version;return JSON.stringify(p,null,2)+"\n";});
if(check&&changes.length){for(const c of changes)console.error("Release drift: "+relative(root,c.path));process.exitCode=1;}
else if(!check){for(const c of changes){const tmp=c.path+".release-tmp";writeFileSync(tmp,c.after,{flag:"wx"});renameSync(tmp,c.path);}}
console.log("Release "+version+" ("+tag+"): "+changes.length+" "+(check?"out of sync":"generated")+" files");

// Release assets must be regenerated after release-blocking fixes.
