import test from "node:test";
import assert from "node:assert/strict";
import {initPalette} from "../palette.js";
import {CORE} from "../linkcore.js";
import {readFileSync,readdirSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {execFileSync} from "node:child_process";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("pointer drag updates RGB inputs, theme and persisted value",()=>{
 class El extends EventTarget{constructor(){super();this.style={};this.value="";this.defaultValue=""}getBoundingClientRect(){return {left:0,top:0,width:100,height:100}}setPointerCapture(){}}
 const nodes=Object.fromEntries(["plane","dot","hue","rgbR","rgbG","rgbB"].map(k=>[k,new El()]));const vars={},saved={};
 globalThis.document={querySelector:s=>nodes[s.slice(1)],documentElement:{style:{setProperty:(k,v)=>vars[k]=v}}};globalThis.window=new EventTarget();globalThis.localStorage={getItem:k=>saved[k]??null,setItem:(k,v)=>saved[k]=v};
 const emit=(target,type,props)=>target.dispatchEvent(Object.assign(new Event(type,{cancelable:true}),props));
 const rgb=()=>["rgbR","rgbG","rgbB"].map(k=>Number(nodes[k].value));
 initPalette();assert.deepEqual(rgb(),[24,24,24]);
 emit(nodes.plane,"pointerdown",{button:0,pointerId:1,clientX:100,clientY:0});assert.deepEqual(rgb(),[255,0,0]);
 emit(window,"pointermove",{pointerId:1,clientX:0,clientY:0});assert.deepEqual(rgb(),[255,255,255]);
 emit(window,"pointerup",{pointerId:1,clientX:100,clientY:50});assert.deepEqual(rgb(),[128,0,0]);assert.equal(vars["--bg"],"rgb(128,0,0)");assert.deepEqual(JSON.parse(saved[CORE.keys.palette]),rgb());
 nodes.hue.value="120";emit(nodes.hue,"input",{});assert.deepEqual(rgb(),[0,128,0]);
 nodes.rgbB.value="200";emit(nodes.rgbB,"input",{});assert.deepEqual(rgb(),[0,128,200]);emit(nodes.rgbB,"change",{});assert.deepEqual(JSON.parse(saved[CORE.keys.palette]),[0,128,200]);
});
test("release version and resource cache keys agree",()=>{const h=read("index.html"),tag=CORE.version.replaceAll(".","");assert.equal(JSON.parse(read("release.json")).version,CORE.version);assert.equal(JSON.parse(read("package.json")).version,CORE.version);assert.ok(h.includes('id="version">v'+CORE.version+'</footer>'));assert.ok(h.includes('app.js?v='+tag));assert.ok(h.includes('style.css?v='+tag));for(const f of readdirSync(new URL("../",import.meta.url)).filter(x=>x.endsWith(".js"))){execFileSync(process.execPath,["--check",fileURLToPath(new URL("../"+f,import.meta.url))]);for(const m of read(f).matchAll(/from\s*["']\.\/([^"'?]+\.js)(?:\?v=([^"']+))?["']/g)){assert.equal(m[2],tag,f);read(m[1])}}});
test("critical DOM references exist",()=>{const h=read("index.html"),ids=[...h.matchAll(/\bid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(ids).size,ids.length);for(const f of ["app.js","palette.js","language.js"]){for(const m of read(f).matchAll(/(?:\$\("|querySelector\("#)([\w-]+)"\)/g))assert.ok(ids.includes(m[1]),f+" missing "+m[1])}for(const id of ["settings","signin","rgbR","rgbG","rgbB","plane","hue"])assert.ok(ids.includes(id))});

test("release tags are consistent across production modules and HTML",()=>{const root=new URL("../",import.meta.url),tag=CORE.version.replaceAll(".","");function walk(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){if(entry.name.startsWith(".")||["node_modules","test","tests"].includes(entry.name))continue;const url=new URL(entry.name+(entry.isDirectory()?"/":""),dir);if(entry.isDirectory())walk(url);else if(/\.(?:js|mjs|html)$/.test(entry.name)){const src=readFileSync(url,"utf8");for(const m of src.matchAll(/\?v=(\d{4})(?!\d)/g))assert.equal(m[1],tag,url.pathname)}}}walk(root)});
