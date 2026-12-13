// Internal configuration domain; import CORE from linkcore.js in application code.
export const workspace = Object.freeze({
  messages: Object.freeze({
    roles:Object.freeze({user:"user",agent:"agent",system:"system"}),
    alignment:Object.freeze({user:"right",agent:"left",system:"center"}),
    labels:Object.freeze({agent:"ws_roleAgent",system:"ws_roleSystem"}),
    agentIcon:"M12 3v3M9 3h6M5 7h14v12H5zM2 11v4M22 11v4M9 15h6M9 11h.01M15 11h.01",
    widthPercent:78,widthPx:720,imageWidthPercent:68,imageWidthPx:480,
    iconPx:28,gapPx:8,labelGapPx:4,labelHeightPx:20
  }),
  composerActions: Object.freeze({"animationMs":150,"gapPx":8,"insetPx":4,"menuWidthPx":240,"menuRowPx":48,"iconPx":20,"menuRadiusPx":12,"panelColumns":5,"panelPaddingPx":6,"panelGapPx":4,"panelTouchPx":44,"panelLabelPx":12,"rotateDeg":45,"dialogWidthPx":420,"dialogBodyPx":160,chatMenuIcons:Object.freeze({chat:"M3 3h14v11H8l-5 4V3 M7 7h6m-6 3h4 M20 7h1v12h-4l-4 3v-4",back:"M19 12H5m7-7-7 7 7 7",import:"M3 7V5h6l3 3h9v12H3z M7 14h10m-4-4 4 4-4 4",export:"M3 7V5h6l3 3h9v12H3z M17 14H7m4-4-4 4 4 4",file:"M5 3h9l5 5v13H5z M14 3v5h5 M12 11v6m-3-3h6"})}),
  chatFile:Object.freeze({mime:"text/markdown",extension:".md",source:"chat_file",layout:Object.freeze({gap:8,heading:18,input:16,button:44,focus:2}),events:Object.freeze({create:"workspace_chat_file_create",name:"workspace_chat_file_name",upload:"workspace_chat_file_upload"})}),
  agentToast:Object.freeze({durationMs:5000,widthPx:216,insetPx:12,bottomGapPx:8,badgePx:12,paddingPx:8}),
  enterMode: Object.freeze({
    send:"send",newline:"newline",defaultMode:"send",storagePrefix:"cluster-note.workspace-enter-mode.",
    hints:Object.freeze({send:"send",newline:"enter"}),
    labels:Object.freeze({send:"ws_enterSend",newline:"ws_enterNewline"}),
    icons:Object.freeze({send:"M3 5h18v14H3zM7 12h10m-4-4 4 4-4 4",newline:"M20 5v8a3 3 0 0 1-3 3H4m5-5-5 5 5 5"}),
    events:Object.freeze({change:"workspace_enter_mode_change",restore:"workspace_enter_mode_restore",save:"workspace_enter_mode_save",submit:"workspace_composer_submit"})
  }),
  openingStages: Object.freeze([0,15,30,60,85,100]),
  openingBarWidthPx: 280,
  openingBarHeightPx: 5,
  performance: Object.freeze({
    searchDebounceMs: 80,
    liveRefreshMs: 2000,
    psFlowMaxRows: 128,
    viewCacheMax: 8,
    heightCacheMax: 4
  }),
  batch: Object.freeze({
    actionButtonSizePx: 44,
    selectionSizePx: 24,
    selectionGapPx: 8,
    progressUpdateMs: 100,
    progressComplete: 100,
    itemOverheadBytes: 65536
  }),
  packSheet: Object.freeze({
    maxViewportRatio: 0.8,
    dismissDragPx: 80,
    animationMs: 200,
    verifyChunkBytes: 1048576
  }),
  psLog: Object.freeze({directory:"powershell-log",pageSize:40,refreshMs:2000,selectionPx:28,columns:Object.freeze([23,17,40,20])}),
  schema: 1,
  entries: "entries",
  modes: Object.freeze(["chat","images","files","favorites"]),
  searchTypes: Object.freeze(["keyword","time","file"]),
  kinds: Object.freeze({
    text: "text",
    file: "file"
  }),
  imageTypes: Object.freeze(["image/png","image/jpeg","image/gif","image/webp","image/avif","image/bmp","image/svg+xml","image/x-icon"]),
  fileIcons: Object.freeze([{"label":"PNG","extensions":["png"],"color":"#54606e"},{"label":"JPG","extensions":["jpg","jpeg","jpe"],"color":"#54606e"},{"label":"GIF","extensions":["gif"],"color":"#54606e"},{"label":"WEBP","extensions":["webp"],"color":"#54606e"},{"label":"SVG","extensions":["svg"],"color":"#54606e"},{"label":"AVIF","extensions":["avif"],"color":"#54606e"},{"label":"BMP","extensions":["bmp"],"color":"#54606e"},{"label":"ICO","extensions":["ico"],"color":"#54606e"},{"label":"C","extensions":["c"],"color":"#5378ae"},{"label":"C++","extensions":["cpp","cc","cxx","hpp","h"],"color":"#46629b"},{"label":"COS","extensions":["cos"],"color":"#657d93"},{"label":"PY","extensions":["py"],"color":"#3878a4"},{"label":"PDF","extensions":["pdf"],"color":"#cb4545"},{"label":"ZIP","extensions":["zip","rar","7z","tar","gz"],"color":"#af923e"},{"label":"DOC","extensions":["doc","docx","odt"],"color":"#346ac0"},{"label":"XLS","extensions":["xls","xlsx","ods"],"color":"#328452"},{"label":"PPT","extensions":["ppt","pptx","odp"],"color":"#cd7140"},{"label":"CSV","extensions":["csv"],"color":"#538e64"},{"label":"TXT","extensions":["txt","log"],"color":"#858585"},{"label":"MD","extensions":["md","markdown"],"color":"#54606e"},{"label":"JSON","extensions":["json"],"color":"#ad8942"},{"label":"JS","extensions":["js","mjs","cjs"],"color":"#b8a12e"},{"label":"TS","extensions":["ts","tsx"],"color":"#3178c6"},{"label":"HTML","extensions":["html","htm"],"color":"#cb673f"},{"label":"CSS","extensions":["css"],"color":"#537aba"},{"label":"XML","extensions":["xml"],"color":"#9a6580"},{"label":"SQL","extensions":["sql"],"color":"#8265a2"}].map(x=>Object.freeze({...x,extensions:Object.freeze(x.extensions)}))),
  indexFile: "workspace-index.json",
  indexSchema: 2,
  indexDelta: "workspace-index-delta.json",
  indexCompactCount: 128,
  positionSaveMs: 250,
  positionSchema: 1,
  positionKey: "cluster-note.workspace-position",
  followLatestPx: 100,
  contextActivationDelayMs: 200,
  imageTimeoutMs: 15000,
  imageCacheBytes: 67108864,
  indexDirty: "workspace-index-dirty",
  virtualOverscan: 600,
  estimatedTextHeight: 80,
  estimatedImageHeight: 240,
  estimatedFileHeight: 84,
  initialBatch: 30,
  nextBatch: 20,
  loadConcurrency: 4,
  visibleReadReserve: 2,
  cacheFactor: 1.5,
  visibleCacheFactor: 2,
  preloadMargin: 300,
  imageCacheMax: 48,
  swipePx: 45,
  holdMs: 450,
  holdTolerance: 10,
  wheelCooldownMs: 350
});
