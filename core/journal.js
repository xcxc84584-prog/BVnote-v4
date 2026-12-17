// Internal configuration domain; import CORE from linkcore.js in application code.
export const journal = Object.freeze({
  dbVersion: 2,
  syncBatchLimit: 4,
  retryMs: 30000,
  submitMs: 120000,
  reportBatch: 100,
  maxAgeMs: 2592000000,
  db: "cluster-note-journal",
  schema: 1,
  intervalMs: 15000,
  maxView: 500
});
