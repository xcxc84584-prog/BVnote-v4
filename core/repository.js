// Internal configuration domain; import CORE from linkcore.js in application code.
export const storage = Object.freeze({
  db: "cluster-note",
  store: "roots",
  pendingKey: "pending-directory",
  manifest: ".cluster-note.json",
  initialization: Object.freeze({localProbeMaxAgeMs:300000}),
  pathDialog: Object.freeze({height:44,buttonHeight:36,gap:8,icon:14,progressHeight:12}),
  backup: Object.freeze({path:"/user/repository-backup",studyPath:"/user/study-backup",accountPath:"/user/account-status",chunkBytes:98304,maxFileBytes:134217728,maxBytes:1073741824,maxEntries:10000,maxDepth:64,maxPath:2048,pageSize:40,hashBatch:128,batchOps:8,chunkBatch:6,parallel:2,parallelMax:4,hashParallel:4,hashReadBlocks:8,hashWorkerMinBytes:1048576,fastBatchMs:700,slowBatchMs:2500,hashWorkerTimeoutMs:30000,modes:Object.freeze(["difference","incremental"]),requestBytes:1048576,requestTimeoutMs:30000,retryAttempts:4,retryBaseMs:500,retryMaxMs:8000,progressIntervalMs:200,leaseSeconds:3600,pollMs:30000,accountCheckMs:8000,unverifiedMs:60000,backupPrefix:".cluster-note-sync-",events:Object.freeze({upload:"repository_backup_upload",download:"repository_backup_download",restore:"repository_permission_restore",stage:"repository_backup_stage",http:"repository_backup_http",retry:"repository_backup_retry",background:"repository_backup_background",resume:"repository_backup_reopen",mode:"repository_backup_mode",account:"account_status"})})
});

export const repositories = Object.freeze({
  allowNestedSubRepositories: true,
  tableDirectory: Object.freeze({
    db:"cluster-note-table-directory-path",schema:1,rows:"rows",branches:"branches",state:"state",
    defaultMode:"table",modeKey:"cluster-note.table-directory.mode",channel:"cluster-note-table-directory",
    rowPx:40,bufferRows:3,maxViewportPx:560,minViewportPx:160,viewportInsetPx:230,selectionPx:34,dragTolerancePx:10,buildParallel:3,buildQueueCompactAt:256,buildRetries:2,openTimeoutMs:10000,transactionTimeoutMs:60000,renderRetryMs:250,breadcrumbPx:32,breadcrumbGapPx:4,edgeInsetPx:12,frameRadiusPx:8,progressPx:5,
    events:Object.freeze({build:"repository_table_build",change:"repository_table_change",query:"repository_table_query",toggle:"repository_table_toggle",navigate:"repository_table_navigate",open:"repository_table_open",manage:"repository_table_manage",select:"repository_table_select",delete:"repository_table_delete",edit:"repository_table_edit",move:"repository_table_move"})
  }),
  explorer: Object.freeze({
    indentPx: 14,
    maxIndentRatio: 0.30,
    buttonPx: 44,
    chevronPx: 14,
    branchArmPx: 7,
    buttonRadiusPx: 8,
    buttonGapPx: 4,
    focusInsetPx: 3,
    busyRadiusPx: 9,
    busyOpacity: 0.35,
    busyAnimationMs: 800,
    navigationKey: "cluster-note.repository-navigation",
    navigationSearchLimit: 512,
    navigationDb: "cluster-note-navigation",
    navigationStore: "snapshots",
    navigationSchema: 1,
    persistDelayMs: 200,
    prefetchDelayMs: 0,
    prefetchMaxBranches: 8,
    readParallel: 3,
    idleTimeoutMs: 100,
    busyRetryMs: 50,
    indexDb: 'cluster-note-branch-index',
    indexStore: 'branches',
    indexSchema: 1,
    indexMaxBranches: 64,
    indexMaxRows: 2000,
    indexMaxBytes: 2097152,
    indexMaxAgeMs: 86400000,
    indexReadBudgetMs: 80,
    indexTransactionTimeoutMs: 500,
    linePx: 1,
    storageKey: "cluster-note.repository-expanded"
  }),
  search: Object.freeze({transitionMs:120,ringPx:1,focusMixPercent:55,logDelayMs:350}),
  navigation: Object.freeze({
    homeLabel:"repoHome",
    checkPath:"m5 12 4 4L19 6"
  }),
  form: Object.freeze({gapPx:8,coverHeightPx:36,coverPaddingPx:6,iconPx:18,togglePx:44,viewportInsetPx:8,types:Object.freeze({chat:"Chat",map:"Map"}),typeMenu:Object.freeze({radiusPx:9,paddingPx:4,rowPx:44,events:Object.freeze({open:"repository_type_open",select:"repository_type_select"})})}),
  directory: "repositories",
  manifest: "repository.json",
  order: "order.json",
  orderSchema: 2,
  orderJournal: "order-transactions",
  orderCheckpointInterval: 32,
  moveDebounceMs: 150,
  moveMaxWaitMs: 500,
  ioConcurrency: 4,
  cardHeight: 82,
  viewportBuffer: 3,
  avatarCacheMax: 48,
  holdMs: 450,
  avatar: "avatar.png",
  files: "files",
  schema: 1,
  nameMax: 80,
  descriptionMax: 300,
  imageMax: 1048576,
  sourceImageMax: 20971520,
  icons: Object.freeze(["folder","book-open","graduation-cap","file-text","briefcase","archive"])
});

// Repository storage selection is independent of Agent grants and folder bindings.
export const storageProvider = Object.freeze({providers: Object.freeze({local: "local", cloud: "cloud", pro: "pro"}), descriptorSchema: 1, progress: Object.freeze({refreshMs:250}), cache: Object.freeze({probeSchema:1,probeMaxAgeMs:86400000,directoryTtlMs:3000,metadataTtlMs:3000,maxEntries:256}), localCommit: Object.freeze({db:"cluster-note-tsac",schema:6,enabled:false,maxOperations:150,stores:Object.freeze({"repositories":"local_repositories","messages":"local_messages","attachments":"local_attachments","orders":"local_orders","outbox":"commit_outbox","sequences":"commit_sequences","batches":"commit_batches","receipts":"commit_receipts","checkpoints":"sync_checkpoints","conflicts":"sync_conflicts","transfers":"attachment_transfers","status":"sync_status"})}), mirror: Object.freeze({mappingKey:"cluster-note.tsac.local-mirror",phases:Object.freeze({"connect":"cloudPrepareConnect","capability":"cloudPrepareCapability","path":"cloudPreparePath","localList":"cloudPrepareLocalList","localRead":"cloudPrepareLocalRead","remoteList":"cloudPrepareRemoteList","remoteRead":"cloudPrepareRemoteRead","compare":"cloudPrepareCompare","pending":"cloudPreparePending","stage":"cloudPrepareStage","import":"cloudPrepareImport"}),events:Object.freeze({"prepare":"tsac_mirror_prepare","import":"tsac_mirror_import","connect":"tsac_mirror_connect","phase":"tsac_mirror_phase"})}), manualTransfer: Object.freeze({"enabled":true,"chatActions":false,"automatic":false,"protocol":1,"route":"tsac_capabilities"}), syncUI: Object.freeze({settingsKey:"cluster-note.tsac.performance",refreshMs:2000,layout:Object.freeze({dialogWidth:420,menuWidth:220,rowGap:8,fieldWidth:128,intervalWidth:92,detailPadding:12,iconSize:18,menuInset:10}),events:Object.freeze({menuOpen:"cloud_ui_menu_open",menuClose:"cloud_ui_menu_close",detailsOpen:"cloud_ui_details_open",detailsClose:"cloud_ui_details_close"}),execution:Object.freeze({modes:Object.freeze(["push","pull","sync"]),stages:Object.freeze({"prepare":"cloudStagePrepare","pull":"cloudStagePull","push":"cloudStagePush","finish":"cloudStageFinish"}),events:Object.freeze({"prepare":"tsac_stage_prepare","pull":"tsac_stage_pull","push":"tsac_stage_push","finish":"tsac_stage_finish","dialogOpen":"tsac_dialog_open","dialogResult":"tsac_dialog_result","localRewrite":"tsac_local_rewrite","conflictResolve":"tsac_conflict_resolve","conflictOpen":"tsac_conflict_open","cancelRequested":"tsac_cancel_requested","cancelComplete":"tsac_cancel_complete","backgroundHide":"tsac_push_background","backgroundShow":"tsac_push_reopen"})})}), sync: Object.freeze({"route":"changes","pageSize":100,"maxPages":32,"maxCursorLength":4096}), cloudCommit: Object.freeze({intervalMs:30000,minIntervalMs:5000,maxIntervalMs:300000,maxCommands:8,maxControlCommandsPerRequest:1,maxRequestsPerCycle:8,retryDelaysMs:Object.freeze([5000,15000,30000]),route:"commit",diagnostics:Object.freeze({event:"tsac_commit_blocked",reasons:Object.freeze(["unsupported_command","dependency_missing","receipt_digest_conflict","receipt_applying","receipt_message_missing","receipt_recovery_mismatch","receipt_recovery_failed","receipt_write_failed","receipt_claim_failed","attachment_conflict","manifest_mismatch","message_exists","message_verification_failed","missing_cloud_version","storage_conflict","binding_changed","reauthorize","outside_scope","not_found","forbidden","provider_forbidden","provider_error","provider_rate_limit","request_budget","timeout","version_conflict","invalid_json","server_error","commit_unknown","commit_rejected","data_or_oversize_command","unresolved_sync_conflict","stale_commit_ack","commit_disabled","unauthorized","attachment_context_changed","attachment_uncertain","unsupported_attachment","invalid_upload_session","invalid_upload_offset","mismatch"])})}), io: Object.freeze({parallel:4,batchMax:4,batchDelayMs:4,batchOperations:Object.freeze(['list','metadata','read'])}), layout: Object.freeze({setupWidth:220,setupMarkWidth:78,setupMarkHeight:68,setupGap:16,setupLinkHeight:40,setupNoticeGap:8,setupIdleMs:6000,setupBusyMs:3000,gap:6,height:60,icon:22,labelGap:4,maxWidth:340,squareMin:72,squareMax:104,squareGapMin:8,squareGapMax:14}), cloud: Object.freeze({provider: "google-drive", rootName: "Cluster note", directory: "cloud repositories", basePath: "/user/repository/v1/storage", bindingScope: "cloud_repository"}), errors: Object.freeze({invalidDescriptor: "invalid_storage_descriptor", reauthorize: "reauthorize", conflict: "storage_conflict", stale: "storage_context_changed"}), events: Object.freeze({select: "storage_select", authVerify: "storage_auth_verify", rootResolve: "storage_root_resolve", manifestRead: "storage_manifest_read", indexLoad: "storage_index_load", uiRender: "storage_ui_render", ready: "storage_ready", switch: "storage_switch", http: "storage_http"})});
