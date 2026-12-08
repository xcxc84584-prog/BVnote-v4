import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {workspace} from "../core/workspace.js";
import {repositories} from "../core/repository.js";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("chat file uses existing editor and upload, with no write before save",()=>{
 const w=read("workspace.js"),d=w.slice(w.indexOf(" function openChatFile(){"),w.indexOf(" function uploadSelected("));
 assert.match(d,/new File\(\[\],name/);
 assert.match(d,/textViewer\.openDraft\(\{name,file,saveFile:async/);
 assert.match(d,/await appendUploadedFile\(attachment\)/);
 assert.equal((d.match(/appendUploadedFile\(/g)||[]).length,1);
 assert.match(d,/if\(!result\.ok\)/);
 assert.match(d,/if\(!editing\)end\("cancelled"\)/);
 assert.match(read("document-text-editor.js"),/if\(changed\|\|options\.createDraft\)/);
 assert.match(read("text-viewer.js"),/if\(options\.createDraft\)\{close\(false,"complete"\)/);
 assert.equal(workspace.chatFile.mime,"text/markdown");
});
test("directory defaults to table while retaining explicit card preference",()=>{
 assert.equal(repositories.tableDirectory.defaultMode,"table");
 assert.match(read("repository-ui.js"),/saved==="card"\|\|saved==="table"\?saved:tableCfg\.defaultMode/);
 assert.match(read("style.css"),/\.repoTableDirectory\{width:calc\(min\(100%,var\(--repo-directory-width\)\) - 2 \* var\(--repo-directory-inset\)\)/);
});
test("menu order and six-locale chat document label",()=>{
 const w=read("workspace.js"),c=w.slice(w.indexOf(" function showContext("),w.indexOf(" function showDetails("));
 assert.ok(c.indexOf('add("pack"')<c.indexOf('add("convertMd"')&&c.indexOf('add("convertMd"')<c.indexOf('add("delete"'));
 assert.match(read("workspace-composer.js"),/returnAction,importAction,download,\.\.\.\(chatFile/);
 const l=read("language.js");
 assert.match(l,/const chatFileWords=\{"zh-TW":.+,en:.+,fr:.+,ja:.+,es:.+,hi:.+\}/);
});
