import test from "node:test";
import assert from "node:assert/strict";
import {webcrypto} from "node:crypto";
import {indexedDB} from "fake-indexeddb";
import {createAgentKeyVault} from "../agent-key-vault.js";
import {binaryAttachment,binaryContent} from "../agent-binary.js";
import {runAgentTurn} from "../agent-channel.js";
test("vault reload restores only matching owner and removes on logout",async()=>{const opts={db:()=>indexedDB,crypto:()=>webcrypto};const v=createAgentKeyVault(opts);assert.equal(await v.save("a","sk-example"),true);const next=createAgentKeyVault(opts);assert.equal(await next.load("a"),"sk-example");assert.equal(await next.load("b"),null);assert.equal(await next.remove("a"),true);assert.equal(await v.load("a"),null)});
test("visual media is transported as native image input rather than JSON truncation",async()=>{const png=new Blob([Uint8Array.of(137,80,78,71,13,10,26,10)]);const value=await binaryAttachment("a.png",png);assert.equal(binaryContent(value).type,"input_image");let n=0;assert.equal(await runAgentTurn({prompt:"describe",channel:{call:async()=>value},request:async input=>{if(n++===0)return {output:[{type:"function_call",name:"read_visual",call_id:"1",arguments:"{}"}]};assert.equal(input.at(-1).output[0].type,"input_image");return {status:"completed",output:[{type:"message",content:[{type:"output_text",text:"ok"}]}]}}}),"ok");await assert.rejects(binaryAttachment("a.png",new Blob(["not PNG"])),/invalid_attachment/)});
