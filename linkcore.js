import {performance} from "./core/performance.js?v=0129";
import {auth} from "./core/auth.js?v=0129";
import {agentMenu, agentAPI, agentStorage} from "./core/agent.js?v=0129";
import {storage, repositories, storageProvider} from "./core/repository.js?v=0129";
import {syntax, textViewer, markdown, pdf, ppt, palette} from "./core/viewer.js?v=0129";
import {workspace} from "./core/workspace.js?v=0129";
import {adminSettings, adminLogs, feedback} from "./core/admin.js?v=0129";
import {features} from "./core/features.js?v=0129";
import {journal} from "./core/journal.js?v=0129";

// Sole public configuration facade. Keep release identity here.
export const CORE=Object.freeze({
  name:"Cluster Note",
  apiOrigin:"https://cluster-note-api.xcxc84584.workers.dev",
  version:"0.1.29",
  schema:1,
  defaultRGB:Object.freeze([24,24,24]),
  languages:Object.freeze(["zh-TW","en","fr","ja","es","hi"]),
  fallback:"en",
  keys:Object.freeze({
    documentColor: "cluster-note.document-auto-color",
    locale: "cluster-note.locale",
    palette: "cluster-note.palette",
    session: "cluster-note.trusted-session"
  }),
  performance,
  auth,
  agentMenu,
  agentAPI,
  agentStorage,
  storage,
  storageProvider,
  repositories,
  syntax,
  textViewer,
  markdown,
  pdf,
  ppt,
  palette,
  workspace,
  adminSettings,
  adminLogs,
  feedback,
  journal,
  features,
  mix:Object.freeze({
    surface: .06,
    hover: .14,
    border: .23
  }),
  googleClientId:"578636361277-8rula6n3onslc02tjvkd1rghge6b0jli.apps.googleusercontent.com",
  assets:Object.freeze({
    logo: "./logo.svg"
  }),
  routes:Object.freeze({
    login: "login",
    setup: "setup",
    home: "home",
    workspace: "workspace"
  })
});
