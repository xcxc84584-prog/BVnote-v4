import {CORE} from "./linkcore.js?v=0084";
// Attachment and its referencing message enter the same local transaction.
export async function saveLocalAttachment(local,descriptor,container,message,blob,{uuid=()=>crypto.randomUUID()}={}){
 if(!(blob instanceof Blob)||blob.size>CORE.agentAPI.transferMaxBytes||message?.kind!==CORE.workspace.kinds.file||message.size!==blob.size)throw new DOMException("invalid_attachment","QuotaExceededError");
 const operationId=uuid();return local.commit(descriptor,[{kind:"attachments",container,id:message.id,action:"create",value:blob,operationId},{kind:"messages",container,id:message.id,action:"create",value:message,dependencies:[operationId]}]);
}
