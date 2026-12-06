import test from "node:test";
import assert from "node:assert/strict";
import { FAQ_TEXT, FAQ_GROUPS, FAQ_QUESTIONS, faqWords, faqImages } from "../faq-content.js";

test("FAQ supports six languages and six complete questions",()=>{
  assert.deepEqual(Object.keys(FAQ_TEXT),["zh-TW","en","fr","ja","es","hi"]);
  assert.equal(FAQ_QUESTIONS.length,6);
  for(const locale of Object.keys(FAQ_TEXT)){
    const words=faqWords(locale);
    for(const q of FAQ_QUESTIONS){
      assert.ok(words[q.question],locale+" "+q.id);
      for(const i of q.list||[])assert.ok(words[i]);
      if(q.count){
        assert.ok(words[q.summary]&&words[q.title]&&words[q.warning]);
        const images=faqImages(q,locale);
        assert.equal(images.length,q.count);
        assert.equal(new Set(images.map(i=>i.src)).size,q.count);
        assert.ok(images.every(i=>i.description&&!i.description.includes("undefined")));
      }
    }
  }
  assert.deepEqual(FAQ_QUESTIONS[0].list,[38,39,40]);
});
test("Claude uses a distinct six-step tutorial and a shared MCP guide",()=>{
  const g=FAQ_GROUPS.find(g=>g.id==="claude");
  assert.ok(g.shared);
  assert.equal(g.count,6);
  assert.equal(g.steps,6);
  assert.deepEqual(faqImages(g,"zh-TW").map(i=>i.src),Array.from({length:6},(_,i)=>"./faq-assets/claude-"+String(i+1).padStart(2,"0")+".webp"));
});

import { readFileSync } from "node:fs";
test("all FAQ image resources exist",()=>{
 for(const group of FAQ_GROUPS)for(const item of faqImages(group,"zh-TW")){
  const b=readFileSync(new URL("."+item.src,import.meta.url));
  assert.equal(b.toString("ascii",0,4),"RIFF");
  assert.equal(b.toString("ascii",8,12),"WEBP");
 }
});
