// Internal configuration domain; import CORE from linkcore.js in application code.
export const syntax = Object.freeze({
  contrast: 4.5,
  saturation: 0.72,
  lightness: 0.55,
  adjustSteps: 24,
  maxTokensPerLine: 512,
  maxParseChars: 8192,
  maxMarkdownCodeChars: 65536,
  maxMarkdownCodeLines: 2048,
  cacheTokenOverheadBytes: 64,
  cacheLineOverheadBytes: 32,
  colorAdjustmentRatio: 0.25,
  embeddedTags: Object.freeze({
    script: 'javascript',
    style: 'css'
  }),
  aliases: Object.freeze({
    'c++': 'cpp',
    'c#': 'java',
    csharp: 'java',
    cs: 'java',
    kotlin: 'java',
    kt: 'java',
    bash: 'shell',
    zsh: 'shell',
    powershell: 'shell',
    pwsh: 'shell',
    html: 'markup',
    xml: 'markup',
    svg: 'markup',
    yml: 'config',
    yaml: 'config',
    toml: 'config',
    ini: 'config',
    text: 'plain',
    txt: 'plain',
    plaintext: 'plain',
    none: 'plain'
  }),
  roles: Object.freeze({
    keyword: 0,
    type: 42,
    function: 78,
    string: 145,
    number: 190,
    comment: 215,
    operator: 250,
    property: 285,
    meta: 320
  }),
  languages: Object.freeze({
    cpp: 'c cpp cc cxx h hpp',
    python: 'py pyw',
    javascript: 'js mjs cjs jsx',
    typescript: 'ts tsx',
    java: 'java kt cs',
    rust: 'rs',
    go: 'go',
    shell: 'sh ps1 bat',
    markup: 'html htm xml',
    css: 'css',
    json: 'json',
    config: 'yaml yml toml ini conf gitignore',
    sql: 'sql',
    assembly: 'asm s cos'
  })
});

export const textViewer = Object.freeze({
  chunkBytes: 262144,
  indexStride: 256,
  cacheBlocks: 12,
  cacheBytes: 16777216,
  overscan: 12,
  rowPx: 24,
  maxLineBytes: 65536,
  maxScrollPx: 8000000,
  outlinePage: 200,
  outlineLimit: 10000,
  symbolLineBytes: 4096,
  plainExtensions: Object.freeze(['txt','text','log','csv']),
  saveMs: 250,
  searchDelayMs: 180,
  mobilePx: 720,
  outlineWidthPx: 260,
  toolbar: Object.freeze({heightPx:44,minWidthPx:44,maxWidthPx:76,radiusPx:8,gapPx:4,maxGapPx:10,paddingPx:6}),
  positionKey: "cluster-note.text-position",
  outlineKey: "cluster-note.text-outline",
  extensions: Object.freeze("txt text log c cpp cc cxx h hpp py pyw js mjs cjs ts jsx tsx html htm css rs go asm s java kt cs ps1 sh bat json xml yaml yml toml ini sql csv conf gitignore cos".split(" ")),
  encoding: "utf-8",
  editor: Object.freeze({extensions:Object.freeze(["txt","md"]),blockBytes:65536,blockLines:128,overscanBlocks:1,maxDirtyBytes:33554432,markdownPreviewBytes:16777216,rowPx:24,maxScrollPx:8000000,searchDelayMs:180,maxSearchResults:100,maxFilenameChars:240,events:Object.freeze({open:"workspace_text_editor_open",save:"workspace_text_editor_save",search:"workspace_text_editor_search",jump:"workspace_text_editor_jump",convert:"workspace_text_to_md"})})
});

export const markdown = Object.freeze({
  chunkLines: 80,
  chunkBytes: 262144,
  maxMounted: 24,
  maxSvgChars: 2097152,
  maxSvgNodes: 20000,
  overscan: 900,
  positionKey: "cluster-note.md-position",
  outlineKey: "cluster-note.md-outline",
  mathVersion: "0.16.22",
  parserVersion: "14.1.0",
  sanitizeVersion: "3.2.7"
});

export const pdf = Object.freeze({
  version: "5.4.624",
  rangeChunkBytes: 262144,
  maxCanvasPixels: 4000000,
  maxCanvasSide: 4096,
  minZoom: 0.5,
  maxZoom: 4,
  zoomStep: 0.25,
  toolbarButtonPx: 44,
  toolbarInputCh: 5,
  fitPaddingPx: 4,
  jumpDebounceMs: 300,
  resizeDebounceMs: 120,
  fitDefault: true,
  positionKey: "cluster-note.pdf-position"
});

export const ppt = Object.freeze({
  engineUrl: "https://cdn.jsdelivr.net/npm/@silurus/ooxml@0.90.0/dist/pptx.mjs",
  positionKey: "cluster-note.pptx-position",
  gapPx: 12,
  gutterPx: 8,
  controlPx: 44,
  overscan: 1,
  zoomMin: 0.1,
  zoomMax: 3,
  maxDpr: 1.5,
  saveMs: 250,
  metricsMs: 5000,
  workerTimeoutMs: 120000,
  maxFileBytes: 134217728,
  resourceLimits: Object.freeze({maxArchiveEntryBytes: 67108864,maxTotalInflatedBytes: 536870912,maxArchiveEntries: 20000}),
  imageResources: Object.freeze({decodedByteBudget: 67108864,resolution:"display"})
});

export const palette=Object.freeze({
 presets:Object.freeze([
  ["black","#121212","#252525","#F2F2F2","#888888"],
  ["white","#F5F5F5","#FFFFFF","#222222","#777777"],
  ["mistGray","#D7DADD","#E9EBED","#42484F","#939BA4"],
  ["hazeBlue","#DCE7EE","#F0F5F9","#354F65","#7896AD"],
  ["matcha","#DFE6D7","#F0F4EA","#3F5137","#91A781"],
  ["lavender","#E8E1F0","#F6F1FA","#59466E","#AA94C3"],
  ["warmBeige","#F9F8E8","#FAF4EA","#594838","#B69B7E"],
  ["coral","#F1DADB","#FFF0EF","#784A50","#CF9296"],
  ["midnight","#0A000E","#201425","#F0E6F5","#9877AA"]
 ].map(row=>Object.freeze(row))),
 previousBackgrounds:Object.freeze({warmBeige:"#E8DFD2"}),
 layout:Object.freeze({widthPx:360,gapPx:10,radiusPx:10,previewRatio:1.25,buttonPx:36}),
 rgbStep:.02,
 persistDelayMs:200
});
