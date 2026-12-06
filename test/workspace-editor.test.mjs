import test from "node:test";
import assert from "node:assert/strict";
import {createLineModel} from "../agent-workspace/editor.js";
test("line parser retains unchanged prefix and reparses affected multiline state",()=>{const m=createLineModel("javascript");m.update("const a=1;\n/*\ncomment\n*/\nconst b=2;");assert.equal(m.line(2)[0].role,"comment");assert.equal(m.parsed,3);m.line(4);assert.equal(m.parsed,5);m.update("const a=1;\n//\ncomment\n*/\nconst b=2;");assert.equal(m.parsed,1);assert.notEqual(m.line(2)[0].role,"comment")});
