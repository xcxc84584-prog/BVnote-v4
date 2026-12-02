// Only acknowledge IDs in the actual transmitted batch; duplicate and foreign receipts are ignored.
export function acceptedIds(batch,accepted){if(!Array.isArray(accepted))return [];const sent=new Set(batch.map(e=>e.id));return [...new Set(accepted)].filter(id=>sent.has(id))}
