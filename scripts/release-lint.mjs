import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {readFileSync} from "node:fs";
const root=fileURLToPath(new URL("../",import.meta.url));
const git=(...args)=>execFileSync("git",args,{cwd:root,encoding:"utf8",maxBuffer:64*1024*1024});
const baseline=process.argv[2];
if(!baseline||!/^[a-f0-9]{40}$/.test(baseline))throw Error("Provide trusted baseline commit SHA");
const version=JSON.parse(readFileSync(root+"release.json","utf8")).version;
if(!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version))throw Error("Invalid manifest version");
const source=p=>/\.(?:js|mjs|cjs|ts|tsx|jsx|html|css|json|toml|yaml|yml|ps1|cmd|sh|sql)$/i.test(p)&&!/(^|\/)(?:tests?|test-support|docs|node_modules)(\/|$)/.test(p)&&!/(^|\/)(?:package-lock|npm-shrinkwrap)\.json$/.test(p);
function literals(path,line){
 if(path==="release.json")return [];
 if(path==="linkcore.js")line=line.replace(/\bversion:"\d+\.\d+\.\d+"/,"");
 if(path==="index.html")line=line.replace(/id="version">v\d+\.\d+\.\d+<\/footer>/,"");
 if(path==="package.json")line=line.replace(/^\s*"version"\s*:\s*"\d+\.\d+\.\d+"\s*,?\s*$/,"");
 // Pinned third-party package URLs are dependency versions, not application releases.
 if(path==="core/agent.js")line=line.replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@xterm\/(?:xterm|addon-fit)@\d+\.\d+\.\d+\//g,"");
 const found=[];
 // Generated cache references are permitted only on local resource paths.
 line=line.replace(/(?:\.{1,2}\/|\/)?[\w./-]+\.(?:js|mjs|css|html|svg)\?v=\d{3,}(?!\d)/g,match=>{return "";});
 for(const m of line.matchAll(/(?<![\d.])(?:v)?0\.\d+\.\d+(?![\d.])|\?v=\d{3,}(?!\d)|["']00\d{2,}["']/g))found.push(m[0]);
 return found;
}
const paths=git("diff","--name-only","--diff-filter=ACMR","-z",baseline,"HEAD").split("\0").filter(Boolean).filter(source);
let failures=0;
for(const path of paths){
 let old="";try{old=git("show",baseline+":"+path)}catch{}
 const now=readFileSync(root+path,"utf8");
 const prior=new Map();
 for(const line of old.split(/\r?\n/))for(const v of literals(path,line))prior.set(v,(prior.get(v)||0)+1);
 for(const [i,line] of now.split(/\r?\n/).entries())for(const v of literals(path,line)){
  const n=prior.get(v)||0;
  if(n)prior.set(v,n-1);
  else{console.error(path+":"+(i+1)+": new release literal "+v);failures++;}
 }
}
if(failures)process.exitCode=1;
else console.log("No new release literals relative to "+baseline);
