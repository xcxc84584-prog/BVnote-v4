const invalid=message=>new DOMException(message,"InvalidStateError");
const validId=x=>typeof x==="string"&&x.length>0;
// Local sequence is the causal order. Never guess that an absent dependency was acknowledged.
export function validateCommitSequence(rows,{acknowledged=[]}={}){
 if(!Array.isArray(rows))throw invalid("invalid_commit_sequence");
 const seen=new Set(acknowledged),ids=new Set(),scope=rows[0]?.scope;let previous=0;
 for(const row of rows){
  if(!row||row.scope!==scope||!validId(row.scope)||!validId(row.operationId)||seen.has(row.operationId)||ids.has(row.operationId)||!Number.isSafeInteger(row.sequence)||row.sequence<=previous||!Array.isArray(row.dependencies)||row.dependencies.some(x=>!validId(x)))throw invalid("invalid_commit_sequence");
  if(row.dependencies.some(id=>!seen.has(id)))throw invalid("unresolved_commit_dependency");
  previous=row.sequence;seen.add(row.operationId);ids.add(row.operationId);
 }
 return rows;
}
export const entityKey=row=>JSON.stringify([row.scope,row.kind,row.container,row.id]);
