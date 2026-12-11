// Internal configuration domain; import CORE from linkcore.js in application code.
export const adminSettings = Object.freeze({
  logRetentionDays: 1,
  logRetentionOptions: Object.freeze([1,3,7,14,30,90,365]),
  logRetentionMin: 1,
  logRetentionMax: 365,
  logPollSeconds: 15,
  logPollOptions: Object.freeze([5,10,15,30,60,120,300]),
  readAttachmentRetentionHours: 24,
  readAttachmentRetentionOptions: Object.freeze([1,6,12,24,48,72,168]),
  autoSaveMs: 5000,
  uiGapPx: 10,
  ratingUI: Object.freeze({
    validOpacity: 1,
    invalidOpacity: 0.35
  })
});

export const adminLogs = Object.freeze({
  scopes: Object.freeze(["user","chain","global"]),
  searchTypes: Object.freeze(["user","requests","rps","log"]),
  defaultScope: "user",
  defaultSearch: "user",
  userPageSize: 100,
  logPageSize: 200,
  queryMax: 100,
  searchDebounceMs: 250,
  exportBatch: 200,
  exportFormats: Object.freeze(["json","csv"]),
  revokeMs: 1000,
  exportPrefix: "cluster-note",
  rangeExport: Object.freeze({defaultHours:24,maxDays:365}),
  activeMetric: "activeUsers",
  registeredMetric: "registeredUsers",
  memberScope: "members",
  accountLists:Object.freeze(["members","developers","blocked"]),
  accountFilters:Object.freeze(["all","members","developers","blocked"]),
  accountListsPath: "/admin/accounts",
  accountIdMax: 256
});

export const feedback = Object.freeze({
  backup: Object.freeze({
    windowHours: 24,
    types: Object.freeze(["log","chain"]),
    pageSize: 200
  }),
  mail: Object.freeze({
    states: Object.freeze(["unread","read","archived"]),
    defaultState: "unread",
    readRetentionHours: 24,
    autoReadOnExpand: false,
    refreshMs: 60000,
    controlSizePx: 36,
    avatarSizePx: 32
  }),
  ratingMin: 1,
  ratingMax: 5,
  subjectMax: 100,
  contentMax: 2000,
  pageSize: 20,
  maxOffset: 1000000
});
