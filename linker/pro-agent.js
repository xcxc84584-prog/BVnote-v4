// Browser API-key agent capability: never accept an agent-provided owner or raw Linker.
const uuid=v=>typeof v==="string"&&/^[0-9a-f-]{36}$/i.test(v);
export function createProAgentSession({link,scope,authorize,active}){
 if(!uuid(scope)||typeof authorize!=="function"||typeof active!=="function")throw Error("invalid_agent_scope");
 let closed=false;
 const guard=()=>{if(closed||!active())throw Error("scope_expired")};
 const request=async(name,args)=>{guard();const result=await link.request(name,args);guard();return result};
 async function scoped(id,right){
  if(!uuid(id))throw Error("invalid_id");
  const node=await request("PRO.READ",{id});if(!node||node.deleted)throw Error("not_found");
  let cursor=node;const visited=new Set();
  while(cursor.id!==scope){
   if(!cursor.parent||visited.has(cursor.id)||visited.size>=64)throw Error("scope_denied");
   visited.add(cursor.id);cursor=await request("PRO.READ",{id:cursor.parent});
   if(!cursor||cursor.deleted)throw Error("scope_denied");
  }
  if(cursor.metadata?.fsType!=="directory")throw Error("scope_denied");
  if(!await authorize({right,scope,node:{id:node.id,name:node.name,parent:node.parent}}))throw Error("permission_denied");
  guard();return node;
 }
 return Object.freeze({
  async list(id=scope,cursor=null){const n=await scoped(id,"read");if(n.metadata?.fsType!=="directory")throw Error("not_directory");
   const p=await request("PRO.LIST",{parent:id,cursor});const nodes=[];
   for(const item of p.nodes){guard();if(item.parent===id&&!item.deleted&&await authorize({right:"read",scope,node:{id:item.id,name:item.name,parent:item.parent}}))nodes.push({id:item.id,name:item.name,kind:item.metadata?.fsType,revision:item.revision,bytes:item.metadata?.file?.bytes});}
   guard();return {nodes,cursor:p.cursor};
  },
  async read(id,{maxBytes=Infinity}={}){const n=await scoped(id,"read");if(n.metadata?.fsType!=="file")throw Error("not_file");if(n.metadata?.file?.bytes>maxBytes)throw Error("file_too_large");const blob=await request("PRO.FILE_READ",{node:n});const current=await scoped(id,"read");if(current.revision!==n.revision)throw Error("revision_conflict");return blob},
  async replace(id,blob,expectedRevision){const n=await scoped(id,"write");if(n.metadata?.fsType!=="file"||n.revision!==expectedRevision)throw Error("revision_conflict");return request("PRO.FILE_WRITE",{node:n,blob,expectedRevision,type:"UPDATE",scope})},
  close(){closed=true}
 });
}
