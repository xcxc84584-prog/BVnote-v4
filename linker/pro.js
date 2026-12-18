// Project-side black-box boundary. No dependency on Plugin internals.
export async function openProLinker({account,owner,deviceId,request,notify,storeFactory}){
 const authorized=()=>{const a=account();return a?.sub===owner&&a.member===true&&!a.blocked&&!a.visitor};
 if(!authorized())throw Error("member_required");
 const {createProPlugin}=await import("../Plugins/Pro/index.js");
 const plugin=await createProPlugin({owner,deviceId,request,notify,storeFactory,authorized});
 return Object.freeze({
  async request(command,args={}){
   if(command==="PRO.SHUTDOWN"){plugin.close();return}
   if(!authorized())throw Error("member_required");
   switch(command){
    case "PRO.AUTH":return true;
    case "PRO.READ":return plugin.read(args.id,args);
    case "PRO.LOOKUP":return plugin.lookup(args.parent,args.name);
    case "PRO.LIST":return plugin.list(args.parent,args.cursor,args);
    case "PRO.WRITE":return plugin.write(args.node,args);
    case "PRO.FILE_WRITE":return plugin.writeFile(args.node,args.blob,args);
    case "PRO.FILE_READ":return plugin.readFile(args.node,args);
    case "PRO.SYNC":return plugin.sync();
    case "PRO.PS_ARCHIVE":return plugin.archivePS(args.rows);
    case "PRO.PS_LIST":return plugin.listPS(args.offset,args.limit);
    case "PRO.PS_SYNC":return plugin.syncPS();
    case "PRO.PS_CONTEXT":return plugin.psContext(args);
    default:throw Error("unsupported_pro_command");
   }
  }
 });
}

export async function openProFilesystem(options){
 const link=await openProLinker(options);
 try{
  const {openVirtualFilesystem}=await import("../Plugins/Pro/filesystem.js");
  const fs=openVirtualFilesystem({link,identity:JSON.stringify([options.owner,"pro"])});
  return {...fs,link,async agentSession(options){const {createProAgentSession}=await import("./pro-agent.js");return createProAgentSession({...options,link})},async dispose(){fs.dispose();await link.request("PRO.SHUTDOWN")}};
 }catch(e){await link.request("PRO.SHUTDOWN");throw e}
}
