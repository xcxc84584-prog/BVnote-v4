import test from "node:test";
import assert from "node:assert/strict";
import {lazyViewer} from "../document-viewer-core.js";
test("Viewer facade does not create DOM or engines until requested and reuses the instance",async()=>{
 let created=0,opened=false;const events=[];
 const view=lazyViewer(()=>{created++;return {async open(options){opened=true;events.push(["open",options]);return options},async openDraft(options){opened=true;events.push(["draft",options])},close(){opened=false;events.push(["close"])},back(){opened=false;events.push(["back"]);return true},get opened(){return opened}}});
 assert.equal(view.opened,false);view.close();view.back();assert.equal(created,0);
 assert.equal(await view.open("file"),"file");assert.equal(view.opened,true);assert.equal(created,1);
 view.close();assert.equal(view.opened,false);await view.openDraft("draft");assert.equal(view.back(),true);assert.equal(view.opened,false);assert.equal(created,1);
 assert.deepEqual(events,[["open","file"],["close"],["draft","draft"],["back"]]);
});
