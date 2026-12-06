import {validateCommitSequence,entityKey} from "./commit-dependencies.js?v=0113";
const invalid=message=>new DOMException(message,"InvalidStateError");
// Payloads are full local entity snapshots, not patches. Collapse adjacent operations only;
// never move an operation across another entity, or hide an intermediate externally used ID.
export function compactCommit(rows,{acknowledged=[]}={}){
 validateCommitSequence(rows,{acknowledged});
 const uses=new Map(),commands=[],mapping=new Map();
 for(const row of rows)for(const dep of row.dependencies){let set=uses.get(dep);if(!set){set=new Set();uses.set(dep,set)}set.add(row.operationId)}
 for(const row of rows){
  if(row.status!=="pending"||!["create","update","delete"].includes(row.action))throw invalid("invalid_commit_operation");
  const last=commands.at(-1),same=last&&entityKey(last)===entityKey(row),lastSource=last?.sourceOperationIds.at(-1);
  const onlyNext=lastSource&&[...(uses.get(lastSource)||[])].every(id=>id===row.operationId);
  const dependsOnLast=lastSource&&row.dependencies.includes(lastSource);
  const compatible=same&&onlyNext&&dependsOnLast&&last.baseVersion===row.baseVersion&&row.kind!=="attachments"&&(
    (last.action==="create"&&row.action==="update")||
    (last.action==="update"&&["update","delete"].includes(row.action))
  );
  if(compatible){
   // Any earlier source IDs remain mapped to the first wire ID. Preserve all external dependencies.
   last.action=row.action==="delete"?"delete":last.action;
   last.payload=structuredClone(row.payload);last.localRevision=row.localRevision;last.lastSequence=row.sequence;
   last.sourceOperationIds.push(row.operationId);
   for(const id of row.dependencies){const mapped=mapping.get(id)||id;if(mapped!==last.operationId&&!last.dependencies.includes(mapped))last.dependencies.push(mapped)}
   mapping.set(row.operationId,last.operationId);
  }else{
   const cmd={scope:row.scope,kind:row.kind,container:row.container,id:row.id,operationId:row.operationId,sequence:row.sequence,lastSequence:row.sequence,action:row.action,baseVersion:row.baseVersion,localRevision:row.localRevision,payload:structuredClone(row.payload),dependencies:[...new Set(row.dependencies.map(id=>mapping.get(id)||id))],sourceOperationIds:[row.operationId],channel:row.kind==="attachments"?"data":"control"};
   commands.push(cmd);mapping.set(row.operationId,cmd.operationId);
  }
 }
 return {commands,sourceCount:rows.length,commandCount:commands.length,mapping:[...mapping].map(([sourceOperationId,operationId])=>({sourceOperationId,operationId}))};
}
