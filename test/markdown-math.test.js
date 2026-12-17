import test from "node:test";import assert from "node:assert/strict";import {protectMath,mathBoundary} from "../markdown-math.js";import {indexMarkdown} from "../markdown-viewer.js";
import {readFileSync} from "node:fs";
test("protects four math delimiter styles before Markdown",()=>{const p=protectMath(String.raw`\[D=Qd+R,\quad |R|<|d|\] and \(-17\div5\) $x^2$ $$\frac{1}{2}$$`);assert.equal(p.tokens.length,4);assert.equal(p.tokens[0].tex,String.raw`D=Qd+R,\quad |R|<|d|`);assert.deepEqual(p.tokens.map(x=>x.display),[true,false,false,true])});
test("inline and fenced code remain literal",()=>{const source="`$x$`\n\n```txt\n\\[x\\]\n```\n\n\\(y\\)";const p=protectMath(source);assert.equal(p.tokens.length,1);assert.equal(p.tokens[0].tex,"y");assert.ok(p.source.includes("`$x$`"))});
test("display blocks survive virtual chunk boundary",()=>{const source=["\\[",...Array(330).fill("x"),"\\]","# next"].join("\n");const d=indexMarkdown(source);assert.equal(d.blocks[0].end,332);assert.equal(mathBoundary("\\[",null),"\\]");assert.equal(mathBoundary("\\]","\\]"),null)});
test("only line jump is exposed",()=>{const s=readFileSync(new URL("../markdown-viewer.js",import.meta.url),"utf8");assert.doesNotMatch(s,/percentOption|mode\.value|progress\.value/);assert.match(s,/workspace_md_line_jump/);assert.match(s,/restoreMath\(node,markup,parser.katex\)/)});

test("double-escaped standalone display delimiters render as math instead of literal text",()=>{
 const input=String.raw`\\[
\\frac{3.44}{5.44}\\approx 63.2\\%
\\]`;
 const p=protectMath(input);
 assert.equal(p.tokens.length,1);
 assert.equal(p.tokens[0].display,true);
 assert.match(p.tokens[0].tex,/3\.44/);
 assert.doesNotMatch(p.source,/\\\[/);
});
