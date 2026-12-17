import test from "node:test";
import assert from "node:assert/strict";
import {mapTools,nodeType,toolbarBack,fileTools} from "../study-toolbar.js";
import {words} from "../study-model.js";
import {CORE} from "../linkcore.js";
test("first level, canvas and files navigation",()=>{
 assert.deepEqual(mapTools("main"),["studyCanvasSettings","studyNodeActions","studyMapFiles"]);
 assert.deepEqual(mapTools("canvas"),["studyToolbarBack","studyFit","studyArrange","studyGrid","studyCurve"]);
 assert.deepEqual(mapTools("files"),["studyToolbarBack","studyMapImport","studyMapExport"]);
 assert.equal(toolbarBack("files"),"main");assert.equal(toolbarBack("create"),"node");
});
test("root, chat and attachment menus contain only supported operations",()=>{
 assert.equal(nodeType({parent:null}),"root");assert.equal(nodeType({parent:"r"}),"chat");assert.equal(nodeType({kind:"attachment",parent:"r"}),"attachment");
 assert.ok(!mapTools("manage","root").includes("studyDelete"));
 assert.ok(mapTools("manage","chat").includes("studyDelete"));assert.ok(mapTools("create","chat").includes("studyPeer"));
 assert.ok(!mapTools("create","attachment").includes("studyPeer"));assert.ok(!mapTools("manage","attachment").includes("studyCopy"));
 assert.ok(mapTools("node","attachment").includes("studyFileGroup"));assert.ok(!mapTools("node","chat").includes("studyFileGroup"));
 assert.ok(fileTools(true).includes("ws_edit"));assert.ok(!fileTools(false).includes("ws_edit"));
 for(const page of ["main","canvas","files","pick","single","multi","multiActions","multiMove","node","create","manage","structure","nodeFiles","move","link"])for(const type of ["root","chat","attachment"])for(const key of mapTools(page,type))if(key.startsWith("study"))assert.ok(words[key]?.length===CORE.languages.length&&words[key].every(Boolean),key);
});

test("three-stage selection modes preserve toolbar back navigation",()=>{
 assert.deepEqual(mapTools("pick"),["studyToolbarBack","studySingleSelect","studyMultiSelect"]);
 assert.deepEqual(mapTools("single"),["studyToolbarBack","studyPickNode"]);
 assert.deepEqual(mapTools("multi"),["studyToolbarBack","studySelectAll","studySelectDescendants","studyMultiActions"]);
 assert.equal(toolbarBack("single"),"pick");
 assert.equal(toolbarBack("multi"),"pick");
 assert.equal(toolbarBack("multiActions"),"multi");
 assert.equal(toolbarBack("multiMove"),"multiActions");
});
