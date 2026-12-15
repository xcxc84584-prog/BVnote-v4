import test from 'node:test';
import assert from 'node:assert/strict';
import {featureAllowed} from '../feature-access.js';
import {CORE} from '../linkcore.js';
import {words,zoomAt,reconcile,withoutNode,arrange,limits,isAttachment,attachmentRows,contextMenuPosition} from '../study-model.js';

test('MAP and MCP are public independently of developer status and membership',()=>{
 for(const member of [true,false])for(const developer of [true,false])for(const blocked of [true,false]){
  const account={member,developer,blocked};
  assert.equal(featureAllowed('study',account),!blocked);
  assert.equal(featureAllowed('collaboration',account),!blocked);
  assert.equal(featureAllowed('aiKey',account),!blocked);
  assert.equal(featureAllowed('repositoryBackup',account),member&&!blocked);
  assert.equal(featureAllowed('mcpAgent',account),!blocked);
 }
 for(const group of Object.values(words))assert.ok(group.length===CORE.languages.length&&group.every(Boolean));
});
test('node menu anchors within desktop and offset narrow dock bounds',()=>{
 const bounds={left:800,right:1200,top:80,bottom:700},size={width:210,height:250};
 const a={left:850,right:930,top:160,bottom:200};
 assert.deepEqual(contextMenuPosition(a,bounds,size),{x:938,y:160});
 const b={left:1090,right:1180,top:640,bottom:680};
 const p=contextMenuPosition(b,bounds,size);
 assert.equal(p.x,872);assert.equal(p.y,444);
 const narrow={left:870,right:1200,top:80,bottom:700};
 const n={left:970,right:1100,top:100,bottom:150};
 const q=contextMenuPosition(n,narrow,size);
 assert.equal(q.y,158);assert.ok(q.x>=narrow.left&&q.x+size.width<=narrow.right);
});
test('pinch preserves focal point even at clamp',()=>{
 const v={x:10,y:20,s:1};
 zoomAt(v,[30,50],[100,120],100);
 assert.equal(v.s,limits.max);
 assert.equal(v.x+20*v.s,100);
 assert.equal(v.y+30*v.s,120);
});
test('reconcile orphans without reviving deleted chats or cycles',()=>{
 const rows=[{id:'a'},{id:'b'},{id:'c'}];
 const g=reconcile(rows,{nodes:[{id:'b',parent:'c'},{id:'c',parent:'b'}],links:[['b','gone']]});
 assert.equal(g.links.length,0);
 assert.equal(g.nodes.length,3);
 assert.ok(g.nodes.some(n=>n.parent==='a'));
});
for(const count of [100,1000])test('layout '+count,()=>{
 const rows=Array.from({length:count},(_,id)=>({id:String(id)}));
 const graph=reconcile(rows,{});
 arrange(graph.nodes);
 assert.equal(new Set(graph.nodes.map(n=>[n.x,n.y].join())).size,count);
});

import {encodeStudyEvent} from '../agent-journal-event.js';
import {decodePermissionEvent} from '../permission-log-view.js';
test('map telemetry survives journal transport without chat data',()=>{
 const chainId=crypto.randomUUID(),event='learning.map.gesture.end';
 const raw=encodeStudyEvent({chainId,event,fps:59.9,frameIntervalP95Ms:17.1,totalNodeCount:1000,visibleNodeCount:20,text:'private'});
 assert.ok(raw.length<=100&&!raw.includes('private'));
 assert.deepEqual(decodePermissionEvent(raw),{event,chainId,fps:60,p95:17,total:1000,visible:20});
});

test("attachment metadata survives reconciliation, children and arrangement",()=>{
 const id="att_12345678-1234-1234-1234-123456789abc";
 const att={id,kind:"attachment",name:"photo.png",size:42,mime:"image/png",parent:"root",x:100,y:100};
 const data={nodes:[att,{id:"child",parent:id}],links:[[id,"child"]]};
 const rows=[{id:"root"},{id:"child"},...attachmentRows(data)];
 const g=reconcile(rows,data);
 const n=g.nodes.find(n=>n.id===id);
 assert.ok(isAttachment(n));
 assert.equal(n.name,"photo.png");assert.equal(n.size,42);assert.equal(n.parent,"root");
 assert.equal(g.nodes.find(n=>n.id==="child").parent,id);
 assert.deepEqual(g.links,[[id,"child"]]);
 arrange(g.nodes);
 assert.ok(g.nodes.find(n=>n.id==="child").y>n.y);
});
test("image extensions use typed file icons",()=>{
 for(const [extension,label] of [["png","PNG"],["jpeg","JPG"],["jpg","JPG"],["webp","WEBP"]]){
  assert.equal(CORE.workspace.fileIcons.find(x=>x.extensions.includes(extension))?.label,label);
 }
});

test('delete preview reconnects descendants without changing the committed graph',()=>{
 const graph=reconcile([{id:'a'},{id:'b'},{id:'c'}],{nodes:[{id:'c',parent:'b'}],links:[['b','c'],['a','c']]});
 const before=structuredClone(graph);
 const next=withoutNode(graph,'b');
 assert.deepEqual(next.nodes.map(n=>[n.id,n.parent]),[['a',null],['c','a']]);
 assert.deepEqual(next.links,[['a','c']]);
 assert.deepEqual(graph,before);
 assert.throws(()=>withoutNode(graph,'a'),/repoInvalid/);
});

test("multi-file attachment metadata and legacy refs remain compatible",async()=>{const {attachmentFiles,nodePosition}=await import("../study-model.js");const id="att_12345678-1234-1234-1234-123456789abc",file={id,name:"a.md",size:4,mime:"text/markdown"},other={...file,id:"att_22345678-1234-1234-1234-123456789abc",name:"b.md"};const legacy={...file,kind:"attachment"};assert.deepEqual(attachmentFiles(legacy),[file]);const n={...legacy,name:"Notes",size:8,files:[file,other],parent:"root",x:0,y:100};const data={nodes:[n,{id:"child",parent:id}],links:[]};const graph=reconcile([{id:"root"},{id:"child"},...attachmentRows(data)],data);assert.deepEqual(attachmentFiles(graph.nodes.find(x=>x.id===id)),[file,other]);assert.equal(graph.nodes.find(x=>x.id==="child").parent,id);assert.ok(nodePosition(graph.nodes,id).y>100);assert.equal(withoutNode(graph,id).nodes.find(x=>x.id==="child").parent,"root");assert.equal(isAttachment({...n,size:9}),false)});

test("versioned file blobs preserve stable logical identity and survive reconciliation",async()=>{const {attachmentFiles,attachmentBlobId}=await import("../study-model.js");const id="att_12345678-1234-1234-1234-123456789abc",blobId="att_22345678-1234-1234-1234-123456789abc";const n={id,kind:"attachment",name:"Node",mime:"text/plain",size:4,parent:"root",files:[{id,name:"a.txt",mime:"text/plain",size:4,blobId}]};const g=reconcile([{id:"root"},...attachmentRows({nodes:[n]})],{nodes:[n]});const ref=attachmentFiles(g.nodes[1])[0];assert.equal(ref.id,id);assert.equal(attachmentBlobId(ref),blobId);assert.equal(g.version,3);assert.equal(isAttachment({...n,files:[{...ref,blobId:"../escape"}]}),false)});
