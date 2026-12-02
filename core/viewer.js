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
  positionKey: "cluster-note.text-position",
  outlineKey: "cluster-note.text-outline",
  extensions: Object.freeze("txt text log c cpp cc cxx h hpp py pyw js mjs cjs ts jsx tsx html htm css rs go asm s java kt cs ps1 sh bat json xml yaml yml toml ini sql csv conf gitignore cos".split(" ")),
  encoding: "utf-8"
});

export const markdown = Object.freeze({
  chunkLines: 80,
  chunkBytes: 262144,
  maxMounted: 24,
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
