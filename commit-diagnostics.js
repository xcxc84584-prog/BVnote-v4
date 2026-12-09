import {CORE} from "./linkcore.js?v=0121";
const D=CORE.storageProvider.cloudCommit.diagnostics;
export function commitReason(value,fallback="commit_unknown"){return D.reasons.includes(value)?value:fallback}
export function commitErrorReason(error){return error?.name==="TimeoutError"?"timeout":commitReason(error?.message)}
export const commitDiagnosticEvent=D.event;
