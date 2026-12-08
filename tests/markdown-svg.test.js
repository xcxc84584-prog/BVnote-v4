import test from "node:test";
import assert from "node:assert/strict";
import {svgRanges,protectSvg,decodeSvgData} from "../markdown-svg.js";
import {indexMarkdown} from "../markdown-viewer.js";
test("SVG scanner preserves nested SVG, quoted greater-than and CDATA",()=>{
 const svg='<svg viewBox="0 0 10 10"><text data-x=">"><![CDATA[</svg>]]></text><svg/><svg><path/></svg></svg>';
 const input="before "+svg+" after";
 assert.deepEqual(svgRanges(input),[{start:7,end:7+svg.length}]);
 assert.deepEqual(protectSvg(input).tokens,[svg]);
});
test("literal examples and fences do not become inline SVG",()=>{
 const input=["\x60<svg/>\x60","    <svg/>","\\<svg/>","<!-- <svg/> -->","\x60\x60\x60js","const example = '<svg/>'","\x60\x60\x60","<svg/>"].join("\n");
 const p=protectSvg(input);assert.deepEqual(p.tokens,["<svg/>"]);assert.ok(p.source.includes("const example"));
});
test("unclosed SVG does not capture following Markdown",()=>{
 const s="<svg>\n# Heading\ntext";assert.deepEqual(svgRanges(s),[]);assert.equal(indexMarkdown(s).headings[0].title,"Heading");
});
test("large SVG is not split by virtualization or mistaken for headings",()=>{
 const lines=["# Before","<svg>","<svg/>",...Array(340).fill(""),"# Not an outline heading","</svg>","# After"];
 const d=indexMarkdown(lines.join("\n"));
 assert.deepEqual(d.headings.map(x=>x.title),["Before","After"]);
 assert.equal(d.blocks.filter(b=>b.source.includes("<svg>")).length,1);
 assert.ok(d.blocks.find(b=>b.source.includes("<svg>")).source.includes("</svg>"));
});
test("multiple inline SVGs including a multiline SVG stay together",()=>{
 const lines=[...Array(319).fill("x"),"<svg/> <svg>",...Array(10).fill(""),"</svg>","# After"];
 const d=indexMarkdown(lines.join("\n"));assert.ok(d.blocks.find(b=>b.source.includes("<svg/> <svg>")).source.includes("</svg>"));
});
test("SVG data URIs decode Unicode, base64, and percent encoding",()=>{
 const svg='<svg xmlns="http://www.w3.org/2000/svg"><text>中文</text></svg>';
 assert.equal(decodeSvgData("data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg),1000),svg);
 assert.equal(decodeSvgData("data:image/svg+xml;base64,"+Buffer.from(svg).toString("base64"),1000),svg);
 assert.equal(decodeSvgData("data:image/svg+xml,%GG",1000),null);
 assert.equal(decodeSvgData("data:image/svg+xml,"+encodeURIComponent(svg),2),null);
 assert.equal(decodeSvgData("data:image/png;base64,AAAA",1000),null);
});
