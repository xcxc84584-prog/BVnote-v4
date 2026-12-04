import test from "node:test";import assert from "node:assert/strict";import {derive,hsvToRGB,rgbToHSV} from "../palette.js";test("RGB round trips",()=>{for(const rgb of [[0,0,0],[255,255,255],[24,24,24],[0,128,255],[255,0,128]])assert.deepEqual(hsvToRGB(...rgbToHSV(rgb)),rgb)});test("sampled RGB colors have readable text",()=>{const l=a=>a.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);const parse=s=>s.match(/\d+/g).map(Number);for(let r=0;r<=255;r+=15)for(let g=0;g<=255;g+=15)for(let b=0;b<=255;b+=15){const p=derive([r,g,b]);for(const k of ["bg","surface","hover"]){const a=l(parse(p[k])),z=l(parse(p.text));assert.ok((Math.max(a,z)+.05)/(Math.min(a,z)+.05)>=4.5)}}});
test("presets preserve specified colors, readable text and distinct control borders",async()=>{
 const {CORE}=await import("../linkcore.js");
 const rgb=hex=>hex.slice(1).match(/../g).map(pair=>parseInt(pair,16));
 const channels=value=>value.match(/\d+/g).map(Number);
 const luminance=values=>values.map(n=>n/255).map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
 const ratio=(a,b)=>{const x=luminance(channels(a)),y=luminance(channels(b));return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};
 assert.deepEqual(CORE.palette.presets.map(row=>row[0]),["black","white","mistGray","hazeBlue","matcha","lavender","warmBeige","coral","midnight"]);
 assert.deepEqual(rgb(CORE.palette.presets.at(-1)[1]),[10,0,14]);
 assert.deepEqual(rgb(CORE.palette.presets.find(([id])=>id==="warmBeige")[1]),[249,248,232]);
 for(const [id,bg,surface,text] of CORE.palette.presets){
  const colors=derive(rgb(bg),id);
  assert.deepEqual(channels(colors.bg),rgb(bg));
  assert.deepEqual(channels(colors.surface),rgb(surface));
  assert.deepEqual(channels(colors.text),rgb(text));
  for(const k of ["bg","surface","hover"]){
   assert.ok(ratio(colors.text,colors[k])>=4.5,id+" "+k);
   assert.ok(ratio(colors.muted,colors[k])>=4.5,id+" muted");
   assert.ok(ratio(colors.border,colors[k])>=3,id+" border");
  }
 }
});

test("palette restore reads legacy RGB arrays and restores preset metadata",async()=>{
 const {applyPalette,readPalette}=await import("../palette.js");
 const rgb=[10,0,14],variables={};
 let saved=JSON.stringify(rgb);
 const priorStorage=globalThis.localStorage,priorDocument=globalThis.document;
 globalThis.localStorage={getItem:()=>saved};
 globalThis.document={documentElement:{style:{setProperty:(key,value)=>variables[key]=value}}};
 try{
  assert.deepEqual(readPalette(),rgb);
  applyPalette();assert.equal(variables["--bg"],"rgb(10,0,14)");
  assert.notEqual(variables["--surface"],"rgb(32,20,37)");
  saved=JSON.stringify({rgb,preset:"midnight"});
  applyPalette();assert.equal(variables["--surface"],"rgb(32,20,37)");
  saved=JSON.stringify({rgb:[232,223,210],preset:"warmBeige"});
  assert.deepEqual(readPalette(),[249,248,232]);
  applyPalette();assert.equal(variables["--bg"],"rgb(249,248,232)");
  saved=JSON.stringify([232,223,210]);
  assert.deepEqual(readPalette(),[232,223,210]);
  saved=JSON.stringify({rgb:[11,0,14],preset:"midnight"});
  applyPalette();assert.equal(variables["--bg"],"rgb(11,0,14)");
  assert.notEqual(variables["--surface"],"rgb(32,20,37)");
 }finally{
  globalThis.localStorage=priorStorage;
  globalThis.document=priorDocument;
 }
});
