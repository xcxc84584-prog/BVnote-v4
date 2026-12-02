import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
test("repository toolbar keeps Agent, repository management and settings in order",()=>{
 const source=readFileSync(new URL("../repository-ui.js",import.meta.url),"utf8");
 const ordering=source.match(/\$\("settings"\)\.before\(\$\("repoAdd"\)\);\$\("repoAdd"\)\.before\(agentStorage\.button\);/);
 assert.ok(ordering,"toolbar placement operations must be present");
 for(const nested of [false,true]){
  const order=["repoAdd","repoBack","settings","wsRoot","repoAgent"];
  const nodes=new Map(order.map(id=>[id,{id,before(node){order.splice(order.indexOf(node.id),1);order.splice(order.indexOf(id),0,node.id)}}]));
  runInNewContext(ordering[0],{$:id=>nodes.get(id),agentStorage:{button:nodes.get("repoAgent")}});
  const visible=order.filter(id=>nested||!["repoBack","wsRoot"].includes(id));
  assert.deepEqual(visible,nested?["repoBack","wsRoot","repoAgent","repoAdd","settings"]:["repoAgent","repoAdd","settings"]);
 }
});
