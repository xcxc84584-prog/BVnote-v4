import {CORE} from "./linkcore.js?v=0099";
const C=CORE.storageProvider;
export const manualTransferEnabled=()=>C.manualTransfer.enabled||C.localCommit.enabled;
export const chatTransferEnabled=()=>C.manualTransfer.chatActions&&manualTransferEnabled();
export const automaticTransferEnabled=()=>C.localCommit.enabled||C.manualTransfer.enabled&&C.manualTransfer.automatic;
export const manualTransferSupported=()=>!!globalThis.indexedDB&&typeof globalThis.navigator?.locks?.request==="function";
export function verifyTransferCapability(value,descriptor,policy=C.manualTransfer){return value?.ok===true&&value.manual===true&&value.protocol===policy.protocol&&value.rootId===descriptor.rootId}
