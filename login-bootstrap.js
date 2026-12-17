import {CORE} from "./linkcore.js?v=0155";
import {applyPalette} from "./palette.js?v=0155";
export function prepareLogin(root=document.documentElement){applyPalette();const a=CORE.auth;for(const [key,value] of Object.entries({"visitor-button-height":a.visitor.buttonHeightPx,"visitor-button-radius":a.visitor.buttonRadiusPx,"visitor-button-gap":a.visitor.buttonGapPx,"login-logo":a.compatLogoPx,"login-gap":a.compatGapPx,"compat-gap":a.compatGapPx,"compat-width":a.compatWidthPx,"chrome-icon":a.compatChromeIconPx,"login-action-min":a.loginActionMinPx,"login-button-min":a.loginActionButtonMinPx}))root.style.setProperty("--"+key,value+"px")}
prepareLogin();
export function revealLogin(root=document.documentElement){root.removeAttribute("data-boot")}
