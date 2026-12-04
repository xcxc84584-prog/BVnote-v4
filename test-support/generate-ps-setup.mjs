import {readFile,writeFile} from "node:fs/promises";
import {CORE} from "../linkcore.js";
import {buildSetup} from "../local-ps-setup.js";
import {localPSWords} from "../local-ps-language.js";
const C=CORE.agentAPI.localPS,template=await readFile(C.template,"utf8"),runtime=await readFile(C.runtime,"utf8");
for(const format of C.formats)await writeFile("setup-ci."+format,await buildSetup({format,locale:"zh-TW",text:localPSWords("zh-TW"),template,runtime}));

const expected={};
for(const locale of CORE.languages){const text=localPSWords(locale);expected[locale]=text;const data=JSON.stringify({config:{protocol:C.protocol,host:C.host,origin:C.origin,installDir:C.installDir,port:6000,version:CORE.version},text,locale,deviceId:"00000000-0000-4000-8000-000000000001"});await writeFile("setup-ci-legacy-"+locale+"-nobom.json",data,"utf8");await writeFile("setup-ci-legacy-"+locale+"-bom.json","\uFEFF"+data,"utf8")}
await writeFile("setup-ci-expected.json",JSON.stringify(expected),"utf8");
await writeFile("setup-ci-invalid-json.json",'{"config":');
await writeFile("setup-ci-invalid-utf8.json",Buffer.from([0xff,0x7b,0x7d]));
