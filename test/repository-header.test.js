import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
test("repository toolbar keeps Agent, repository management and settings in order",()=>{
 const source=readFileSync(new URL("../repository-ui.js",import.meta.url),"utf8");
 const helper=source.match(/export function orderRepositoryHeader\([^\n]+\n[\s\S]*?\n\}/);
 assert.ok(helper);
 assert.ok(source.includes('orderRepositoryHeader($("settings"),$("repoAdd"),agentStorage.button,rootButton,$("repoBack"));'));
 const orderHeader=runInNewContext(helper[0].replace("export ","")+";orderRepositoryHeader");
 for(const initial of [["repoAdd","repoBack","settings","wsRoot","repoAgent"],["settings","wsRoot","repoAgent","repoBack","repoAdd"],["repoBack","wsRoot","repoAgent","repoAdd","settings"]]){
  const order=[...initial];
  const parentNode={append(node){order.splice(order.indexOf(node.id),1);order.push(node.id)}};
  const nodes=new Map(order.map(id=>[id,{id,parentNode}]));
  for(let i=0;i<2;i++)orderHeader(...["settings","repoAdd","repoAgent","wsRoot","repoBack"].map(id=>nodes.get(id)));
  assert.deepEqual(order,["repoBack","wsRoot","repoAgent","repoAdd","settings"]);
  assert.deepEqual(order.filter(id=>!["repoBack","wsRoot"].includes(id)),["repoAgent","repoAdd","settings"]);
 }
});
