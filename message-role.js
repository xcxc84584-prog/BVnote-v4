import {CORE} from "./linkcore.js?v=0090";

export const messageRoles=CORE.workspace.messages.roles;
export const isMessageRole=role=>role===messageRoles.user||role===messageRoles.agent||role===messageRoles.system;

// Missing or unknown roles use the legacy layout. Text is never inspected or rewritten.
export const messageRole=row=>isMessageRole(row.role)?row.role:messageRoles.user;
