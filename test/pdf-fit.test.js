import test from "node:test";
import assert from "node:assert/strict";
import {fitScale,pageNumber} from "../pdf-viewer.js";
test("portrait and landscape pages fit both viewport axes",()=>{assert.equal(fitScale(420,594,210,297,0),2);assert.equal(fitScale(420,297,210,297,0),1);assert.equal(fitScale(297,210,297,210,0),1);assert.ok(fitScale(320,480,210,297,4)*210<=312);});
test("page bounds",()=>{assert.equal(pageNumber(12,128),12);assert.equal(pageNumber(129,128),null);assert.equal(pageNumber(0,128),null);});
