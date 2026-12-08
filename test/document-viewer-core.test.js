import test from "node:test";
import assert from "node:assert/strict";
import {lazyViewer,editorBridge} from "../document-viewer-core.js";
test("Viewer facade does not create DOM or engines until requested and reuses the instance",async()=>{
 let created=0,opened=false;const events=[];
 const view=lazyViewer(()=>{created++;return {async open(options){opened=true;events.push(["open",options]);return options},async openDraft(options){opened=true;events.push(["draft",options])},close(){opened=false;events.push(["close"])},back(){opened=false;events.push(["back"]);return true},get opened(){return opened}}});
 assert.equal(view.opened,false);view.close();view.back();assert.equal(created,0);
 assert.equal(await view.open("file"),"file");assert.equal(view.opened,true);assert.equal(created,1);
 view.close();assert.equal(view.opened,false);await view.openDraft("draft");assert.equal(view.back(),true);assert.equal(view.opened,false);assert.equal(created,1);
 assert.deepEqual(events,[["open","file"],["close"],["draft","draft"],["back"]]);
});

test("Shared editor bridge retains current source snapshot through reload and clears it on close",async()=>{
 const ui={dialog:{},body:{},position:{},total:{},go:{},editButton:{}},snapshots=[];
 const editor={active:false,async start(options,line){snapshots.push([await options.getEditorFile(),line,options.name])},close(){this.active=false}};
 const bridge=editorBridge(opts=>{assert.equal(opts.button,ui.editButton);return editor},ui,{});
 const old=new Blob(["old"]),next=new Blob(["new"]);
 bridge.prepare({name:"note.txt",saveFile:async()=>{}});bridge.file(old);assert.equal(ui.editButton.hidden,false);await bridge.start(1);
 bridge.reset();assert.equal(ui.editButton.hidden,true);
 bridge.prepare({name:"note.txt",saveFile:async()=>{}});bridge.file(next);await bridge.start(2);
 assert.deepEqual(snapshots,[[old,1,"note.txt"],[next,2,"note.txt"]]);
 bridge.reset();assert.equal(ui.editButton.hidden,true);
});
