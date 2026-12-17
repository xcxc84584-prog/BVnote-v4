import test from "node:test";
import assert from "node:assert/strict";
import {validatePlacementIndex, planLogicalMove, logicalChildren} from "../repository-placement.js";

const id = n => "repo_" + String(n).padStart(36, "0");
const fixture = () => ({schema:1, revision:0, entries:[
  {id:id(1),parentId:null,storagePath:[id(1)],revision:0},
  {id:id(2),parentId:null,storagePath:[id(2)],revision:0},
  {id:id(3),parentId:id(1),storagePath:[id(1),id(3)],revision:0}
]});

test("logical move changes only parent, retaining physical storage path", () => {
  const old = fixture();
  const next = planLogicalMove(old,[id(3)],id(2),{[id(3)]:0});
  assert.equal(logicalChildren(next,id(2))[0].id,id(3));
  assert.deepEqual(next.entries[2].storagePath,old.entries[2].storagePath);
  assert.equal(old.entries[2].parentId,id(1));
});
test("cycle and stale revisions are rejected", () => {
  assert.throws(()=>planLogicalMove(fixture(),[id(1)],id(3)),/placement_cycle/);
  assert.throws(()=>planLogicalMove(fixture(),[id(3)],id(2),{[id(3)]:5}),/placement_revision_conflict/);
});
test("invalid parent and duplicate entries are rejected", () => {
  const missing=fixture();missing.entries[2].parentId=id(9);
  assert.throws(()=>validatePlacementIndex(missing),/placement_missing_parent/);
  const duplicate=fixture();duplicate.entries.push({...duplicate.entries[0]});
  assert.throws(()=>validatePlacementIndex(duplicate),/placement_invalid_entry/);
});
