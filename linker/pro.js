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
    case "PRO.READ":return plugin.read(args.id,args);
    case "PRO.LIST":return plugin.list(args.parent,args.cursor,args);
    case "PRO.WRITE":return plugin.write(args.node,args);
    case "PRO.SYNC":return plugin.sync();
    case "PRO.PS_CONTEXT":return plugin.psContext(args);
    default:throw Error("unsupported_pro_command");
   }
  }
 });
}
