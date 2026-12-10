import {CORE} from "../linkcore.js?v=0126";
const C=CORE.agentAPI.workspaceUI.explorer;
export function fileTypeFor(path){const name=String(path).split(/[\\/]/).at(-1)||"",dot=name.lastIndexOf("."),ext=dot>0?name.slice(dot+1).toLowerCase():"";const [label,role,language]=Object.hasOwn(C.fileTypes,ext)?C.fileTypes[ext]:C.unknownType;return {label,role,language}}
