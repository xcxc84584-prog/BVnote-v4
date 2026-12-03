// The authenticated repository read endpoint already verifies scope, version and content.
export async function readVerifiedManifest(request,handle){
 const data=await request("read",{id:handle.id});
 if(data?.file?.id!==handle.id||data.file.name!==handle.name||data.file.version==null||typeof data.content!=="string")throw Error("manifest_mismatch");
 let value;try{value=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Uint8Array.from(atob(data.content),x=>x.charCodeAt(0))))}catch{throw Error("invalid_json")}
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("manifest_mismatch");return value
}
