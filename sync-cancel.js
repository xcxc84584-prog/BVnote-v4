// A cooperative stop request is distinct from session disposal / transport abort.
export class SyncCancelled extends Error{constructor(){super("sync_cancelled");this.name="SyncCancelled"}}
export function checkSyncCancel(shouldStop){if(shouldStop?.())throw new SyncCancelled()}
