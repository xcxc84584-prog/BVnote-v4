/* Logical repository placement model (opt-in; no physical file mutations).
 * A repository's stable ID is independent of its logical parent.
 * This module deliberately does not migrate legacy directory trees.
 */
const REPO_ID = /^repo_[0-9a-f-]{36}$/;
const validId = id => typeof id === "string" && REPO_ID.test(id);
const fail = code => { throw new Error(code); };

export function validatePlacementIndex(index) {
  if (!index || index.schema !== 1 || !Array.isArray(index.entries)) fail("placement_invalid_schema");
  const byId = new Map();
  const physicalPaths = new Set();
  for (const entry of index.entries) {
    if (!entry || !validId(entry.id) || (entry.parentId !== null && !validId(entry.parentId)) ||
        !Array.isArray(entry.storagePath) || entry.storagePath.length === 0 ||
        entry.storagePath.at(-1) !== entry.id ||
        entry.storagePath.some(part => !validId(part)) ||
        new Set(entry.storagePath).size !== entry.storagePath.length ||
        !Number.isSafeInteger(entry.revision) || entry.revision < 0 || byId.has(entry.id))
      fail("placement_invalid_entry");
    const pathKey = JSON.stringify(entry.storagePath);
    if (physicalPaths.has(pathKey)) fail("placement_duplicate_storage_path");
    physicalPaths.add(pathKey);
    byId.set(entry.id, entry);
  }
  for (const entry of byId.values()) {
    if (entry.parentId !== null && !byId.has(entry.parentId)) fail("placement_missing_parent");
    const visited = new Set([entry.id]);
    let parent = entry.parentId;
    while (parent !== null) {
      if (visited.has(parent)) fail("placement_cycle");
      visited.add(parent);
      parent = byId.get(parent)?.parentId;
      if (parent === undefined) fail("placement_missing_parent");
    }
  }
  return byId;
}

export function planLogicalMove(index, ids, destinationId, expectedRevisions = {}) {
  const byId = validatePlacementIndex(index);
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size !== ids.length ||
      (destinationId !== null && !byId.has(destinationId))) fail("placement_invalid_move");
  const selected = new Set(ids);
  for (const id of ids) {
    const entry = byId.get(id);
    if (!entry || entry.parentId === destinationId) fail("placement_invalid_move");
    if (Object.hasOwn(expectedRevisions, id) && expectedRevisions[id] !== entry.revision)
      fail("placement_revision_conflict");
  }
  // Reject moving a parent under its descendant, including indirect cycles.
  let ancestor = destinationId;
  while (ancestor !== null) {
    if (selected.has(ancestor)) fail("placement_cycle");
    ancestor = byId.get(ancestor).parentId;
  }
  const entries = index.entries.map(entry => selected.has(entry.id)
    ? {...entry, parentId: destinationId, revision: entry.revision + 1}
    : {...entry});
  const next = {...index, entries, revision: (index.revision || 0) + 1};
  validatePlacementIndex(next);
  return next;
}

export function logicalChildren(index, parentId) {
  validatePlacementIndex(index);
  return index.entries.filter(entry => entry.parentId === parentId);
}
