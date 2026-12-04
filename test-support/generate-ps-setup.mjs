import {readFile,writeFile} from "node:fs/promises";
import {CORE} from "../linkcore.js";
import {buildSetup} from "../local-ps-setup.js";
import {localPSWords} from "../local-ps-language.js";
const C=CORE.agentAPI.localPS,template=await readFile(C.template,"utf8"),runtime=await readFile(C.runtime,"utf8");
for(const format of C.formats)await writeFile("setup-ci."+format,await buildSetup({format,locale:"zh-TW",text:localPSWords("zh-TW"),template,runtime}));
